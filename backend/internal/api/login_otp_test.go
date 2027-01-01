package api_test

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"
)

type loginAnswer struct {
	status      int
	Error       string `json:"error"`
	OTPRequired bool   `json:"otpRequired"`
}

func (e *testEnv) loginWith(t *testing.T, body map[string]string) loginAnswer {
	t.Helper()
	resp := e.doJSON(t, http.MethodPost, "/api/auth/login", body)
	defer func() { _ = resp.Body.Close() }()
	answer := loginAnswer{status: resp.StatusCode}
	if err := json.NewDecoder(resp.Body).Decode(&answer); err != nil {
		t.Fatal(err)
	}
	return answer
}

// newOTPTestEnv has a user alice with the given key for one-time codes.
func newOTPTestEnv(t *testing.T, key string) *testEnv {
	e := newVyOSUserTestEnv(t, "alice", vyosUserRealSHA512CryptHash)
	login := e.fakeVyOS.Config["system"].(map[string]any)["login"].(map[string]any)
	alice := login["user"].(map[string]any)["alice"].(map[string]any)
	alice["authentication"].(map[string]any)["otp"] = map[string]any{"key": key}
	return e
}

func TestLogin_OneTimeCode(t *testing.T) {
	e := newOTPTestEnv(t, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")
	// The lock stays for the whole test, however slow the machine is.
	e.apiServer.Limiter.BaseDelay = time.Hour
	e.apiServer.Limiter.MaxDelay = time.Hour

	missing := e.loginWith(t, map[string]string{"username": "alice", "password": "s3cret-password"})
	if missing.status != http.StatusUnauthorized || !missing.OTPRequired {
		t.Errorf("without a code: %+v", missing)
	}
	if e.csrfToken() != "" {
		t.Error("a session was started without a code")
	}
	noPassword := e.loginWith(t, map[string]string{"username": "alice", "password": "wrong"})
	if noPassword.status != http.StatusUnauthorized || noPassword.OTPRequired {
		t.Errorf("a wrong password must not tell that there is a code: %+v", noPassword)
	}

	wrong := map[string]string{"username": "alice", "password": "s3cret-password", "otpCode": "wrong!"}
	for range 4 {
		answer := e.loginWith(t, wrong)
		if answer.status != http.StatusUnauthorized || !answer.OTPRequired || !strings.Contains(answer.Error, "clock") || answer.Error == missing.Error {
			t.Fatalf("wrong code: %+v", answer)
		}
	}
	if answer := e.loginWith(t, wrong); answer.status != http.StatusTooManyRequests {
		t.Errorf("after a wrong password and 4 wrong codes: %+v", answer)
	}
}

func TestLogin_OneTimeCodeWithBrokenKey(t *testing.T) {
	const key = "GEZDGNBVGY3TQOJQGEZDGNBV01"
	e := newOTPTestEnv(t, key)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, nil))
	answer := e.loginWith(t, map[string]string{"username": "alice", "password": "s3cret-password", "otpCode": "123456"})
	if answer.status != http.StatusServiceUnavailable {
		t.Errorf("%+v", answer)
	}
	if !strings.Contains(log.String(), "alice isn't valid base32") || strings.Contains(log.String(), key) {
		t.Errorf("log: %s", log.String())
	}
}
