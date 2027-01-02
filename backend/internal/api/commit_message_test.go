package api_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

func TestChanges_AnswerWithWhatVyOSSays(t *testing.T) {
	const archive = "scp://bob:pw1@192.0.2.1/a: timed out"
	const traceback = "Traceback (most recent call last):\n  File \"/usr/lib/x.py\", line 1, in f\n    g()\nValueError: x\n"
	hidden := map[string]string{
		"WARNING: " + archive:            "WARNING: scp://••••••••@192.0.2.1/a: timed out",
		"WARNING: {'password': 'pw1'}":   "WARNING: {'password': '••••••••'}",
		"WARNING: careful\n" + traceback: "WARNING: careful\nValueError: x",
		"":                               "",
	}
	// The user didn't enter the secrets of a file, so they are masked anywhere.
	loaded := map[string]string{"WARNING: hunter2-b is weak": "WARNING: •••••••• is weak"}

	e, times, call := newRevisionEnv(t)
	e.login(t)
	e.saveSecret("hunter2-b")
	for name, request := range map[string]struct {
		path string
		body map[string]any
		want []map[string]string
	}{
		"commit": {"/api/config/commit", map[string]any{"ops": []map[string]any{
			{"op": "set", "path": []string{"system", "domain-name"}, "value": "x"}}}, []map[string]string{hidden}},
		"merge":    {"/api/config/import", map[string]any{"mode": "merge", "content": "x"}, []map[string]string{hidden}},
		"rollback": {"/api/config/rollback", map[string]any{}, []map[string]string{hidden, loaded}},
		"import": {"/api/config/import", map[string]any{"mode": "load",
			"content": testutil.ConfigText(revisionConfig("b", "hunter2-b"))}, []map[string]string{hidden, loaded}},
		"restore": {"/api/config/revisions/1/restore", map[string]any{"time": times[1], "newest": times[0]}, []map[string]string{hidden, loaded}},
	} {
		for _, outputs := range request.want {
			for output, want := range outputs {
				// With a timer, the revisions keep their numbers.
				e.fakeVyOS.PendingConfirm = false
				request.body["confirmSeconds"] = 60
				e.fakeVyOS.CommitOutput = output
				status, answer := call(http.MethodPost, request.path, request.body)
				var got map[string]any
				if err := json.Unmarshal([]byte(answer), &got); err != nil {
					t.Fatal(err)
				}
				message, isThere := got["message"]
				if status != http.StatusOK || isThere != (want != "") || (isThere && message != want) {
					t.Errorf("%s: %q = %d %s, want %q", name, output, status, answer, want)
				}
			}
		}
	}
}
