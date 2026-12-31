package vyos_test

import (
	"context"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestChanges_ReturnWhatVyOSSays(t *testing.T) {
	const warning = "[ service dns forwarding ]\n\nWARNING: No \"system name-server\" configured"
	const background = "Requested HTTP API server configuration change; commit will be called in the background"
	fake := testutil.New("test-key")
	defer fake.Close()
	fake.SavedConfig = map[string]any{}
	c := newTestClient(t, fake)
	ctx := context.Background()

	for name, change := range map[string]func() (string, error){
		"one operation": func() (string, error) {
			return c.Configure(ctx, []vyos.ConfigOp{{Op: vyos.OpSet, Path: []string{"a"}}}, 0)
		},
		"two operations": func() (string, error) {
			return c.Configure(ctx, []vyos.ConfigOp{{Op: vyos.OpSet, Path: []string{"a"}}, {Op: vyos.OpSet, Path: []string{"b"}}}, 0)
		},
		"load":      func() (string, error) { return c.ConfigFileLoad(ctx, "x", 0) },
		"merge":     func() (string, error) { return c.ConfigFileMerge(ctx, "x", 0) },
		"load file": func() (string, error) { return c.ConfigFileLoadFile(ctx, "/config/config.boot", 0) },
	} {
		for output, want := range map[string]string{
			"":                      "",
			"\n":                    "",
			"\n" + warning + "\n\n": warning,
			background:              "",
			"\nInitialized commit-confirm; 2 minutes to confirm before reload\n":              "",
			warning + "\n\nInitialized commit-confirm; 10 minutes to confirm before reboot\n": warning,
			"No configuration changes to commit\n":                                            "No configuration changes to commit",
			// An upload of the commit archive, on newer and older versions.
			"Archiving config...\n  main: http://192.0.2.1/a OK\n  b: scp://192.0.2.1/b OK\n":                                                   "",
			"Archiving config...\n  http://192.0.2.1/a ":                                                                                        "",
			"Archiving config...\n  http://192.0.2.1/a   http://192.0.2.1/b \nInitialized commit-confirm; 2 minutes to confirm before reboot\n": "",
			"Archiving config...\n  main: http://192.0.2.1/a Unable to upload: x\n\nrun-parts: y\n":                                             "Archiving config...\n  main: http://192.0.2.1/a Unable to upload: x\n\nrun-parts: y",
			"Archiving config...\n  http://192.0.2.1/a   http://192.0.2.1/b Unable to upload: x\n":                                              "Archiving config...\n  http://192.0.2.1/a   http://192.0.2.1/b Unable to upload: x",
		} {
			fake.CommitOutput = output
			if got, err := change(); err != nil || got != want {
				t.Errorf("%s: %q = %q, %v, want %q", name, output, got, err, want)
			}
		}
	}
}
