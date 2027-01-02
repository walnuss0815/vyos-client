package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
)

// A Safe apply cuts off the browser, and VyOS undoes it with a reboot. The
// browser then sends the same commit again, to an app that has forgotten it.
func TestAppStart_RefusesAChangeFromBeforeARestart(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	var commits atomic.Int32
	e.interceptVyOS(t, "2026.11", 0, func(request string) {
		if strings.HasPrefix(request, "/configure ") {
			commits.Add(1)
		}
	})

	const path, body = "/api/config/commit", `{"ops":[{"op":"set","path":["system","host-name"],"value":"r1"}]}`
	send := func(handler http.Handler, method, path, start, id string) *httptest.ResponseRecorder {
		req := e.newJSONRequest(t, method, path, json.RawMessage(body))
		for _, cookie := range e.jar.Cookies(req.URL) {
			req.AddCookie(cookie)
		}
		req.Header.Set(auth.CSRFHeaderName, e.csrfToken())
		if start != "" {
			req.Header.Set("X-App-Start", start)
		}
		if id != "" {
			req.Header.Set("Idempotency-Key", id)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec
	}

	before := e.apiServer.Routes()
	start := send(before, http.MethodGet, "/api/auth/session", "", "").Header().Get("X-App-Start")
	if start == "" {
		t.Fatal("the session doesn't say which start of the app it is from")
	}
	if rec := send(before, http.MethodPost, path, start, "a"); rec.Code != http.StatusOK || commits.Load() != 1 {
		t.Fatalf("first commit: %d %s, %d commits", rec.Code, rec.Body, commits.Load())
	}

	after := e.apiServer.Routes()
	for _, path := range []string{
		path, "/api/config/commit/confirm", "/api/config/save", "/api/config/rollback", "/api/config/import",
		"/api/config/revisions/1/restore", "/api/system/reboot", "/api/system/poweroff", "/api/system/images",
	} {
		refused := send(after, http.MethodPost, path, start, "b")
		var answer struct {
			Error     string
			Restarted *struct{ SecondsAgo float64 }
		}
		if err := json.Unmarshal(refused.Body.Bytes(), &answer); err != nil {
			t.Fatal(err)
		}
		if refused.Code != http.StatusConflict || !strings.Contains(answer.Error, "has restarted") ||
			answer.Restarted == nil || answer.Restarted.SecondsAgo <= 0 || answer.Restarted.SecondsAgo > 60 {
			t.Errorf("%s: %d %s, want a 409 that says when the app has started", path, refused.Code, refused.Body)
		}
		if now := refused.Header().Get("X-App-Start"); now == "" || now == start {
			t.Errorf("%s: start = %q, want the new one", path, now)
		}
	}
	if commits.Load() != 1 {
		t.Errorf("%d commits, want 1", commits.Load())
	}

	now := send(after, http.MethodGet, "/api/auth/session", start, "").Header().Get("X-App-Start")
	for name, start := range map[string]string{"the new start": now, "a script": ""} {
		before := commits.Load()
		if rec := send(after, http.MethodPost, path, start, name); rec.Code != http.StatusOK || commits.Load() != before+1 {
			t.Errorf("%s: %d %s, %d more commits, want 1", name, rec.Code, rec.Body, commits.Load()-before)
		}
	}
}
