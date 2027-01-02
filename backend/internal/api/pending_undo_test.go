package api_test

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

type undoAnswer struct {
	Error string
	Undo  *struct {
		Seconds int
		Certain bool
	}
}

func (e *testEnv) change(t *testing.T, path string, body map[string]any) (int, undoAnswer) {
	t.Helper()
	resp := e.doJSON(t, http.MethodPost, path, body)
	defer func() { _ = resp.Body.Close() }()
	var answer undoAnswer
	_ = json.NewDecoder(resp.Body).Decode(&answer)
	return resp.StatusCode, answer
}

// newFailingEnv has a router that rejects the configuration of every commit in
// "container", and all requests that change it.
func newFailingEnv(t *testing.T) (*testEnv, map[string]func(confirmSeconds int) (int, undoAnswer)) {
	e := newTestEnv(t)
	e.login(t)
	at := time.Now().Add(-time.Hour)
	config := func(name string) map[string]any { return map[string]any{"system": map[string]any{"host-name": name}} }
	e.fakeVyOS.Config = config("b")
	e.fakeVyOS.SavedConfig = config("saved")
	e.fakeVyOS.KeepRevisions(
		testutil.Revision{Time: at, User: "root", Via: "cli", Config: config("b")},
		testutil.Revision{Time: at.Add(-time.Hour), User: "root", Via: "cli", Config: config("a")},
	)
	e.fakeVyOS.Verify = map[string]func(any) string{"container": func(any) string { return "Container image is mandatory!" }}

	times := []string{at.Format(time.DateTime), at.Add(-time.Hour).Format(time.DateTime)}
	request := func(path string, body map[string]any) func(int) (int, undoAnswer) {
		return func(confirmSeconds int) (int, undoAnswer) {
			body["confirmSeconds"] = confirmSeconds
			return e.change(t, path, body)
		}
	}
	return e, map[string]func(int) (int, undoAnswer){
		"commit": request("/api/config/commit", map[string]any{
			"ops": []map[string]any{{"op": "set", "path": []string{"system", "host-name"}, "value": "c"}}}),
		"merge":    request("/api/config/import", map[string]any{"mode": "merge", "content": "system {\n}\n"}),
		"load":     request("/api/config/import", map[string]any{"mode": "load", "content": testutil.ConfigText(config("c"))}),
		"restore":  request("/api/config/revisions/1/restore", map[string]any{"time": times[1], "newest": times[0]}),
		"rollback": request("/api/config/rollback", map[string]any{}),
	}
}

func TestFailedChange_SaysIfVyOSWillUndoIt(t *testing.T) {
	for _, name := range []string{"commit", "merge", "load", "restore", "rollback"} {
		t.Run(name, func(t *testing.T) {
			e, changes := newFailingEnv(t)
			change := changes[name]

			// Like 2025.11.
			if status, answer := change(90); status != http.StatusUnprocessableEntity || answer.Undo != nil {
				t.Errorf("without a timer = %d %+v", status, answer)
			}

			e.fakeVyOS.TimerSurvivesFailure = true
			if status, answer := change(0); status != http.StatusUnprocessableEntity || answer.Undo != nil {
				t.Errorf("without Safe apply = %d %+v", status, answer)
			}
			status, answer := change(90)
			if status != http.StatusUnprocessableEntity || !strings.Contains(answer.Error, "Commit failed") {
				t.Errorf("= %d %+v", status, answer)
			}
			// VyOS rounds up to 2 minutes, and the request took some time.
			if undo := answer.Undo; undo == nil || !undo.Certain || undo.Seconds < 100 || undo.Seconds > 120 {
				t.Fatalf("undo = %+v", undo)
			}

			// The timer that runs now is not from the next change.
			if _, answer := change(90); !strings.Contains(answer.Error, "Another confirm is pending") {
				t.Errorf("second change = %+v", answer)
			}
			applied := e.fakeVyOS.Config
			if status, _ := e.change(t, "/api/config/commit/confirm", nil); status != http.StatusNoContent || e.fakeVyOS.PendingConfirm {
				t.Errorf("stop = %d, pending %v", status, e.fakeVyOS.PendingConfirm)
			}
			if !reflect.DeepEqual(e.fakeVyOS.Config, applied) {
				t.Error("stopping changed the configuration")
			}
			if status, _ := e.change(t, "/api/config/commit/confirm", nil); status != http.StatusConflict {
				t.Errorf("second stop = %d, want 409", status)
			}
		})
	}
}

func TestFailedChange_UnclearIfVyOSWillUndoIt(t *testing.T) {
	e, changes := newFailingEnv(t)
	delete(e.fakeVyOS.ShowFuncs, "log tail 3000")
	if _, answer := changes["commit"](90); answer.Undo == nil || answer.Undo.Certain {
		t.Errorf("without a log = %+v", answer.Undo)
	}

	e.fakeVyOS.LoadError = "Syntax error"
	e.fakeVyOS.ShowFuncs["log tail 3000"] = func() string {
		return time.Now().Format(time.Stamp) + " vyos a[1]: x\n" + time.Now().Add(-time.Hour).Format(time.Stamp) + " vyos a[1]: x\n"
	}
	if _, answer := changes["load"](90); answer.Undo != nil {
		t.Errorf("rejected before the commit = %+v", answer.Undo)
	}
}

// A saved change stays after the reboot that should undo it.
func TestSave_WaitsForTheConfirmation(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	if status, answer := e.change(t, "/api/config/commit", map[string]any{"confirmSeconds": 60,
		"ops": []map[string]any{{"op": "set", "path": []string{"system", "host-name"}, "value": "r2"}}}); status != http.StatusOK {
		t.Fatalf("commit = %d %+v", status, answer)
	}
	if status, answer := e.change(t, "/api/config/save", nil); status != http.StatusConflict || !strings.Contains(answer.Error, "Safe apply") || e.fakeVyOS.SavedConfig != nil {
		t.Errorf("save before the confirmation = %d %+v, saved %v", status, answer, e.fakeVyOS.SavedConfig)
	}
	_, _ = e.change(t, "/api/config/commit/confirm", nil)
	if status, answer := e.change(t, "/api/config/save", nil); status != http.StatusNoContent || e.fakeVyOS.SavedConfig == nil {
		t.Errorf("save = %d %+v", status, answer)
	}

	// Without an answer, a change could be waiting.
	e.fakeVyOS.ShowErrors["file /run/systemd/transient/commit-confirm.timer"] = "x"
	if status, _ := e.change(t, "/api/config/save", nil); status == http.StatusNoContent {
		t.Error("saved without knowing if a change waits")
	}
}
