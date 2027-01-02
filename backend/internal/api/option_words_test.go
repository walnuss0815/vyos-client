package api_test

import (
	"io"
	"net/http"
	"net/url"
	"strings"
	"testing"
)

func TestConfigPaths_WordsThatVyOSTakesForOptions(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.Config["container"] = map[string]any{"name": map[string]any{"db": map[string]any{
		"environment": map[string]any{"DB_PASSWORD": map[string]any{"value": "hunter2"}},
	}}}
	e.fakeVyOS.Config["service"] = map[string]any{"https": map[string]any{"api": map[string]any{"key": "hunter2"}}}
	read := func(resp *http.Response) (int, string) {
		defer func() { _ = resp.Body.Close() }()
		body, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(body)
	}
	tree := func(path string) (int, string) {
		return read(e.doJSON(t, http.MethodGet, "/api/config/tree?path="+url.QueryEscape(path), nil))
	}

	for _, path := range []string{
		"container,name,db,environment,DB_PASSWORD,--show-ignore-edit",
		"--show-active-only,container",
		"container,-x",
		"container,name db environment DB_PASSWORD --show-ignore-edit",
	} {
		if status, body := tree(path); status != http.StatusBadRequest || strings.Contains(body, "hunter2") {
			t.Errorf("tree of %s = %d %s, want 400", path, status, body)
		}
	}
	if status, body := tree("container"); status != http.StatusOK || strings.Contains(body, "hunter2") || !strings.Contains(body, "DB_PASSWORD") {
		t.Errorf("tree of container = %d %s", status, body)
	}

	if status, body := read(e.doJSON(t, http.MethodPost, "/api/config/reveal", map[string]any{
		"path": []string{"service", "https", "--show-active-only", "api", "key"}, "password": "s3cret-password",
	})); status != http.StatusBadRequest || strings.Contains(body, "hunter2") {
		t.Errorf("reveal = %d %s, want 400", status, body)
	}
	// Looks up the value on the router.
	if status, body := read(e.doJSON(t, http.MethodPost, "/api/config/commit", map[string]any{"ops": []map[string]any{
		{"op": "delete", "path": []string{"service", "https", "--show-active-only", "api", "key"}, "value": "••••••••"},
	}})); status != http.StatusBadRequest {
		t.Errorf("commit = %d %s, want 400", status, body)
	}

	// Real names can start with "-", and changing them has to work.
	if status, body := read(e.doJSON(t, http.MethodPost, "/api/config/commit", map[string]any{"ops": []map[string]any{
		{"op": "set", "path": []string{"container", "name", "-db", "image"}, "value": "db:1"},
	}})); status != http.StatusOK {
		t.Errorf("commit of a name with - = %d %s", status, body)
	}
}
