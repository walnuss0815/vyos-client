package api_test

import (
	"bytes"
	"io"
	"net/http"
	"strings"
	"testing"
)

// The addresses of the commit archive contain passwords on older versions of
// VyOS. The browser only knows them as masked.
func TestCommit_DeletesMaskedAddress(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.Config["system"] = map[string]any{"config-management": map[string]any{
		"commit-archive": map[string]any{
			"location":       []any{"scp://bob:hunter2@192.0.2.1/a", "scp://bob:hunter3@192.0.2.1/b", "scp://eve:hunter4@192.0.2.1/b"},
			"source-address": "192.0.2.7",
		},
	}}
	for _, test := range []struct {
		op, value string
		status    int
	}{
		{"set", "scp://••••••••@192.0.2.1/a", http.StatusBadRequest},
		{"delete", "scp://••••••••@192.0.2.1/b", http.StatusUnprocessableEntity},
		{"delete", "scp://••••••••@192.0.2.1/c", http.StatusConflict},
		{"delete", "scp://••••••••@192.0.2.1/a", http.StatusOK},
	} {
		resp := e.doJSON(t, http.MethodPost, "/api/config/commit", map[string]any{"ops": []map[string]any{{
			"op": test.op, "path": []string{"system", "config-management", "commit-archive", "location"}, "value": test.value,
		}}})
		body, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if resp.StatusCode != test.status || strings.Contains(string(body), "hunter") {
			t.Errorf("%s %s: status %d, want %d: %s", test.op, test.value, resp.StatusCode, test.status, body)
		}

		if len(e.fakeVyOS.Requests) == 0 {
			continue
		}
		last := e.fakeVyOS.Requests[len(e.fakeVyOS.Requests)-1]
		if committed := last.Endpoint == "/configure"; committed != (test.status == http.StatusOK) {
			t.Errorf("%s %s: last request %s %s", test.op, test.value, last.Endpoint, last.Data)
		}
		if test.status == http.StatusOK && !bytes.Contains(last.Data, []byte(`"value":"scp://bob:hunter2@192.0.2.1/a"`)) {
			t.Errorf("deleted %s", last.Data)
		}
	}
}

// If one part of a commit fails, VyOS still uploads the rest and says in the
// same answer where to.
func TestCommit_ErrorWithoutPasswords(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.Verify = map[string]func(any) string{"system": func(any) string {
		return "Unable to upload \"scp://bob:hunter2@192.0.2.1/a/config.boot\": timed out"
	}}
	resp := e.doJSON(t, http.MethodPost, "/api/config/commit", map[string]any{"ops": []map[string]any{{
		"op": "set", "path": []string{"system", "host-name"}, "value": "a",
	}}})
	defer func() { _ = resp.Body.Close() }()
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusUnprocessableEntity || strings.Contains(string(body), "hunter2") ||
		!strings.Contains(string(body), "scp://••••••••@192.0.2.1/a") {
		t.Errorf("status %d: %s", resp.StatusCode, body)
	}
}
