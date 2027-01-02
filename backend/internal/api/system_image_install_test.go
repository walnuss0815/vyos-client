package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/api"
	"github.com/walnuss0815/vyos-client/backend/internal/selfupgrade"
	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const (
	oldImage = "2026.02"
	newImage = "2026.11"
	// The installer repeats it in its errors.
	imageURL = "https://bob:hunter2%2F@example.com/vyos.iso?token=hunter3"
)

type installAnswer struct {
	Message        string
	Warning        string
	Name           string
	SignatureValid *bool
	IsDefaultBoot  *bool
	Error          string
}

type imagesAnswer struct {
	Images []struct {
		Name                     string
		IsDefaultBoot, IsRunning bool
	}
	Install *struct {
		Since   time.Time
		Running bool
		Result  *installAnswer
		Error   string
	}
}

type syncBuffer struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (b *syncBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.b.Write(p)
}
func (b *syncBuffer) String() string { b.mu.Lock(); defer b.mu.Unlock(); return b.b.String() }

// newImageEnv has an installed router that runs oldImage and has saved its
// configuration.
func newImageEnv(t *testing.T, install testutil.Install) (*testEnv, *syncBuffer) {
	t.Helper()
	t.Cleanup(api.SetImageInstallTimes(20*time.Millisecond, 10*time.Second, 300*time.Millisecond))
	e := newTestEnv(t)
	logs := &syncBuffer{}
	e.apiServer.Logger = slog.New(slog.NewTextHandler(logs, nil))
	e.fakeVyOS.Config = map[string]any{
		"system":  map[string]any{"host-name": "r1"},
		"service": map[string]any{"https": map[string]any{"api": map[string]any{"keys": map[string]any{"id": map[string]any{"app": map[string]any{"key": "hunter4"}}}}}},
	}
	e.fakeVyOS.KeepImages(func(string) testutil.Install { return install }, testutil.Image{Name: oldImage}, testutil.Image{Name: "2025.11"})
	// A commit asks for the version first, which the reads here would wait for.
	if _, err := e.apiServer.VyOS.Info(context.Background()); err != nil {
		t.Fatal(err)
	}
	e.login(t)
	t.Cleanup(func() {
		for _, secret := range []string{"hunter2", "hunter3", "hunter4", "hunter5"} {
			if strings.Contains(logs.String(), secret) {
				t.Errorf("%s is in the log: %s", secret, logs)
			}
		}
	})
	return e, logs
}

// installerStarted waits until the fake router has got an installer of the app. Tests that
// need something to happen during the download can't count on a time after the start of
// the test: under load, it starts late.
func (e *testEnv) installerStarted() bool {
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); time.Sleep(time.Millisecond) {
		if e.fakeVyOS.InstallersStarted() > 0 {
			return true
		}
	}
	return false
}

// waitForInstaller returns when the installer is running.
func (e *testEnv) waitForInstaller() {
	e.t.Helper()
	if !e.installerStarted() {
		e.t.Fatal("no installer has started")
	}
}

// afterInstallerStarts runs change a while after the installer has started.
func (e *testEnv) afterInstallerStarts(after time.Duration, change func()) {
	go func() {
		if e.installerStarted() {
			time.Sleep(after)
			change()
		}
	}()
}

func (e *testEnv) call(t *testing.T, method, path string, body, answer any) int {
	t.Helper()
	resp := e.doJSON(t, method, path, body)
	defer func() { _ = resp.Body.Close() }()
	b, _ := io.ReadAll(resp.Body)
	for _, secret := range []string{"hunter2", "hunter3", "hunter4", "hunter5"} {
		if strings.Contains(string(b), secret) {
			t.Errorf("%s is in the answer to %s %s: %s", secret, method, path, b)
		}
	}
	if err := json.Unmarshal(b, answer); err != nil {
		t.Fatalf("%s %s = %d %s", method, path, resp.StatusCode, b)
	}
	return resp.StatusCode
}

func (e *testEnv) install(t *testing.T) (status int, answer installAnswer) {
	t.Helper()
	status = e.call(t, http.MethodPost, "/api/system/images", map[string]string{"url": imageURL}, &answer)
	return status, answer
}

func (e *testEnv) images(t *testing.T) (answer imagesAnswer) {
	t.Helper()
	if status := e.call(t, http.MethodGet, "/api/system/images", nil, &answer); status != http.StatusOK {
		t.Fatalf("images = %d", status)
	}
	return answer
}

// waitForImages asks for the images until ok is true.
func (e *testEnv) waitForImages(t *testing.T, ok func(imagesAnswer) bool) imagesAnswer {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		answer := e.images(t)
		if ok(answer) {
			return answer
		}
		if time.Now().After(deadline) {
			t.Fatalf("still waiting: %+v, install %+v", answer.Images, answer.Install)
		}
	}
}

func installEnded(answer imagesAnswer) bool {
	return answer.Install != nil && !answer.Install.Running
}

func (e *testEnv) wantDefault(t *testing.T, want string) {
	t.Helper()
	if got := e.fakeVyOS.DefaultImage(); got != want {
		t.Errorf("the next reboot starts %s, want %s", got, want)
	}
}

func TestInstallImage_OldOneStaysTheDefault(t *testing.T) {
	for name, tt := range map[string]struct {
		output string
		signed bool
	}{
		"signed":   {testutil.SignedOutput, true},
		"unsigned": {testutil.UnsignedOutput, false},
		"only in a name": {
			"Could not download minisig signature\nThe image Signature is valid was added\n", false},
	} {
		t.Run(name, func(t *testing.T) {
			e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: tt.output})
			if got := e.images(t); got.Install != nil {
				t.Errorf("install before the first one = %+v", got.Install)
			}
			status, answer := e.install(t)
			if status != http.StatusOK || answer.Name != newImage || answer.SignatureValid == nil || *answer.SignatureValid != tt.signed ||
				answer.IsDefaultBoot == nil || *answer.IsDefaultBoot || !strings.Contains(answer.Message, tt.output) {
				t.Errorf("install = %d %+v", status, answer)
			}
			e.wantDefault(t, oldImage)
			got := e.images(t)
			if !installEnded(got) || got.Install.Result == nil || got.Install.Result.Name != newImage || got.Install.Error != "" {
				t.Errorf("install afterwards = %+v", got.Install)
			}
		})
	}
}

// The user has chosen another version for the next reboot before.
func TestInstallImage_RunningOneBecomesTheDefault(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
	_ = e.call(t, http.MethodPut, "/api/system/images/default", map[string]string{"name": "2025.11"}, &installAnswer{})
	status, answer := e.install(t)
	if status != http.StatusOK || !*answer.SignatureValid || answer.Message != testutil.SignedOutput || !strings.Contains(answer.Warning, "2025.11 was the default boot image before. Now it is "+oldImage) {
		t.Errorf("install = %d %+v", status, answer)
	}
	e.wantDefault(t, oldImage)

	// Without such a choice, there is nothing to say.
	_ = e.call(t, http.MethodDelete, "/api/system/images?name="+newImage, nil, &installAnswer{})
	if status, answer := e.install(t); status != http.StatusOK || answer.Warning != "" {
		t.Errorf("again = %d %+v", status, answer)
	}
}

func TestInstallImage_FailureThatChangesTheChosenDefault(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Error: "Error: umount failed\n", FailsLate: true})
	_ = e.call(t, http.MethodPut, "/api/system/images/default", map[string]string{"name": "2025.11"}, &installAnswer{})
	if status, answer := e.install(t); status != http.StatusUnprocessableEntity || !strings.Contains(answer.Error, "2025.11 was the default boot image before. Now it is "+oldImage) {
		t.Errorf("install = %d %+v", status, answer)
	}
	e.wantDefault(t, oldImage)
}

func TestInstallImage_BrowserGoesAway(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 300 * time.Millisecond})
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	req := e.newJSONRequest(t, http.MethodPost, "/api/system/images", map[string]string{"url": imageURL})
	if resp, err := e.client.Do(req.WithContext(ctx)); err == nil {
		_ = resp.Body.Close()
		t.Fatal("the browser didn't go away")
	}
	got := e.waitForImages(t, installEnded)
	if got.Install.Result == nil || got.Install.Result.Name != newImage || !*got.Install.Result.SignatureValid || *got.Install.Result.IsDefaultBoot {
		t.Errorf("result = %+v %s", got.Install.Result, got.Install.Error)
	}
	e.wantDefault(t, oldImage)
}

// The web server of VyOS cuts the request, but the installer goes on.
func TestInstallImage_RequestIsCut(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 400 * time.Millisecond, CutAfter: 100 * time.Millisecond})
	started := time.Now()
	status, answer := e.install(t)
	if status != http.StatusOK || answer.Name != newImage || *answer.SignatureValid || *answer.IsDefaultBoot || !strings.Contains(answer.Message, "signature") {
		t.Errorf("install = %d %+v", status, answer)
	}
	if time.Since(started) < 400*time.Millisecond {
		t.Error("answered before the installer has finished")
	}
	e.wantDefault(t, oldImage)
}

// The router was rebooted, or something between has dropped the connection.
func TestInstallImage_AnswerNeverComes(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Silent: true, Takes: 100 * time.Millisecond})
	t.Cleanup(api.SetImageInstallSilence(200 * time.Millisecond))
	if status, answer := e.install(t); status != http.StatusOK || answer.Name != newImage || *answer.SignatureValid || *answer.IsDefaultBoot {
		t.Errorf("install = %d %+v", status, answer)
	}
	if got := e.images(t); !installEnded(got) {
		t.Errorf("install = %+v", got.Install)
	}
	e.wantDefault(t, oldImage)
}

func TestInstallImage_InstallerDies(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Dies: true, Takes: 50 * time.Millisecond})
	if status, answer := e.install(t); status != http.StatusBadGateway || !strings.Contains(answer.Error, "signature") {
		t.Errorf("install = %d %+v", status, answer)
	}
	if got := e.images(t); !installEnded(got) || got.Install.Error == "" || len(got.Images) != 2 {
		t.Errorf("afterwards = %+v", got)
	}
	e.wantDefault(t, oldImage)
}

func TestInstallImage_InstallerHangs(t *testing.T) {
	for name, install := range map[string]testutil.Install{
		"and fills the memory": {Hangs: true, Floods: true},
		"without a sign":       {Hangs: true},
	} {
		t.Run(name, func(t *testing.T) {
			e, _ := newImageEnv(t, install)
			if !install.Floods {
				t.Cleanup(api.SetImageInstallTimes(20*time.Millisecond, 300*time.Millisecond, 300*time.Millisecond))
			}
			status, answer := e.install(t)
			if status != http.StatusGatewayTimeout || !strings.Contains(answer.Error, "sudo pkill -f image_installer.py") || !strings.Contains(answer.Error, "signature") {
				t.Errorf("install = %d %+v", status, answer)
			}
			// It can still become an image, so the app goes on watching it.
			if got := e.images(t); !got.Install.Running || got.Install.Error == "" {
				t.Errorf("install = %+v", got.Install)
			}
			if status, _ := e.install(t); status != http.StatusConflict {
				t.Errorf("second install = %d, want 409", status)
			}
			e.fakeVyOS.EndInstaller()
			e.waitForImages(t, installEnded)
		})
	}
}

// Somebody has ended the installer: then VyOS answers with what it has said.
func TestInstallImage_WrongSignature(t *testing.T) {
	e, logs := newImageEnv(t, testutil.Install{Error: "Validating signature\n" +
		strings.Repeat("Signature is not valid. Do you want to continue with installation? [y/N] \nPlease respond with yes/y or no/n\n", 1000)})
	if status, answer := e.install(t); status != http.StatusUnprocessableEntity || !strings.Contains(answer.Error, "signature next to the ISO file is wrong") {
		t.Errorf("install = %d %.300s", status, answer.Error)
	}
	if len(logs.String()) > 20000 {
		t.Error("all of it is in the log")
	}
	e.wantDefault(t, oldImage)
}

func TestInstallImage_LongErrorIsCut(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Error: strings.Repeat("x\n", 4086) + "https://bob:hunter2%2F@example.com/\n" + strings.Repeat("y", 1<<20)})
	if status, answer := e.install(t); status != http.StatusUnprocessableEntity || len(answer.Error) > 9000 || !strings.HasPrefix(answer.Error, "x\nx\n") {
		t.Errorf("install = %d with %d bytes", status, len(answer.Error))
	}
}

// After the answer that it takes too long, the installer finishes.
func TestInstallImage_FinishesLate(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 500 * time.Millisecond, CutAfter: 50 * time.Millisecond})
	t.Cleanup(api.SetImageInstallTimes(20*time.Millisecond, 200*time.Millisecond, 300*time.Millisecond))
	if status, answer := e.install(t); status != http.StatusGatewayTimeout {
		t.Errorf("install = %d %+v", status, answer)
	}
	got := e.waitForImages(t, installEnded)
	if got.Install.Result == nil || got.Install.Error != "" {
		t.Errorf("result = %+v", got.Install)
	}
	e.wantDefault(t, oldImage)
}

func TestInstallImage_DefaultCannotBeRestored(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
	e.fakeVyOS.SystemImageDefaultErrors[oldImage] = "no space left"
	status, answer := e.install(t)
	if status != http.StatusOK || !*answer.IsDefaultBoot || !strings.Contains(answer.Warning, "next reboot starts "+newImage) {
		t.Errorf("install = %d %+v", status, answer)
	}
	e.wantDefault(t, newImage)
}

// Somebody deletes an image during the download, and the installer adds the same
// version again. So its name was there before, but it is the default now.
func TestInstallImage_ReplacesADeletedOne(t *testing.T) {
	for name, tt := range map[string]struct {
		install testutil.Install
		status  int
	}{
		"works":      {testutil.Install{Output: testutil.SignedOutput}, http.StatusOK},
		"fails late": {testutil.Install{Error: "Error: no space left\n", FailsLate: true}, http.StatusUnprocessableEntity},
	} {
		t.Run(name, func(t *testing.T) {
			tt.install.Name, tt.install.Takes = "2025.11", 300*time.Millisecond
			e, _ := newImageEnv(t, tt.install)
			e.afterInstallerStarts(200*time.Millisecond, func() { e.fakeVyOS.DeleteOnCLI("2025.11") })
			status, answer := e.install(t)
			if status != tt.status || status == http.StatusOK && (answer.Name != "2025.11" || *answer.IsDefaultBoot) {
				t.Errorf("install = %d %+v", status, answer)
			}
			e.wantDefault(t, oldImage)
		})
	}
}

// Somebody installs 2026.03 on the command line at the same time, which the app
// must not take for its own image.
func TestInstallImage_AnotherOneOnTheCommandLine(t *testing.T) {
	for name, tt := range map[string]struct {
		install testutil.Install
		status  int
		named   string
	}{
		"both work":                  {testutil.Install{Name: newImage, Output: testutil.SignedOutput}, http.StatusOK, newImage},
		"ours fails":                 {testutil.Install{Error: "404 Client Error\n"}, http.StatusUnprocessableEntity, ""},
		"both work, and ours is cut": {testutil.Install{Name: newImage, CutAfter: 50 * time.Millisecond}, http.StatusBadGateway, ""},
		"ours is cut and dies":       {testutil.Install{Dies: true, CutAfter: 50 * time.Millisecond}, http.StatusBadGateway, ""},
	} {
		t.Run(name, func(t *testing.T) {
			tt.install.Takes = 500 * time.Millisecond
			e, _ := newImageEnv(t, tt.install)
			e.afterInstallerStarts(200*time.Millisecond, func() { e.fakeVyOS.RunInstallerOnCLI(true) })
			e.afterInstallerStarts(400*time.Millisecond, func() { e.fakeVyOS.RunInstallerOnCLI(false); e.fakeVyOS.InstallOnCLI("2026.03") })
			status, answer := e.install(t)
			if status != tt.status || answer.Name != tt.named {
				t.Errorf("install = %d %+v", status, answer)
			}
			if status != http.StatusOK && (!strings.Contains(answer.Error, "2026.03") || strings.Contains(answer.Error, "is incomplete")) {
				t.Errorf("error = %s", answer.Error)
			}
			e.wantDefault(t, oldImage)
		})
	}
}

// Both end at about the same time, so the default can be from either.
func TestInstallImage_AnotherOneEndsAtTheSameTime(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 300 * time.Millisecond})
	e.afterInstallerStarts(100*time.Millisecond, func() { e.fakeVyOS.RunInstallerOnCLI(true); e.fakeVyOS.InstallOnCLI("2026.03") })
	if status, answer := e.install(t); status != http.StatusBadGateway || answer.Name != "" {
		t.Errorf("install = %d %+v", status, answer)
	}
	e.wantDefault(t, oldImage)
}

// VyOS says that it worked, but nothing tells which image it was.
func TestInstallImage_UnknownName(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 200 * time.Millisecond})
	e.afterInstallerStarts(100*time.Millisecond, func() { e.fakeVyOS.InstallOnCLI("2026.03") })
	e.fakeVyOS.Locked(func() { e.fakeVyOS.KeepDefault = true })
	if status, answer := e.install(t); status != http.StatusBadGateway || answer.Name != "" || !strings.Contains(answer.Error, "which") {
		t.Errorf("install = %d %+v", status, answer)
	}
	e.wantDefault(t, oldImage)
}

func TestInstallImage_FailsAfterItChangedTheDefault(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Error: "Error: umount failed\n", FailsLate: true})
	if status, answer := e.install(t); status != http.StatusUnprocessableEntity || !strings.Contains(answer.Error, "umount failed") || !strings.Contains(answer.Error, newImage) {
		t.Errorf("install = %d %+v", status, answer)
	}
	e.wantDefault(t, oldImage)
}

// VyOS allows more names than those of its releases.
func TestInstallImage_NameOfTheRunningImage(t *testing.T) {
	for name, want := range map[string]string{
		"2026.11+custom": "", "_mine_": "", ".hidden": "", "mine-": "", strings.Repeat("a", 64): "",
		"-mine": `"-mine"`, "..": `".."`, "größe": `"größe"`,
	} {
		t.Run(name, func(t *testing.T) {
			e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
			e.fakeVyOS.KeepImages(func(string) testutil.Install {
				return testutil.Install{Name: newImage, Output: testutil.SignedOutput}
			}, testutil.Image{Name: name})
			status, answer := e.install(t)
			if want != "" {
				if status != http.StatusConflict || !strings.Contains(answer.Error, "Update VyOS on the command line") || !strings.Contains(answer.Error, want) || strings.Contains(answer.Error, "live system") {
					t.Errorf("install = %d %+v", status, answer)
				}
				return
			}
			if status != http.StatusOK {
				t.Errorf("install = %d %+v", status, answer)
			}
			e.wantDefault(t, name)
			// The pages can go back to it.
			_ = e.call(t, http.MethodPut, "/api/system/images/default", map[string]string{"name": newImage}, &answer)
			if status := e.call(t, http.MethodPut, "/api/system/images/default", map[string]string{"name": name}, &answer); status != http.StatusOK {
				t.Errorf("set as default = %d %+v", status, answer)
			}
		})
	}
}

// An app that has just started can't restore an image with such a name.
func TestWatchImageInstall_NameOfTheRunningImage(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{})
	e.fakeVyOS.KeepImages(func(string) testutil.Install {
		return testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 300 * time.Millisecond}
	}, testutil.Image{Name: "-mine"})
	go func() { _, _ = e.apiServer.VyOS.AddSystemImage(context.Background(), imageURL) }()
	e.waitForInstaller()
	e.apiServer.WatchImageInstall(context.Background())
	if got := e.images(t); !installEnded(got) || !strings.Contains(got.Install.Error, `"-mine"`) {
		t.Errorf("install = %+v", got.Install)
	}
}

// A failed install doesn't touch what the user has chosen for the next reboot.
func TestInstallImage_FailureKeepsTheChosenDefault(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Error: "Error: no space left\n"})
	_ = e.call(t, http.MethodPut, "/api/system/images/default", map[string]string{"name": "2025.11"}, &installAnswer{})
	if status, answer := e.install(t); status != http.StatusUnprocessableEntity {
		t.Errorf("install = %d %+v", status, answer)
	}
	e.wantDefault(t, "2025.11")
}

// The API of VyOS doesn't answer for a moment right after the install.
func TestInstallImage_DefaultIsRestoredLater(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
	t.Cleanup(api.SetImageInstallTimes(20*time.Millisecond, 10*time.Second, 10*time.Second))
	e.fakeVyOS.SystemImageDefaultErrors[oldImage] = "busy"
	time.AfterFunc(300*time.Millisecond, func() {
		e.fakeVyOS.Locked(func() { delete(e.fakeVyOS.SystemImageDefaultErrors, oldImage) })
	})
	if status, answer := e.install(t); status != http.StatusOK || *answer.IsDefaultBoot {
		t.Errorf("install = %d %+v", status, answer)
	}
	e.wantDefault(t, oldImage)
}

func TestInstallImage_Fails(t *testing.T) {
	const url = "https://bob:hunter2%2F@example.com/vyos.iso?token=hunter3"
	e, _ := newImageEnv(t, testutil.Install{Error: "The image cannot be fetched from: " + url + " 404 Client Error: Not Found for url: " + url +
		" HTTPSConnectionPool(host=&#x27;example.com&#x27;): /vyos.iso?token=hunter3 (hunter2/)\n"})
	status, answer := e.install(t)
	if status != http.StatusUnprocessableEntity || !strings.Contains(answer.Error, "404 Client Error") ||
		!strings.Contains(answer.Error, "example.com/vyos.iso") || !strings.Contains(answer.Error, "'example.com'") {
		t.Errorf("install = %d %+v", status, answer)
	}
	if got := e.images(t); !installEnded(got) || got.Install.Error != answer.Error {
		t.Errorf("install afterwards = %+v", got.Install)
	}
	e.wantDefault(t, oldImage)

	// A user name alone can be a token, which the installer also decodes.
	e, _ = newImageEnv(t, testutil.Install{Error: "404 for https://hunter5@example.com/vyos.iso (hunter5)\n"})
	status = e.call(t, http.MethodPost, "/api/system/images", map[string]string{"url": "https://hunter5@example.com/vyos.iso"}, &answer)
	if status != http.StatusUnprocessableEntity {
		t.Errorf("install = %d %+v", status, answer)
	}
}

func TestInstallImage_RefusesWhatLosesChanges(t *testing.T) {
	set := func(e *testEnv, confirm int) {
		if _, err := e.apiServer.VyOS.Configure(context.Background(), []vyos.ConfigOp{{Op: vyos.OpSet, Path: []string{"system", "host-name"}, Value: "r2"}}, confirm); err != nil {
			e.t.Fatal(err)
		}
	}
	for name, tt := range map[string]struct {
		prepare func(e *testEnv)
		status  int
		want    string
	}{
		"unsaved changes":  {func(e *testEnv) { set(e, 0) }, http.StatusConflict, "not saved"},
		"a changed secret": {func(e *testEnv) { e.setKey("hunter5") }, http.StatusConflict, "not saved"},
		"a countdown":      {func(e *testEnv) { set(e, 1) }, http.StatusConflict, "Safe apply"},
		"a saved countdown": {func(e *testEnv) {
			set(e, 1)
			_ = e.apiServer.VyOS.ConfigFileSave(context.Background(), "")
		}, http.StatusConflict, "Safe apply"},
		"another installer": {func(e *testEnv) {
			go func() { _, _ = e.apiServer.VyOS.AddSystemImage(context.Background(), "http://h/a.iso") }()
			e.waitForInstaller()
		}, http.StatusConflict, "already installing"},
		"a saved file that can't be read": {func(e *testEnv) { e.fakeVyOS.ShowErrors["file /config/config.boot"] = "hunter4" }, http.StatusUnprocessableEntity, "could not show"},
		"a timer that can't be read": {func(e *testEnv) {
			e.fakeVyOS.ShowErrors["file /run/systemd/transient/commit-confirm.timer"] = "x"
		}, http.StatusUnprocessableEntity, "could not show"},
		"no list of images": {func(e *testEnv) { e.fakeVyOS.ShowErrors["system image"] = "x" }, http.StatusUnprocessableEntity, "x"},
		"no running image":  {func(e *testEnv) { e.fakeVyOS.RunFromLiveSystem() }, http.StatusConflict, "which image is running"},
	} {
		for _, version := range []string{"2025.11", "2026.02", "2026.11"} {
			t.Run(name+" on "+version, func(t *testing.T) {
				e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 200 * time.Millisecond})
				e.fakeVyOS.Info["version"] = version
				if _, err := e.apiServer.VyOS.Info(context.Background()); err != nil {
					t.Fatal(err)
				}
				tt.prepare(e)
				before := len(e.fakeVyOS.RequestsTo("/image"))
				status, answer := e.install(t)
				if status != tt.status || !strings.Contains(answer.Error, tt.want) {
					t.Errorf("install = %d %+v, want %d and %q", status, answer, tt.status, tt.want)
				}
				if len(e.fakeVyOS.RequestsTo("/image")) != before {
					t.Error("VyOS was asked to install")
				}
			})
		}
	}
}

func (e *testEnv) setKey(value string) {
	e.fakeVyOS.Locked(func() {
		node := e.fakeVyOS.Config
		for _, name := range []string{"service", "https", "api", "keys", "id", "app"} {
			node = node[name].(map[string]any)
		}
		node["key"] = value
	})
}

func TestInstallImage_OnlyOneAtATime(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 400 * time.Millisecond})
	first := make(chan int, 1)
	go func() { status, _ := e.install(t); first <- status }()
	got := e.waitForImages(t, func(a imagesAnswer) bool { return a.Install != nil })
	if !got.Install.Running || time.Since(got.Install.Since) > 5*time.Second || got.Install.Result != nil || got.Install.Error != "" {
		t.Errorf("install = %+v", got.Install)
	}
	if status, answer := e.install(t); status != http.StatusConflict || !strings.Contains(answer.Error, "already installing") {
		t.Errorf("second install = %d %+v", status, answer)
	}
	// The installer would overwrite the one, and both change the boot menu.
	var answer installAnswer
	if status := e.call(t, http.MethodPut, "/api/system/images/default", map[string]string{"name": "2025.11"}, &answer); status != http.StatusConflict {
		t.Errorf("set the default = %d", status)
	}
	if status := e.call(t, http.MethodDelete, "/api/system/images?name=2025.11", nil, &answer); status != http.StatusConflict {
		t.Errorf("delete = %d", status)
	}
	if status := <-first; status != http.StatusOK {
		t.Errorf("first install = %d", status)
	}
	e.wantDefault(t, oldImage)
	// The same image again.
	if status, answer := e.install(t); status != http.StatusUnprocessableEntity || !strings.Contains(answer.Error, "File exists") {
		t.Errorf("again = %d %+v", status, answer)
	}
}

// After a restart of the app, VyOS goes on with the install.
func TestWatchImageInstall(t *testing.T) {
	for name, tt := range map[string]struct {
		install testutil.Install
		result  string
	}{
		"works": {testutil.Install{Name: newImage, Output: testutil.SignedOutput}, newImage},
		"dies":  {testutil.Install{Dies: true}, ""},
	} {
		t.Run(name, func(t *testing.T) {
			tt.install.Takes = 1500 * time.Millisecond
			e, _ := newImageEnv(t, tt.install)
			go func() { _, _ = e.apiServer.VyOS.AddSystemImage(context.Background(), imageURL) }()
			e.waitForInstaller()
			go e.apiServer.WatchImageInstall(t.Context())
			got := e.waitForImages(t, func(a imagesAnswer) bool { return a.Install != nil })
			if !got.Install.Running || got.Install.Result != nil || got.Install.Error != "" {
				t.Errorf("install = %+v", got.Install)
			}
			if status, _ := e.install(t); status != http.StatusConflict {
				t.Errorf("second install = %d, want 409", status)
			}
			got = e.waitForImages(t, installEnded)
			if tt.result == "" {
				if got.Install.Result != nil || got.Install.Error == "" {
					t.Errorf("install = %+v", got.Install)
				}
			} else if r := got.Install.Result; r == nil || r.Name != tt.result || *r.SignatureValid || *r.IsDefaultBoot {
				t.Errorf("install = %+v %+v", got.Install, r)
			}
			e.wantDefault(t, oldImage)
		})
	}
}

// Somebody clicks on "Install" while the app looks for the installer.
func TestWatchImageInstall_RefusedAttempt(t *testing.T) {
	for name, tt := range map[string]struct {
		takes   time.Duration
		attempt func(e *testEnv)
	}{
		"before the look": {2 * time.Second, func(e *testEnv) {
			e.fakeVyOS.Locked(func() { e.fakeVyOS.ShowErrors["system processes"] = "x" })
			if status, _ := e.install(t); status != http.StatusUnprocessableEntity {
				t.Errorf("attempt = %d", status)
			}
			e.fakeVyOS.Locked(func() { clear(e.fakeVyOS.ShowErrors) })
			e.apiServer.WatchImageInstall(context.Background())
		}},
		// It is running when the watcher has seen the installer.
		"after the look":                     {3 * time.Second, attemptDuringTheLook},
		"after the look, and ends meanwhile": {750 * time.Millisecond, attemptDuringTheLook},
	} {
		t.Run(name, func(t *testing.T) {
			e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: tt.takes})
			go func() { _, _ = e.apiServer.VyOS.AddSystemImage(context.Background(), imageURL) }()
			e.waitForInstaller()
			tt.attempt(e)
			if got := e.images(t); !installEnded(got) || got.Install.Result == nil || got.Install.Result.Name != newImage {
				t.Errorf("install = %+v", got.Install)
			}
			e.wantDefault(t, oldImage)
		})
	}
}

// The watcher sees the installer after 500 ms, and the attempt runs from 250 to
// 750 ms.
func attemptDuringTheLook(e *testEnv) {
	e.fakeVyOS.Locked(func() { e.fakeVyOS.ShowDelays["system processes"] = 500 * time.Millisecond })
	attempt := make(chan int, 1)
	time.AfterFunc(250*time.Millisecond, func() { status, _ := e.install(e.t); attempt <- status })
	e.apiServer.WatchImageInstall(context.Background())
	if status := <-attempt; status == http.StatusOK {
		e.t.Errorf("attempt = %d", status)
	}
}

// The installer has changed the default before the app is back, or the user has
// chosen another one before. Nothing tells which.
func TestWatchImageInstall_AnotherDefaultAtTheFirstLook(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Dies: true, Takes: 400 * time.Millisecond})
	e.fakeVyOS.InstallOnCLI(newImage)
	go func() { _, _ = e.apiServer.VyOS.AddSystemImage(context.Background(), imageURL) }()
	e.waitForInstaller()
	e.apiServer.WatchImageInstall(context.Background())
	got := e.images(t)
	if !installEnded(got) || !strings.Contains(got.Install.Error, "The next reboot starts "+newImage) ||
		!strings.Contains(got.Install.Error, oldImage) || strings.Contains(got.Install.Error, "without a new image") {
		t.Errorf("install = %+v", got.Install)
	}
	e.wantDefault(t, newImage)
}

// A user who installs right after the start of the app needs no watcher.
func TestWatchImageInstall_LeavesAnInstallOfTheAppAlone(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 500 * time.Millisecond})
	first := make(chan int, 1)
	go func() { status, _ := e.install(t); first <- status }()
	e.waitForImages(t, func(imagesAnswer) bool { return len(e.fakeVyOS.RequestsTo("/image")) > 0 })
	e.apiServer.WatchImageInstall(context.Background())
	if status := <-first; status != http.StatusOK {
		t.Errorf("install = %d", status)
	}
	if got := e.images(t); got.Install.Result == nil || !*got.Install.Result.SignatureValid {
		t.Errorf("install = %+v", got.Install)
	}
}

// Who installs on the command line is asked for the default, and anybody can
// have set it before.
func TestWatchImageInstall_LeavesOthersAlone(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{})
	e.fakeVyOS.InstallOnCLI(newImage)
	e.fakeVyOS.RunInstallerOnCLI(true)
	// VyOS doesn't answer at first.
	e.fakeVyOS.Locked(func() { e.fakeVyOS.ShowErrors["system processes"] = "x" })
	time.AfterFunc(100*time.Millisecond, func() { e.fakeVyOS.Locked(func() { clear(e.fakeVyOS.ShowErrors) }) })
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	e.apiServer.WatchImageInstall(ctx)
	if ctx.Err() != nil {
		t.Error("still watching")
	}
	if got := e.images(t); got.Install != nil {
		t.Errorf("install = %+v", got.Install)
	}
	e.wantDefault(t, newImage)
}

// The update of the app restarts it, so nobody would watch the install.
func TestUpdateOfTheApp_RefusedDuringAnInstall(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 2 * time.Second})
	e.apiServer.SelfUpgradeContainerName = "vyos-client"
	gitHub, err := selfupgrade.New(selfupgrade.Config{Repo: "walnuss0815/vyos-client"})
	if err != nil {
		t.Fatal(err)
	}
	e.apiServer.SelfUpgradeGitHub = gitHub
	first := make(chan int, 1)
	go func() { status, _ := e.install(t); first <- status }()
	e.waitForImages(t, func(imagesAnswer) bool { return len(e.fakeVyOS.RequestsTo("/image")) > 0 })
	pull := func(name string) int {
		return e.call(t, http.MethodPost, "/api/container/images", map[string]string{"name": name}, &installAnswer{})
	}
	commit := func(op string, path ...string) (int, undoAnswer) {
		return e.change(t, "/api/config/commit", map[string]any{"ops": []map[string]any{{"op": op, "path": path, "value": ""}}})
	}
	if status := pull("ghcr.io/walnuss0815/vyos-client:3.0.0"); status != http.StatusConflict {
		t.Errorf("pull = %d, want 409", status)
	}
	if status := pull("docker.io/library/nginx:1"); status != http.StatusOK {
		t.Errorf("pull of another image = %d", status)
	}
	for _, path := range [][]string{{"container", "name", "vyos-client", "image"}, {"container", "name"}} {
		if status, answer := commit("delete", path...); status != http.StatusConflict || !strings.Contains(answer.Error, "being installed") {
			t.Errorf("commit of %v = %d %+v", path, status, answer)
		}
	}
	if status, answer := commit("set", "container", "name", "web", "image"); status != http.StatusOK {
		t.Errorf("commit of another container = %d %+v", status, answer)
	}
	for name, want := range map[string]int{"web": http.StatusOK, "vyos-client": http.StatusConflict} {
		ops := []map[string]any{{"op": "delete", "path": []string{"container", "name"}, "value": name}}
		if status, answer := e.change(t, "/api/config/commit", map[string]any{"ops": ops}); status != want {
			t.Errorf("delete of %s = %d %+v, want %d", name, status, answer, want)
		}
	}
	if status := <-first; status != http.StatusOK {
		t.Errorf("install = %d", status)
	}
	if status, answer := commit("delete", "container", "name", "vyos-client"); status != http.StatusOK {
		t.Errorf("after the install = %d %+v", status, answer)
	}
	if status := pull("ghcr.io/walnuss0815/vyos-client:3.0.0"); status != http.StatusOK {
		t.Errorf("pull after the install = %d", status)
	}
}

// VyOS could reboot in the middle of the install when the time is up.
func TestSafeApply_RefusedDuringAnInstall(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput, Takes: 3 * time.Second})
	e.fakeVyOS.KeepRevisions(testutil.Revision{Time: time.Now(), User: "root", Via: "cli", Config: e.fakeVyOS.Config})
	first := make(chan int, 1)
	go func() { status, _ := e.install(t); first <- status }()
	e.waitForImages(t, func(imagesAnswer) bool { return len(e.fakeVyOS.RequestsTo("/image")) > 0 })
	ops := []map[string]any{{"op": "set", "path": []string{"system", "domain-name"}, "value": "x"}}
	for path, body := range map[string]map[string]any{
		"/api/config/commit":              {"ops": ops},
		"/api/config/import":              {"mode": "load", "content": testutil.ConfigText(e.fakeVyOS.Config)},
		"/api/config/rollback":            {},
		"/api/config/revisions/0/restore": {"time": "x", "newest": "x"},
	} {
		body["confirmSeconds"] = 60
		if status, answer := e.change(t, path, body); status != http.StatusConflict || !strings.Contains(answer.Error, "without Safe apply") || answer.Undo != nil {
			t.Errorf("%s = %d %+v", path, status, answer)
		}
	}
	if status, answer := e.change(t, "/api/config/commit", map[string]any{"ops": ops}); status != http.StatusOK {
		t.Errorf("a commit without Safe apply = %d %+v", status, answer)
	}
	if status := <-first; status != http.StatusOK {
		t.Errorf("install = %d", status)
	}
	if status, answer := e.change(t, "/api/config/commit", map[string]any{"ops": ops, "confirmSeconds": 60}); status != http.StatusOK {
		t.Errorf("after the install = %d %+v", status, answer)
	}
}

// VyOS starts the timer only after the commit, and for a change of service https
// even after its answer. An install that starts in between must not miss it.
func TestInstallImage_SafeApplyWithoutATimerYet(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
	body := map[string]any{"confirmSeconds": 60, "ops": []map[string]any{{"op": "set", "path": []string{"system", "host-name"}, "value": "r1"}}}
	if status, answer := e.change(t, "/api/config/commit", body); status != http.StatusOK {
		t.Fatalf("commit = %d %+v", status, answer)
	}
	e.fakeVyOS.Locked(func() { e.fakeVyOS.PendingConfirm = false })
	if status, answer := e.install(t); status != http.StatusConflict || !strings.Contains(answer.Error, "Safe apply") {
		t.Errorf("install = %d %+v", status, answer)
	}
	if got := e.images(t); got.Install != nil {
		t.Errorf("install = %+v", got.Install)
	}
	e.fakeVyOS.Locked(func() { e.fakeVyOS.PendingConfirm = true })
	if status, _ := e.change(t, "/api/config/commit/confirm", nil); status != http.StatusNoContent {
		t.Fatalf("confirm = %d", status)
	}
	if status, answer := e.install(t); status != http.StatusOK {
		t.Errorf("install after the confirmation = %d %+v", status, answer)
	}
}

// Only a change that can have started a timer holds up an install.
func TestInstallImage_AfterAFailedSafeApply(t *testing.T) {
	set := []map[string]any{{"op": "set", "path": []string{"container", "x"}, "value": "y"}}
	for name, tt := range map[string]struct {
		path    string
		body    map[string]any
		prepare func(e *testEnv)
		failure int
		install int
	}{
		"invalid":                     {"/api/config/commit", map[string]any{"ops": []map[string]any{{"op": "x", "path": []string{"a"}}}}, nil, 400, http.StatusOK},
		"masked value that is gone":   {"/api/config/commit", map[string]any{"ops": []map[string]any{{"op": "delete", "path": []string{"system", "login"}, "value": "••••••••"}}}, nil, 409, http.StatusOK},
		"refused by VyOS":             {"/api/config/commit", map[string]any{"ops": set}, nil, 422, http.StatusOK},
		"rejected file":               {"/api/config/import", map[string]any{"mode": "load", "content": "x"}, func(e *testEnv) { e.fakeVyOS.LoadError = "x" }, 422, http.StatusOK},
		"shifted revision":            {"/api/config/revisions/0/restore", map[string]any{"time": "x", "newest": "x"}, nil, 409, http.StatusOK},
		"refused, but the timer runs": {"/api/config/commit", map[string]any{"ops": set}, func(e *testEnv) { e.fakeVyOS.TimerSurvivesFailure = true }, 422, http.StatusConflict},
		"timeout": {"/api/config/commit", map[string]any{"ops": []map[string]any{{"op": "set", "path": []string{"system", "host-name"}, "value": "r1"}}}, func(e *testEnv) {
			e.t.Cleanup(api.SetChangeTimeout(200 * time.Millisecond))
			e.interceptVyOS(e.t, oldImage, 0, func(request string) {
				if strings.HasPrefix(request, "/configure") {
					time.Sleep(600 * time.Millisecond)
				}
			})
		}, http.StatusGatewayTimeout, http.StatusConflict},
	} {
		t.Run(name, func(t *testing.T) {
			e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
			e.fakeVyOS.KeepRevisions(testutil.Revision{Time: time.Now(), User: "root", Via: "cli", Config: e.fakeVyOS.Config})
			e.fakeVyOS.Verify = map[string]func(any) string{"container": func(node any) string {
				if node == nil {
					return ""
				}
				return "Container image is mandatory!"
			}}
			if tt.prepare != nil {
				tt.prepare(e)
			}
			tt.body["confirmSeconds"] = 60
			if status, answer := e.change(t, tt.path, tt.body); status != tt.failure {
				t.Fatalf("change = %d %+v, want %d", status, answer, tt.failure)
			}
			// Only the memory of the app is meant here, not the timer itself.
			time.Sleep(700 * time.Millisecond)
			e.fakeVyOS.Locked(func() { e.fakeVyOS.PendingConfirm = false })
			if status, answer := e.install(t); status != tt.install {
				t.Errorf("install = %d %+v, want %d", status, answer, tt.install)
			}
		})
	}
}

// VyOS goes on with the change, and nobody knows yet if it has started the timer.
func TestInstallImage_BrowserGoesAwayFromASafeApply(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
	e.interceptVyOS(t, oldImage, 0, func(request string) {
		if strings.HasPrefix(request, "/configure") {
			time.Sleep(400 * time.Millisecond)
		}
	})
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	req := e.newJSONRequest(t, http.MethodPost, "/api/config/commit", map[string]any{"confirmSeconds": 60,
		"ops": []map[string]any{{"op": "set", "path": []string{"system", "host-name"}, "value": "r1"}}})
	if resp, err := e.client.Do(req.WithContext(ctx)); err == nil {
		_ = resp.Body.Close()
		t.Fatal("the browser didn't go away")
	}
	time.Sleep(400 * time.Millisecond)
	e.fakeVyOS.Locked(func() { e.fakeVyOS.PendingConfirm = false })
	if status, _ := e.install(t); status != http.StatusConflict {
		t.Errorf("install = %d, want 409", status)
	}
}

// One that fails doesn't hide another one, whose timer can't be seen yet.
func TestInstallImage_FailedSafeApplyAfterAnother(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
	body := map[string]any{"confirmSeconds": 60, "ops": []map[string]any{{"op": "set", "path": []string{"system", "host-name"}, "value": "r1"}}}
	if status, _ := e.change(t, "/api/config/commit", body); status != http.StatusOK {
		t.Fatalf("commit = %d", status)
	}
	e.fakeVyOS.Locked(func() { e.fakeVyOS.PendingConfirm = false; e.fakeVyOS.LoadError = "x" })
	if status, _ := e.change(t, "/api/config/rollback", map[string]any{"confirmSeconds": 60}); status != http.StatusUnprocessableEntity {
		t.Fatalf("rollback = %d", status)
	}
	if status, _ := e.install(t); status != http.StatusConflict {
		t.Errorf("install = %d, want 409", status)
	}
}

type changesAnswer struct {
	Lines []struct {
		Added bool
		Words []string
	}
	UnsavedChanges *bool
	OtherVersion   *bool
	Error          string
}

func TestImageChanges(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
	_, _ = e.install(t)
	changes := func(name string) (int, changesAnswer) {
		var answer changesAnswer
		return e.call(t, http.MethodGet, "/api/system/images/changes?name="+name, nil, &answer), answer
	}
	if status, got := changes(newImage); status != http.StatusOK || got.Lines == nil || len(got.Lines) != 0 || *got.UnsavedChanges || got.OtherVersion == nil || *got.OtherVersion {
		t.Errorf("right after the install = %d %+v", status, got)
	}

	if _, err := e.apiServer.VyOS.Configure(context.Background(), []vyos.ConfigOp{{Op: vyos.OpSet, Path: []string{"system", "host-name"}, Value: "r2"}}, 0); err != nil {
		t.Fatal(err)
	}
	e.setKey("hunter5")
	if status, got := changes(newImage); status != http.StatusOK || len(got.Lines) != 0 || !*got.UnsavedChanges {
		t.Errorf("not saved = %d %+v", status, got)
	}
	if err := e.apiServer.VyOS.ConfigFileSave(context.Background(), ""); err != nil {
		t.Fatal(err)
	}
	status, got := changes(newImage)
	var lines []string
	for _, line := range got.Lines {
		lines = append(lines, map[bool]string{true: "+", false: "-"}[line.Added]+strings.Join(line.Words, " "))
	}
	want := "-service https api keys id app key ••••••••\n+service https api keys id app key ••••••••\n-system host-name r1\n+system host-name r2"
	if status != http.StatusOK || strings.Join(lines, "\n") != want || *got.UnsavedChanges || *got.OtherVersion {
		t.Errorf("saved = %d %s", status, strings.Join(lines, "\n"))
	}

	for name, want := range map[string]int{"": 400, "..%2Fetc": 400, "-x": 400, "a%20b": 400, "x:%2F%2Fetc": 400, "2024.1": 404} {
		if status, got := changes(name); status != want || got.Error == "" {
			t.Errorf("%q = %d %+v, want %d", name, status, got, want)
		}
	}
	// VyOS would download these, or read the running system or the whole disk,
	// even if an image has such a name.
	for _, name := range []string{"http", "https", "ftp", "ftps", "sftp", "ssh", "scp", "tftp", "running", "disk-install"} {
		e.fakeVyOS.InstallOnCLI(name)
		if status, got := changes(name); status != http.StatusNotFound || got.Error == "" {
			t.Errorf("%q = %d %+v, want 404", name, status, got)
		}
	}
	for _, r := range e.fakeVyOS.RequestsTo("/show") {
		if strings.Contains(string(r.Data), "://") && !strings.Contains(string(r.Data), newImage+"://") {
			t.Errorf("VyOS was asked for %s", r.Data)
		}
	}
	e.fakeVyOS.ShowErrors["file "+newImage+"://opt/vyatta/etc/config/config.boot"] = "hunter4"
	if status, _ := changes(newImage); status != http.StatusUnprocessableEntity {
		t.Errorf("unreadable = %d", status)
	}
	e.fakeVyOS.Locked(func() { clear(e.fakeVyOS.ShowErrors) })
	e.fakeVyOS.ShowErrors["file /config/config.boot"] = "hunter4"
	if status, _ := changes(newImage); status != http.StatusUnprocessableEntity {
		t.Errorf("unreadable = %d", status)
	}
}

// After a start of the new version, what it has converted differs too.
func TestImageChanges_OtherVersion(t *testing.T) {
	e, _ := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
	e.fakeVyOS.Migrate = func(config map[string]any) { config["system"].(map[string]any)["name"] = "r1" }
	_, _ = e.install(t)
	for _, tt := range []struct{ start, other string }{{newImage, oldImage}, {oldImage, newImage}} {
		_ = e.call(t, http.MethodPut, "/api/system/images/default", map[string]string{"name": tt.start}, &installAnswer{})
		if resp := e.doJSON(t, http.MethodPost, "/api/system/reboot", nil); resp.StatusCode != http.StatusNoContent {
			t.Fatalf("reboot = %d", resp.StatusCode)
		}
		var got changesAnswer
		status := e.call(t, http.MethodGet, "/api/system/images/changes?name="+tt.other, nil, &got)
		if status != http.StatusOK || got.OtherVersion == nil || !*got.OtherVersion || len(got.Lines) != 1 {
			t.Errorf("%s runs: %s = %d %+v", tt.start, tt.other, status, got)
		}
	}
}

type migrationAnswer struct {
	Time, FromVersion, ToVersion string
	Lines                        []struct {
		Added bool
		Words []string
	}
	ConfigLoaded *bool
}

func TestImageMigration(t *testing.T) {
	e, logs := newImageEnv(t, testutil.Install{Name: newImage, Output: testutil.SignedOutput})
	e.fakeVyOS.KeepRevisions(testutil.Revision{Time: time.Now(), User: "root", Via: "init", Config: e.fakeVyOS.Config})
	e.fakeVyOS.Migrate = func(config map[string]any) {
		config["system"].(map[string]any)["name"] = "r1"
		delete(config["system"].(map[string]any), "host-name")
	}
	migration := func() (answer migrationAnswer) {
		t.Helper()
		if status := e.call(t, http.MethodGet, "/api/system/images/migration", nil, &answer); status != http.StatusOK {
			t.Fatalf("migration = %d: %s", status, logs)
		}
		return answer
	}
	if got := migration(); got.Time != "" || got.Lines == nil || len(got.Lines) != 0 || got.ConfigLoaded == nil || !*got.ConfigLoaded {
		t.Errorf("before = %+v", got)
	}
	_, _ = e.install(t)
	_ = e.call(t, http.MethodPut, "/api/system/images/default", map[string]string{"name": newImage}, &installAnswer{})
	if resp := e.doJSON(t, http.MethodPost, "/api/system/reboot", nil); resp.StatusCode != http.StatusNoContent {
		t.Fatalf("reboot = %d", resp.StatusCode)
	}
	check := func(when string) {
		t.Helper()
		got := migration()
		if got.FromVersion != oldImage || got.ToVersion != newImage || len(got.Lines) != 2 || got.Time == "" {
			t.Errorf("%s = %+v", when, got)
		}
		if _, err := time.Parse(time.DateTime, got.Time); err != nil {
			t.Error(err)
		}
	}
	check("after the restart")
	e.fakeVyOS.LoadIncomplete = true
	if got := migration(); *got.ConfigLoaded {
		t.Error("an incomplete configuration counts as loaded")
	}
	// What the user changes later isn't part of it.
	_ = e.call(t, http.MethodPost, "/api/config/commit", map[string]any{"ops": []map[string]any{{"op": "set", "path": []string{"system", "domain-name"}, "value": "x"}}}, &map[string]any{})
	if err := e.apiServer.VyOS.ConfigFileSave(context.Background(), ""); err != nil {
		t.Fatal(err)
	}
	check("after another commit")
	// Without the history, the saved configuration has to do.
	e.fakeVyOS.Locked(func() { e.fakeVyOS.KeepRevisions() })
	e.fakeVyOS.ShowOutputs["system commit"] = "commit-revisions is not configured;\n"
	if got := migration(); len(got.Lines) != 3 || got.ToVersion != newImage {
		t.Errorf("without a history = %+v", got)
	}
	e.fakeVyOS.ShowErrors["file /tmp/vyos-config-status"] = "x"
	if got := migration(); got.ConfigLoaded != nil {
		t.Errorf("unknown = %v", *got.ConfigLoaded)
	}
}

func TestImageChangesAndMigration_RequireAuth(t *testing.T) {
	e := newTestEnv(t)
	for _, path := range []string{"changes?name=1.4", "migration"} {
		resp := e.doJSON(t, http.MethodGet, "/api/system/images/"+path, nil)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s = %d, want 401", path, resp.StatusCode)
		}
	}
}

func TestReboot_WaitsForAnInstall(t *testing.T) {
	for _, path := range []string{"/api/system/reboot", "/api/system/poweroff"} {
		e, _ := newImageEnv(t, testutil.Install{Name: newImage, Hangs: true})
		t.Cleanup(api.SetImageInstallTimes(20*time.Millisecond, 1500*time.Millisecond, 300*time.Millisecond))
		t.Cleanup(e.fakeVyOS.EndInstaller)
		call := func() (int, string) {
			resp := e.doJSON(t, http.MethodPost, path, nil)
			defer func() { _ = resp.Body.Close() }()
			body, _ := io.ReadAll(resp.Body)
			return resp.StatusCode, string(body)
		}
		go func() {
			_ = e.doJSON(t, http.MethodPost, "/api/system/images", map[string]string{"url": imageURL}).Body.Close()
		}()
		_ = e.waitForImages(t, func(a imagesAnswer) bool { return a.Install != nil && a.Install.Running })
		if status, body := call(); status != http.StatusConflict || !strings.Contains(body, "being installed") {
			t.Errorf("%s during an install = %d %s, want 409", path, status, body)
		}

		// Then it is the way to end the installer.
		_ = e.waitForImages(t, func(a imagesAnswer) bool { return a.Install.Running && a.Install.Error != "" })
		if status, body := call(); status != http.StatusNoContent {
			t.Errorf("%s while the installer hangs = %d %s", path, status, body)
		}
	}
}
