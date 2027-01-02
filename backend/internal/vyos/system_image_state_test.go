package vyos_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowTextFile(t *testing.T) {
	const info = "########## FILE INFO ##########\nPath:\t\t/x\nType:\t\t"
	for name, tt := range map[string]struct {
		out     string
		want    string
		missing bool
	}{
		"text":        {info + "ASCII text\n\n########## FILE DATA ##########\na {\n}\n", "a {\n}\n", false},
		"no file":     {"File or directory 2026.11://x not found.\n", "", true},
		"no image":    {"Image 2026.11 not found.\n", "", true},
		"binary":      {info + "data\n\n########## FILE DATA ##########\nhunter2", "", false},
		"too large":   {info + "ASCII text\n\n########## FILE DATA ##########\n" + strings.Repeat("hunter2\n", 300000), "", false},
		"a directory": {"########## DIRECTORY LISTING ##########\nPath:\t /x\ntotal 0\n", "", false},
		"something":   {"hunter2 not found.\nhunter2", "", false},
	} {
		t.Run(name, func(t *testing.T) {
			fake, c := newTestClientForSystem(t)
			fake.ShowOutputs["file 2026.11://x"] = tt.out
			got, err := c.ShowTextFile(context.Background(), "2026.11://x")
			if got != tt.want || (err == nil) != (tt.want != "") || errors.Is(err, vyos.ErrNoFile) != tt.missing {
				t.Errorf("= %.40q, %v", got, err)
			}
			if err != nil && strings.Contains(err.Error(), "hunter2") {
				t.Errorf("the error has the content: %v", err)
			}
		})
	}
	fake, c := newTestClientForSystem(t)
	fake.ShowErrors["file /x"] = "hunter2"
	if _, err := c.ShowTextFile(context.Background(), "/x"); err == nil || strings.Contains(err.Error(), "hunter2") {
		t.Errorf("error = %v", err)
	}
}

func TestShowImageInstallers(t *testing.T) {
	const header = "    PID TTY      STAT   TIME COMMAND\n      1 ?        Ss     0:03 /sbin/init noautologin\n"
	const script = "python3 /usr/libexec/vyos/op_mode/image_installer.py"
	for name, tt := range map[string]struct {
		out  string
		want vyos.ImageInstallers
		ok   bool
	}{
		"none":      {header, vyos.ImageInstallers{}, true},
		"running":   {header + "  10292 ?        R      0:29 " + script + " --action add --no-prompt --image-path http://bob:hunter2@h/a.iso\n", vyos.ImageInstallers{API: 1}, true},
		"for hours": {header + "  10292 ?        R    123:05 " + script + " --action add --no-prompt\n", vyos.ImageInstallers{API: 1}, true},
		"on the command line": {header + "  10290 pts/0    S+     0:00 sudo /usr/libexec/vyos/op_mode/image_installer.py --action add --image-path http://h/--no-prompt.iso\n" +
			"  10292 pts/0    S+     0:29 " + script + " --action add --image-path http://h/--no-prompt.iso\n", vyos.ImageInstallers{CLI: 2}, true},
		"both": {header + "  10292 ?        R      0:29 " + script + " --action add --no-prompt --image-path http://h/a.iso\n" +
			"  10293 ?        R      0:29 " + script + " --action add --image-path http://h/a.iso\n", vyos.ImageInstallers{API: 1, CLI: 1}, true},
		"another": {header + "  10292 ?        R      0:29 " + script + " --action list\n", vyos.ImageInstallers{}, true},
		"refused": {"hunter2", vyos.ImageInstallers{}, false},
	} {
		t.Run(name, func(t *testing.T) {
			fake, c := newTestClientForSystem(t)
			fake.ShowOutputs["system processes"] = tt.out
			got, err := c.ShowImageInstallers(context.Background())
			if got != tt.want || (err == nil) != tt.ok || (err != nil && strings.Contains(err.Error(), "hunter2")) {
				t.Errorf("= %+v, %v", got, err)
			}
		})
	}
}

func TestAPIMemory(t *testing.T) {
	const header = "    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND\n"
	fake, c := newTestClientForSystem(t)
	fake.ShowOutputs["system processes extensive"] = header +
		"    362 root      20   0    9.9g   3.0g  24264 S   0.0   2.2   0:06.63 python3\n" +
		"   3471 root      20   0    1.9g   1.5g  17032 S  20.0  25.9   0:08.76 vyos-ht+\n"
	if got, err := c.APIMemory(context.Background()); err != nil || got != 3<<29 {
		t.Errorf("= %d, %v", got, err)
	}
	fake.ShowOutputs["system processes extensive"] = header + "    362 root      20   0  199436 173572  24264 S   0.0   2.2   0:06.63 python3\n"
	if got, err := c.APIMemory(context.Background()); err == nil {
		t.Errorf("without the API = %d", got)
	}
}

func TestConfirmPending(t *testing.T) {
	fake, c := newTestClientForSystem(t)
	fake.KeepImages(nil, testutil.Image{Name: "2026.11"})
	ctx := context.Background()
	if pending, err := c.ConfirmPending(ctx); pending || err != nil {
		t.Errorf("without a timer = %v, %v", pending, err)
	}
	if _, err := c.Configure(ctx, []vyos.ConfigOp{{Op: vyos.OpSet, Path: []string{"system", "host-name"}, Value: "a"}}, 1); err != nil {
		t.Fatal(err)
	}
	if pending, err := c.ConfirmPending(ctx); !pending || err != nil {
		t.Errorf("with a timer = %v, %v", pending, err)
	}
	fake.ShowErrors["file /run/systemd/transient/commit-confirm.timer"] = "x"
	if pending, err := c.ConfirmPending(ctx); pending || err == nil {
		t.Errorf("that can't be read = %v, %v", pending, err)
	}
}

// An install takes minutes. On versions whose reads wait for commits and the
// other way round, neither may wait for it.
func TestAddSystemImage_HoldsNobodyUp(t *testing.T) {
	fake, c := newTestClientForSystem(t)
	fake.KeepImages(func(string) testutil.Install {
		return testutil.Install{Name: "2026.11", Takes: 2 * time.Second}
	}, testutil.Image{Name: "2026.02"})
	ctx := context.Background()
	if _, err := c.Info(ctx); err != nil {
		t.Fatal(err)
	}
	installed := make(chan error, 1)
	go func() { _, err := c.AddSystemImage(ctx, "http://h/a.iso"); installed <- err }()
	time.Sleep(200 * time.Millisecond)
	started := time.Now()
	if _, err := c.Configure(ctx, []vyos.ConfigOp{{Op: vyos.OpSet, Path: []string{"system", "host-name"}, Value: "a"}}, 0); err != nil {
		t.Fatal(err)
	}
	if _, err := c.ShowConfig(ctx, nil); err != nil {
		t.Fatal(err)
	}
	if took := time.Since(started); took > time.Second {
		t.Errorf("a commit and a read took %s during an install", took)
	}
	if err := <-installed; err != nil {
		t.Error(err)
	}
}
