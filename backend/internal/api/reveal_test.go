package api_test

import (
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

var secretPath = []string{"service", "https", "api", "key"}

func (e *testEnv) reveal(t *testing.T, path []string, password string) (*http.Response, string) {
	t.Helper()
	resp := e.doJSON(t, http.MethodPost, "/api/config/reveal", map[string]any{"path": path, "password": password})
	defer func() { _ = resp.Body.Close() }()
	b, _ := io.ReadAll(resp.Body)
	return resp, string(b)
}

func TestReveal_LogsWhoAndWhat(t *testing.T) {
	e, logs := newBackupEnv(t)
	resp, body := e.reveal(t, secretPath, backupPassword)
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, "hunter2") {
		t.Fatalf("reveal = %d", resp.StatusCode)
	}
	if got := resp.Header.Get("Cache-Control"); got != "no-store" {
		t.Errorf("Cache-Control = %q", got)
	}
	if !strings.Contains(logs.String(), `level=WARN msg="sensitive value revealed" user=admin path="service https api key"`) {
		t.Errorf("the reveal is not in the log: %s", logs)
	}
	if strings.Contains(logs.String(), "hunter2") || strings.Contains(logs.String(), backupPassword) {
		t.Error("a secret is in the log")
	}
}

func TestReveal_NeedsPassword(t *testing.T) {
	e, logs := newBackupEnv(t)
	for password, want := range map[string]int{"": http.StatusBadRequest, "wr0ng": http.StatusForbidden} {
		// The answer must not tell which paths exist or are secrets.
		var bodies []string
		for _, path := range [][]string{secretPath, {"service", "https", "api", "keys", "id", "none", "key"}, {"system", "host-name"}, {}} {
			resp, body := e.reveal(t, path, password)
			// This test isn't about the limit.
			e.apiServer.Limiter.RecordSuccess("127.0.0.1")
			if resp.StatusCode != want || resp.Header.Get("Cache-Control") != "no-store" {
				t.Errorf("reveal of %v with %q = %d, want %d", path, password, resp.StatusCode, want)
			}
			bodies = append(bodies, body)
		}
		for _, body := range bodies {
			if body != bodies[0] || strings.Contains(body, "hunter2") {
				t.Errorf("answers differ or have the secret: %q", bodies)
			}
		}
	}
	if resp := e.doJSON(t, http.MethodGet, "/api/auth/session", nil); resp.StatusCode != http.StatusOK {
		t.Errorf("session after a wrong password = %d", resp.StatusCode)
	}
	if strings.Contains(logs.String(), "value revealed") || strings.Contains(logs.String(), "wr0ng") {
		t.Errorf("a refused reveal counts as one, or its password is in the log: %s", logs)
	}
	if !strings.Contains(logs.String(), `level=WARN msg="reveal refused" user=admin path="service https api key"`) {
		t.Errorf("the refused reveal is not in the log: %s", logs)
	}
}

func TestReveal_SharesTheLimitOfTheLogin(t *testing.T) {
	e, _ := newBackupEnv(t)
	e.apiServer.Limiter.BaseDelay = time.Hour
	for range 3 {
		_, _ = e.reveal(t, secretPath, "wrong")
	}
	for range 2 {
		_ = e.doJSON(t, http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": "wrong"})
	}
	if resp, body := e.reveal(t, secretPath, backupPassword); resp.StatusCode != http.StatusTooManyRequests ||
		resp.Header.Get("Retry-After") == "" || strings.Contains(body, "hunter2") {
		t.Errorf("reveal after 5 wrong passwords = %d, want 429", resp.StatusCode)
	}
}

func TestReveal_RouterUnreachable(t *testing.T) {
	e, _ := newBackupEnv(t)
	e.fakeVyOS.Close()
	if resp, _ := e.reveal(t, secretPath, backupPassword); resp.StatusCode != http.StatusServiceUnavailable {
		t.Errorf("reveal without the router = %d, want 503", resp.StatusCode)
	}
}

func TestReveal_StaticLogin(t *testing.T) {
	e := newTestEnv(t)
	e.fakeVyOS.Config["service"] = map[string]any{"https": map[string]any{"api": map[string]any{"key": "hunter2"}}}
	e.login(t)
	if resp, _ := e.reveal(t, secretPath, "wrong"); resp.StatusCode != http.StatusForbidden {
		t.Errorf("reveal with a wrong password = %d, want 403", resp.StatusCode)
	}
	if resp, body := e.reveal(t, secretPath, "s3cret-password"); resp.StatusCode != http.StatusOK || !strings.Contains(body, "hunter2") {
		t.Errorf("reveal = %d", resp.StatusCode)
	}
}
