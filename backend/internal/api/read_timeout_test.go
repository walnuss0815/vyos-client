package api_test

import (
	"net/http"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/api"
)

// A read that asks VyOS several times, each up to 30 s, would end with a closed
// connection after 60 s. With the limit it ends with an error in time.
func TestReads_EndWithAnErrorInTime(t *testing.T) {
	t.Cleanup(api.SetChangeTimeout(400 * time.Millisecond))
	e := newTestEnv(t)
	e.login(t)
	for _, key := range []string{"system uptime", "system cpu", "system memory", "system storage"} {
		e.fakeVyOS.ShowDelays[key] = 150 * time.Millisecond
	}

	started := time.Now()
	resp := e.doJSON(t, http.MethodGet, "/api/system/resources", nil)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusBadGateway || time.Since(started) > 550*time.Millisecond {
		t.Errorf("status %d after %s, want 502 after 400ms", resp.StatusCode, time.Since(started))
	}
}

// Some reads are a POST, because they need the password.
func TestBackup_EndsWithAnErrorInTime(t *testing.T) {
	e, _ := newBackupEnv(t)
	e.interceptVyOS(t, "2026.11", 0, func(string) { time.Sleep(200 * time.Millisecond) })
	t.Cleanup(api.SetChangeTimeout(400 * time.Millisecond))

	started := time.Now()
	resp, _ := e.backup(t, backupPassword)
	if resp.StatusCode != http.StatusBadGateway || time.Since(started) > 550*time.Millisecond {
		t.Errorf("status %d after %s, want 502 after 400ms", resp.StatusCode, time.Since(started))
	}
}

// Those that wait for longer have their own limits.
func TestDiagnostics_KeepTheirOwnLimit(t *testing.T) {
	t.Cleanup(api.SetChangeTimeout(200 * time.Millisecond))
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.Ping = func(host string, _ int) (string, string) {
		time.Sleep(400 * time.Millisecond)
		return "PING " + host, ""
	}
	resp := e.doJSON(t, http.MethodPost, "/api/diagnostics/ping", map[string]any{"target": "192.0.2.1", "count": 3})
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Errorf("status %d, want 200", resp.StatusCode)
	}
}
