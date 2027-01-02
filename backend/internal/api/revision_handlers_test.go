package api_test

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

func revisionConfig(hostname, secret string) map[string]any {
	return map[string]any{
		"system": map[string]any{
			"host-name": hostname,
			"login": map[string]any{"user": map[string]any{"bob": map[string]any{
				"authentication": map[string]any{"encrypted-password": secret},
			}}},
		},
		"service": map[string]any{"snmp": map[string]any{"community": map[string]any{secret: map[string]any{"authorization": "ro"}}}},
	}
}

// newRevisionEnv has the revisions c, b and a, one minute apart. Nothing that
// the server answers or logs may contain "hunter2".
func newRevisionEnv(t *testing.T) (e *testEnv, times []string, call func(method, path string, body any) (int, string)) {
	t.Helper()
	e = newTestEnv(t)
	var logs bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&logs, nil))
	start := time.Date(2026, 12, 28, 12, 0, 0, 0, time.Local)
	var revisions []testutil.Revision
	for i, name := range []string{"c", "b", "a"} {
		at := start.Add(-time.Duration(i) * time.Minute)
		times = append(times, at.Format(time.DateTime))
		revisions = append(revisions, testutil.Revision{Time: at, User: "root", Via: "cli", Config: revisionConfig(name, "hunter2-"+name)})
	}
	e.fakeVyOS.Config = revisionConfig("c", "hunter2-c")
	e.fakeVyOS.KeepRevisions(revisions...)
	call = func(method, path string, body any) (int, string) {
		t.Helper()
		resp := e.doJSON(t, method, path, body)
		defer func() { _ = resp.Body.Close() }()
		b, _ := io.ReadAll(resp.Body)
		if strings.Contains(string(b)+logs.String(), "hunter2") {
			t.Errorf("%s %s: a secret in the answer or the log: %s %s", method, path, b, logs.String())
		}
		return resp.StatusCode, strings.TrimSpace(string(b))
	}
	return e, times, call
}

func (e *testEnv) hostname() any { return e.fakeVyOS.Config["system"].(map[string]any)["host-name"] }

func TestRevisions(t *testing.T) {
	e, times, call := newRevisionEnv(t)
	query := func(time, newest string) string {
		return "?" + url.Values{"time": {time}, "newest": {newest}}.Encode()
	}
	restore := map[string]any{"time": times[1], "newest": times[0]}

	for path, method := range map[string]string{
		"/api/config/revisions":           http.MethodGet,
		"/api/config/revisions/1/diff":    http.MethodGet,
		"/api/config/revisions/1/restore": http.MethodPost,
	} {
		if status, _ := call(method, path, nil); status != http.StatusUnauthorized {
			t.Errorf("%s without a session: status = %d, want 401", path, status)
		}
	}
	// Its timer starts after the commit, so the answer has the whole window.
	e.fakeVyOS.Info["version"] = "2026.03"
	e.login(t)

	want := `{"revisions":[{"number":0,"time":"` + times[0] + `","user":"root","via":"cli"},` +
		`{"number":1,"time":"` + times[1] + `","user":"root","via":"cli"},` +
		`{"number":2,"time":"` + times[2] + `","user":"root","via":"cli"}]}`
	if status, body := call(http.MethodGet, "/api/config/revisions", nil); status != http.StatusOK || body != want {
		t.Errorf("list = %d %s, want %s", status, body, want)
	}

	diff := func(from, to string) string {
		const hidden = "••••••••"
		return `{"lines":[` +
			`{"added":false,"words":["service","snmp","community","` + hidden + `","authorization","ro"]},` +
			`{"added":true,"words":["service","snmp","community","` + hidden + `","authorization","ro"]},` +
			`{"added":false,"words":["system","host-name","` + from + `"]},{"added":true,"words":["system","host-name","` + to + `"]},` +
			`{"added":false,"words":["system","login","user","bob","authentication","encrypted-password","` + hidden + `"]},` +
			`{"added":true,"words":["system","login","user","bob","authentication","encrypted-password","` + hidden + `"]}]}`
	}
	for path, want := range map[string]string{
		"/api/config/revisions/1/diff" + query(times[1], times[0]):                   diff("a", "b"),
		"/api/config/revisions/1/diff" + query(times[1], times[0]) + "&restore=true": diff("c", "b"),
		"/api/config/revisions/0/diff" + query(times[0], times[0]) + "&restore=true": `{"lines":[]}`,
	} {
		if status, body := call(http.MethodGet, path, nil); status != http.StatusOK || body != want {
			t.Errorf("%s = %d %s, want %s", path, status, body, want)
		}
	}

	for _, number := range []string{"x", "-1", "+1", "01", "1.gz", "..%2F..%2Fconfig", "99999999999999999999"} {
		for method, path := range map[string]string{http.MethodGet: "/diff", http.MethodPost: "/restore"} {
			if status, body := call(method, "/api/config/revisions/"+number+path, restore); status != http.StatusBadRequest {
				t.Errorf("%s %s = %d %s, want 400", number, path, status, body)
			}
		}
	}
	for name, body := range map[string]map[string]any{
		"another time":   {"time": times[2], "newest": times[0]},
		"another newest": {"time": times[1], "newest": times[1]},
		"no time":        {},
	} {
		if status, _ := call(http.MethodPost, "/api/config/revisions/1/restore", body); status != http.StatusConflict {
			t.Errorf("restore with %s: status = %d, want 409", name, status)
		}
	}
	if status, _ := call(http.MethodPost, "/api/config/revisions/3/restore", restore); status != http.StatusConflict {
		t.Error("an unknown revision was not refused")
	}
	if status, _ := call(http.MethodGet, "/api/config/revisions/1/diff"+query(times[2], times[0]), nil); status != http.StatusConflict {
		t.Error("the diff of a shifted revision was not refused")
	}
	if status, _ := call(http.MethodPost, "/api/config/revisions/1/restore",
		map[string]any{"time": times[1], "newest": times[0], "confirmSeconds": 5}); status != http.StatusBadRequest {
		t.Error("a window that is too short was not refused")
	}
	if e.hostname() != "c" {
		t.Fatalf("host name = %v, a refused restore changed something", e.hostname())
	}

	status, body := call(http.MethodPost, "/api/config/revisions/1/restore",
		map[string]any{"time": times[1], "newest": times[0], "confirmSeconds": 90})
	if status != http.StatusOK || body != `{"pendingConfirm":true,"confirmSeconds":120}` || e.hostname() != "b" {
		t.Errorf("restore = %d %s, host name = %v", status, body, e.hostname())
	}
	if status, body := call(http.MethodPost, "/api/config/revisions/2/restore",
		map[string]any{"time": times[2], "newest": times[0], "confirmSeconds": 90}); status != http.StatusConflict || !strings.Contains(body, "waits for its confirmation") {
		t.Errorf("a second restore = %d %s", status, body)
	}
	if status, _ := call(http.MethodPost, "/api/config/commit/confirm", nil); status != http.StatusNoContent {
		t.Errorf("confirm = %d", status)
	}
	// The restore is a commit of its own, so the numbers have shifted.
	if status, _ := call(http.MethodPost, "/api/config/revisions/1/restore", restore); status != http.StatusConflict {
		t.Errorf("restore after a commit = %d, want 409", status)
	}
}

// What VyOS writes about a revision that it can't load can contain its
// secrets, and what it returns can be something else than a configuration.
func TestRevisions_ErrorsHaveNoSecrets(t *testing.T) {
	e := newTestEnv(t)
	var logs bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&logs, nil))
	e.login(t)
	const now, old = "2026-12-28 12:00:00", "2026-12-28 11:00:00"
	e.fakeVyOS.ShowOutputs["system commit"] = "0  " + now + "  by root  via cli\n1  " + old + "  by root  via cli\n"
	good := testutil.ConfigText(map[string]any{"system": map[string]any{"password": `hunter2&"x`}})
	restore := func() (int, string) { return e.restoreRejected(t, old, now) }
	diff := func() (int, string) {
		resp := e.doJSON(t, http.MethodGet, "/api/config/revisions/1/diff?restore=true&"+url.Values{"time": {old}, "newest": {now}}.Encode(), nil)
		defer func() { _ = resp.Body.Close() }()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}

	for name, tt := range map[string]struct {
		revision string
		call     func() (int, string)
		status   int
		want     string
	}{
		"rejected restore":            {good, restore, http.StatusUnprocessableEntity, "Value '••••••••' is invalid"},
		"rejected, unreadable file":   {"password hunter2 x\n// config-version:", restore, http.StatusUnprocessableEntity, "VyOS rejected this configuration."},
		"diff of an unreadable file":  {"system {\npassword \"hunter2\nhunter2\"\n}\n// config-version:", diff, http.StatusBadGateway, "line 2"},
		"diff of an unknown revision": {"Invalid revision number 1 hunter2", diff, http.StatusBadGateway, "failed loading the revision"},
	} {
		logs.Reset()
		e.fakeVyOS.ShowOutputs["system commit file 0"] = good
		e.fakeVyOS.ShowOutputs["system commit file 1"] = tt.revision
		status, body := tt.call()
		if status != tt.status || !strings.Contains(body, tt.want) {
			t.Errorf("%s = %d %s, want %d with %q", name, status, body, tt.status, tt.want)
		}
		if strings.Contains(body+logs.String(), "hunter2") {
			t.Errorf("%s: a secret in the answer or the log: %s %s", name, body, logs.String())
		}
	}
}

// restoreRejected restores revision 1 on a router that rejects it.
func (e *testEnv) restoreRejected(t *testing.T, at, newest string) (int, string) {
	t.Helper()
	e.fakeVyOS.LoadError = "Value 'hunter2&amp;&quot;x' is invalid"
	resp := e.doJSON(t, http.MethodPost, "/api/config/revisions/1/restore", map[string]any{"time": at, "newest": newest})
	defer func() { _ = resp.Body.Close() }()
	var body struct{ Error string }
	_ = json.NewDecoder(resp.Body).Decode(&body)
	return resp.StatusCode, body.Error
}

func TestRestoreRevision_RateLimited(t *testing.T) {
	e, times, call := newRevisionEnv(t)
	e.apiServer.CommitLimiter = auth.NewRequestLimiter(1, time.Minute)
	e.login(t)
	body := map[string]any{"time": times[2], "newest": times[1]}
	if status, _ := call(http.MethodPost, "/api/config/revisions/1/restore", body); status != http.StatusConflict {
		t.Errorf("first = %d, want 409", status)
	}
	if status, _ := call(http.MethodPost, "/api/config/revisions/1/restore", body); status != http.StatusTooManyRequests {
		t.Errorf("second = %d, want 429", status)
	}
}

// saveSecret puts a secret into the file that a rollback loads.
func (e *testEnv) saveSecret(secret string) {
	e.fakeVyOS.ShowOutputs["file /config/config.boot"] = "########## FILE INFO ##########\nType:\t\tASCII text\n\n" +
		"########## FILE DATA ##########\n" + testutil.ConfigText(revisionConfig("b", secret))
}

func TestRollback_MessagesHaveNoSecrets(t *testing.T) {
	e, _, call := newRevisionEnv(t)
	e.login(t)
	rollback := func() (int, string) { return call(http.MethodPost, "/api/config/rollback", map[string]any{}) }

	// One is saved, the other one is running.
	e.saveSecret("hunter2-b")
	e.fakeVyOS.LoadError = "Values hunter2-b and hunter2-c are invalid"
	if status, body := rollback(); status != http.StatusUnprocessableEntity || !strings.Contains(body, "Values •••••••• and •••••••• are invalid") {
		t.Errorf("rejected = %d %s", status, body)
	}

	// Nobody knows what is secret if the file can't be read.
	delete(e.fakeVyOS.ShowOutputs, "file /config/config.boot")
	if status, body := rollback(); status != http.StatusUnprocessableEntity || !strings.Contains(body, "VyOS rejected this configuration.") {
		t.Errorf("rejected, unreadable file = %d %s", status, body)
	}
	e.fakeVyOS.LoadError, e.fakeVyOS.CommitOutput = "", "WARNING: hunter2-b is weak"
	if status, body := rollback(); status != http.StatusOK || !strings.Contains(body, "It can contain secrets") {
		t.Errorf("message, unreadable file = %d %s", status, body)
	}
}
