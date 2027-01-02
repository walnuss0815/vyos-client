package api_test

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

const backupPassword = "s3cret-password"

func newBackupEnv(t *testing.T) (*testEnv, *bytes.Buffer) {
	t.Helper()
	e := newVyOSUserTestEnv(t, "admin", vyosUserRealSHA512CryptHash)
	var logs bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&logs, nil))
	e.fakeVyOS.Config["system"].(map[string]any)["host-name"] = "r1/x"
	e.fakeVyOS.Config["service"] = map[string]any{"https": map[string]any{"api": map[string]any{"key": "hunter2"}}}
	e.fakeVyOS.KeepRevisions(testutil.Revision{Time: time.Now(), User: "root", Via: "cli", Config: e.fakeVyOS.Config})
	e.login(t)
	return e, &logs
}

func (e *testEnv) backup(t *testing.T, password string) (*http.Response, string) {
	t.Helper()
	resp := e.doJSON(t, http.MethodPost, "/api/config/backup", map[string]string{"password": password})
	defer func() { _ = resp.Body.Close() }()
	b, _ := io.ReadAll(resp.Body)
	return resp, string(b)
}

func TestBackup(t *testing.T) {
	e, logs := newBackupEnv(t)
	resp, body := e.backup(t, backupPassword)
	if resp.StatusCode != http.StatusOK || resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("backup = %d, Cache-Control %q", resp.StatusCode, resp.Header.Get("Cache-Control"))
	}
	var backup struct{ FileName, Content string }
	if err := json.Unmarshal([]byte(body), &backup); err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`^r1-x-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.boot$`).MatchString(backup.FileName) {
		t.Errorf("file name = %q", backup.FileName)
	}
	if backup.Content != testutil.ConfigText(e.fakeVyOS.Config) || !strings.Contains(backup.Content, "hunter2") {
		t.Error("the content isn't the configuration with its secrets")
	}
	if !strings.Contains(logs.String(), `level=WARN msg="configuration backup downloaded" user=admin`) {
		t.Errorf("the download is not in the log: %s", logs)
	}
	if strings.Contains(logs.String(), "hunter2") || strings.Contains(logs.String(), backupPassword) {
		t.Error("a secret is in the log")
	}

	// It can be restored, and what VyOS then says has no secrets.
	e.fakeVyOS.Config["service"] = map[string]any{}
	restore := map[string]any{"content": backup.Content, "mode": "load"}
	if resp := e.doJSON(t, http.MethodPost, "/api/config/import", restore); resp.StatusCode != http.StatusOK {
		t.Errorf("restore = %d", resp.StatusCode)
	}
	if got := testutil.ConfigText(e.fakeVyOS.Config); got != backup.Content {
		t.Error("the restore didn't bring everything back")
	}
}

func TestBackup_NeedsPassword(t *testing.T) {
	e, logs := newBackupEnv(t)
	for password, want := range map[string]int{"": http.StatusBadRequest, strings.Repeat("a", 129): http.StatusBadRequest, "wrong": http.StatusForbidden} {
		if resp, body := e.backup(t, password); resp.StatusCode != want || strings.Contains(body, "hunter2") {
			t.Errorf("backup with %d characters = %d, want %d", len(password), resp.StatusCode, want)
		}
	}
	if resp := e.doJSON(t, http.MethodGet, "/api/auth/session", nil); resp.StatusCode != http.StatusOK {
		t.Errorf("session after a wrong password = %d", resp.StatusCode)
	}
	// They count together with those at the login.
	for range 4 {
		_ = e.doJSON(t, http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": "wrong"})
	}
	if resp, _ := e.backup(t, backupPassword); resp.StatusCode != http.StatusTooManyRequests || resp.Header.Get("Retry-After") == "" {
		t.Errorf("backup after 5 wrong passwords = %d, want 429", resp.StatusCode)
	}
	if strings.Contains(logs.String(), "backup downloaded") {
		t.Error("a refused download is in the log")
	}

	e.client.Jar = nil
	if resp, _ := e.backup(t, backupPassword); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("backup without a session = %d, want 401", resp.StatusCode)
	}
}

func TestBackup_RefusesWhatIsNotComplete(t *testing.T) {
	for name, tt := range map[string]struct {
		change func(e *testEnv)
		status int
		want   string
	}{
		"unconfirmed commit": {func(e *testEnv) {
			_ = e.doJSON(t, http.MethodPost, "/api/config/commit", map[string]any{
				"ops": []map[string]any{{"op": "set", "path": []string{"system", "domain-name"}, "value": "x"}}, "confirmSeconds": 60,
			})
		}, http.StatusConflict, "waiting for its confirmation"},
		"no history": {func(e *testEnv) {
			e.fakeVyOS.KeepRevisions()
			e.fakeVyOS.ShowOutputs["system commit"] = "commit-revisions is not configured;\ncommit log is empty or stale:\n\n0  2026-12-28 12:00:00  by root  via cli"
		}, http.StatusConflict, "Commit Archive"},
		"cut off": {func(e *testEnv) { showInsteadOfRevision(e, func(text string) string { return text[:len(text)/2] }) },
			http.StatusBadGateway, "failed creating the backup"},
		"cut off in the footer": {func(e *testEnv) {
			showInsteadOfRevision(e, func(text string) string { return text[:strings.Index(text, "// Release")] })
		}, http.StatusBadGateway, "failed creating the backup"},
		"cut off in the middle": {func(e *testEnv) {
			showInsteadOfRevision(e, func(text string) string { return strings.Replace(text, "}\n", "", 1) })
		}, http.StatusBadGateway, "failed creating the backup"},
	} {
		t.Run(name, func(t *testing.T) {
			e, logs := newBackupEnv(t)
			tt.change(e)
			resp, body := e.backup(t, backupPassword)
			if resp.StatusCode != tt.status || !strings.Contains(body, tt.want) {
				t.Errorf("backup = %d %s, want %d with %q", resp.StatusCode, body, tt.status, tt.want)
			}
			if strings.Contains(body+logs.String(), "hunter2") || strings.Contains(logs.String(), "backup downloaded") {
				t.Errorf("a secret or a download in the answer or the log: %s %s", body, logs)
			}
		})
	}
}

// showInsteadOfRevision changes what the server shows for the newest revision.
func showInsteadOfRevision(e *testEnv, change func(string) string) {
	e.fakeVyOS.KeepRevisions()
	e.fakeVyOS.ShowOutputs["system commit"] = "0  2026-12-28 12:00:00  by root  via cli\n"
	e.fakeVyOS.ShowOutputs["system commit file 0"] = change(testutil.ConfigText(e.fakeVyOS.Config))
}

func TestImport_ErrorsOfAFullReplace(t *testing.T) {
	e, logs := newBackupEnv(t)
	file := testutil.ConfigText(map[string]any{"system": map[string]any{"password": "hunter3"}})
	for name, tt := range map[string]struct {
		content, vyosError string
		status             int
		want               string
	}{
		"secrets":    {file, "[ x &#x27;hunter2&#x27; hunter3 ] is invalid", http.StatusUnprocessableEntity, "[ x '••••••••' •••••••• ] is invalid"},
		"unreadable": {"system {", "Syntax error on line 1", http.StatusUnprocessableEntity, "Syntax error on line 1"},
		"too large for VyOS": {file, "Part exceeded maximum size of 1024KB.", http.StatusRequestEntityTooLarge,
			"The file is larger than VyOS accepts, by default 1 MB."},
		"too large for the app": {strings.Repeat("a", 3<<20), "", http.StatusRequestEntityTooLarge, "The file is too large: this app accepts about 2 MB."},
	} {
		e.fakeVyOS.LoadError = tt.vyosError
		resp := e.doJSON(t, http.MethodPost, "/api/config/import", map[string]any{"content": tt.content, "mode": "load"})
		var body struct{ Error string }
		_ = json.NewDecoder(resp.Body).Decode(&body)
		if resp.StatusCode != tt.status || body.Error != tt.want {
			t.Errorf("%s = %d %q, want %d %q", name, resp.StatusCode, body.Error, tt.status, tt.want)
		}
	}
	if strings.Contains(logs.String(), "hunter") {
		t.Errorf("a secret in the log: %s", logs)
	}
}
