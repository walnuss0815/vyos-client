package api_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"golang.org/x/crypto/bcrypt"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// A tab that still shows alice has the cookies of bob once he has signed in in
// another tab.
func TestPageUser(t *testing.T) {
	const bob = "bob 100% ö"
	hash, err := bcrypt.GenerateFromPassword([]byte("s3cret-password"), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	e := newTestEnvWithVerifier(t, func(_ *vyos.Client, limiter *auth.LoginLimiter) auth.CredentialVerifier {
		return auth.NewStaticVerifier(bob, string(hash), limiter)
	})
	e.fakeVyOS.Config["system"] = map[string]any{"name-server": "192.0.2.1"}
	resp := e.doJSON(t, http.MethodPost, "/api/auth/login", map[string]string{"username": bob, "password": "s3cret-password"})
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("login: status=%d", resp.StatusCode)
	}

	hostName := func() any { return e.fakeVyOS.Config["system"].(map[string]any)["host-name"] }
	request := func(t *testing.T, pageUser, method, path string, body any) (int, bool) {
		t.Helper()
		req := e.newJSONRequest(t, method, path, body)
		if pageUser != "" {
			req.Header.Set(auth.PageUserHeaderName, pageUser)
		}
		resp, err := e.client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = resp.Body.Close() }()
		var answer struct{ OtherUser bool }
		if err := json.NewDecoder(resp.Body).Decode(&answer); err != nil {
			t.Fatal(err)
		}
		return resp.StatusCode, answer.OtherUser
	}

	for _, tt := range []struct {
		name, pageUser string
		refused        bool
	}{
		{"another user", "alice", true},
		{"a broken name", "bob%2", true},
		{"the same user", "bob%20100%25%20%C3%B6", false},
		{"no user, as from a script", "", false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			wantStatus, wantName := http.StatusOK, any("r1")
			if tt.refused {
				wantStatus, wantName = http.StatusConflict, nil
			}
			delete(e.fakeVyOS.Config["system"].(map[string]any), "host-name")
			commit := map[string]any{"ops": []map[string]any{{"op": "set", "path": []string{"system", "host-name"}, "value": "r1"}}}
			if status, otherUser := request(t, tt.pageUser, http.MethodPost, "/api/config/commit", commit); status != wantStatus || otherUser != tt.refused {
				t.Errorf("commit: status=%d otherUser=%v, want %d and %v", status, otherUser, wantStatus, tt.refused)
			}
			if got := hostName(); got != wantName {
				t.Errorf("host name = %v, want %v", got, wantName)
			}
			if status, otherUser := request(t, tt.pageUser, http.MethodGet, "/api/config/tree", nil); status != wantStatus || otherUser != tt.refused {
				t.Errorf("read: status=%d otherUser=%v, want %d and %v", status, otherUser, wantStatus, tt.refused)
			}
		})
	}
}
