package api_test

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

type changeRequest struct {
	method, path string
	body         map[string]any
}

// newUnconfirmedEnv has a router on which each of the changes works.
func newUnconfirmedEnv(t *testing.T, version string) (*testEnv, map[string]changeRequest) {
	t.Helper()
	e, times, _ := newRevisionEnv(t)
	e.fakeVyOS.Info["version"] = version
	e.fakeVyOS.SavedConfig = revisionConfig("saved", "x")
	e.fakeVyOS.SystemImageDefaultOutputs["2026.11"] = "done"
	e.login(t)
	return e, map[string]changeRequest{
		"commit": {http.MethodPost, "/api/config/commit", map[string]any{
			"ops": []map[string]any{{"op": "set", "path": []string{"system", "host-name"}, "value": "d"}}}},
		"merge":         {http.MethodPost, "/api/config/import", map[string]any{"mode": "merge", "content": "system {\n}\n"}},
		"load":          {http.MethodPost, "/api/config/import", map[string]any{"mode": "load", "content": testutil.ConfigText(revisionConfig("d", "x"))}},
		"restore":       {http.MethodPost, "/api/config/revisions/1/restore", map[string]any{"time": times[1], "newest": times[0]}},
		"rollback":      {http.MethodPost, "/api/config/rollback", map[string]any{}},
		"default image": {http.MethodPut, "/api/system/images/default", map[string]any{"name": "2026.11"}},
	}
}

func (e *testEnv) sendChange(t *testing.T, r changeRequest) (int, undoAnswer) {
	t.Helper()
	resp := e.doJSON(t, r.method, r.path, r.body)
	defer func() { _ = resp.Body.Close() }()
	var answer undoAnswer
	_ = json.NewDecoder(resp.Body).Decode(&answer)
	return resp.StatusCode, answer
}

func wantUnconfirmed(t *testing.T, status int, answer undoAnswer) {
	t.Helper()
	if status != http.StatusConflict || !strings.Contains(answer.Error, "waits for its confirmation") ||
		!strings.Contains(answer.Error, "command line") || !strings.Contains(answer.Error, "try again") || answer.Undo != nil {
		t.Errorf("= %d %+v, want 409 that says what to wait for", status, answer)
	}
}

// When the time is up, VyOS would lose a second change with its reboot. With a
// reload, the second one would make the first one permanent.
func TestChanges_RefusedWhileAnotherWaitsForItsConfirmation(t *testing.T) {
	for _, name := range []string{"commit", "merge", "load", "restore", "rollback", "default image"} {
		for _, version := range []string{"2026.02", "2026.11"} {
			t.Run(name+" on "+version, func(t *testing.T) {
				e, changes := newUnconfirmedEnv(t, version)
				change := changes[name]
				// Not by this app: from the command line, or before it was restarted.
				e.fakeVyOS.Change(func() { e.fakeVyOS.PendingConfirm = true })
				before := e.fakeVyOS.Config
				sent := func() int {
					return len(e.fakeVyOS.RequestsTo("/configure")) + len(e.fakeVyOS.RequestsTo("/config-file")) + len(e.fakeVyOS.RequestsTo("/image"))
				}
				sentBefore := sent()
				status, answer := e.sendChange(t, change)
				wantUnconfirmed(t, status, answer)
				if name != "default image" {
					change.body["confirmSeconds"] = 60
					status, answer = e.sendChange(t, change)
					wantUnconfirmed(t, status, answer)
					delete(change.body, "confirmSeconds")
				}
				if sent() != sentBefore || !reflect.DeepEqual(e.fakeVyOS.Config, before) {
					t.Error("VyOS got the change")
				}

				// VyOS has undone it.
				e.fakeVyOS.Change(func() { e.fakeVyOS.PendingConfirm = false })
				if status, answer := e.sendChange(t, change); status != http.StatusOK {
					t.Errorf("afterwards = %d %+v", status, answer)
				}
			})
		}
	}
}

func TestChanges_GoOnAfterTheConfirmation(t *testing.T) {
	e, changes := newUnconfirmedEnv(t, "2026.11")
	first := changeRequest{http.MethodPost, "/api/config/commit", map[string]any{"confirmSeconds": 60,
		"ops": []map[string]any{{"op": "set", "path": []string{"system", "domain-name"}, "value": "first"}}}}
	if status, answer := e.sendChange(t, first); status != http.StatusOK {
		t.Fatalf("first = %d %+v", status, answer)
	}
	status, answer := e.sendChange(t, changes["commit"])
	wantUnconfirmed(t, status, answer)
	if status, _ := e.change(t, "/api/config/commit/confirm", nil); status != http.StatusNoContent {
		t.Fatalf("confirm = %d", status)
	}
	if status, answer := e.sendChange(t, changes["commit"]); status != http.StatusOK || e.hostname() != "d" || e.domainName() != "first" {
		t.Errorf("second = %d %+v, config %v", status, answer, e.fakeVyOS.Config["system"])
	}
}

// The second user sends the change while the first one is being applied, so
// there is no timer yet.
func TestChanges_RefusedAfterWaitingForASafeApply(t *testing.T) {
	for _, version := range []string{"2026.03", "2026.11"} {
		t.Run(version, func(t *testing.T) {
			e, changes := newUnconfirmedEnv(t, version)
			type result struct {
				status int
				answer undoAnswer
			}
			second := make(chan result, 1)
			var once sync.Once
			e.interceptVyOS(t, version, 0, func(request string) {
				if strings.HasPrefix(request, "/configure") {
					once.Do(func() {
						go func() { status, answer := e.sendChange(t, changes["commit"]); second <- result{status, answer} }()
						time.Sleep(100 * time.Millisecond)
					})
				}
			})
			first := changeRequest{http.MethodPost, "/api/config/commit", map[string]any{"confirmSeconds": 60,
				"ops": []map[string]any{{"op": "set", "path": []string{"system", "domain-name"}, "value": "first"}}}}
			if status, answer := e.sendChange(t, first); status != http.StatusOK {
				t.Fatalf("first = %d %+v", status, answer)
			}
			got := <-second
			wantUnconfirmed(t, got.status, got.answer)
			if e.hostname() != "c" {
				t.Errorf("host name = %v, the second change was applied", e.hostname())
			}
		})
	}
}

// VyOS answers to a change of service https before it commits. Until it starts
// the timer, nothing on the router shows it.
func TestChanges_RefusedBeforeTheTimerShows(t *testing.T) {
	e, changes := newUnconfirmedEnv(t, "2026.11")
	e.fakeVyOS.CommitOutput = "Requested HTTP API server configuration change; commit will be called in the background"
	change := changes["commit"]
	change.body["confirmSeconds"] = 60
	if status, answer := e.sendChange(t, change); status != http.StatusOK {
		t.Fatalf("first = %d %+v", status, answer)
	}
	e.fakeVyOS.Change(func() { e.fakeVyOS.PendingConfirm = false; e.fakeVyOS.CommitOutput = "" })
	delete(change.body, "confirmSeconds")
	status, answer := e.sendChange(t, change)
	wantUnconfirmed(t, status, answer)
	saved := e.fakeVyOS.SavedConfig
	save := changeRequest{http.MethodPost, "/api/config/save", nil}
	if status, answer := e.sendChange(t, save); status != http.StatusConflict || !strings.Contains(answer.Error, "nothing was saved") || !reflect.DeepEqual(e.fakeVyOS.SavedConfig, saved) {
		t.Errorf("save = %d %+v, want 409", status, answer)
	}

	e.fakeVyOS.Change(func() { e.fakeVyOS.PendingConfirm = true })
	status, answer = e.sendChange(t, change)
	wantUnconfirmed(t, status, answer)
	// From now on, the timer itself counts: here, the time is up.
	e.fakeVyOS.Change(func() { e.fakeVyOS.PendingConfirm = false })
	if status, answer := e.sendChange(t, change); status != http.StatusOK {
		t.Errorf("after the timer = %d %+v", status, answer)
	}
	if status, answer := e.sendChange(t, save); status != http.StatusNoContent {
		t.Errorf("save after the timer = %d %+v", status, answer)
	}
}

// Otherwise nobody could change anything on a router that can't show the file.
func TestChanges_GoOnIfTheTimerCantBeRead(t *testing.T) {
	e, changes := newUnconfirmedEnv(t, "2026.11")
	e.fakeVyOS.ShowErrors["file /run/systemd/transient/commit-confirm.timer"] = "x"
	for name, change := range changes {
		if name == "restore" {
			continue // Its number shifts with the others.
		}
		if status, answer := e.sendChange(t, change); status != http.StatusOK {
			t.Errorf("%s = %d %+v", name, status, answer)
		}
	}
}

// Newer versions start the timer before the commit, which can take long. If the
// page counted from the answer, it would offer to keep a change that is gone.
func TestChanges_AnswerWithTheSecondsThatAreLeft(t *testing.T) {
	for _, name := range []string{"commit", "merge", "load", "restore", "rollback"} {
		for version, early := range map[string]bool{"2026.03": false, "2026.11": true} {
			t.Run(name+" on "+version, func(t *testing.T) {
				t.Parallel()
				e, changes := newUnconfirmedEnv(t, version)
				e.interceptVyOS(t, version, 0, func(request string) {
					if strings.HasPrefix(request, "/config") {
						time.Sleep(1100 * time.Millisecond)
					}
				})
				change := changes[name]
				change.body["confirmSeconds"] = 60
				resp := e.doJSON(t, change.method, change.path, change.body)
				defer func() { _ = resp.Body.Close() }()
				var answer struct{ ConfirmSeconds int }
				if err := json.NewDecoder(resp.Body).Decode(&answer); err != nil || resp.StatusCode != http.StatusOK {
					t.Fatalf("= %d, %v", resp.StatusCode, err)
				}
				if got := answer.ConfirmSeconds; early && (got > 58 || got < 40) || !early && got != 60 {
					t.Errorf("%d seconds left, timer starts early: %v", got, early)
				}
			})
		}
	}
}
