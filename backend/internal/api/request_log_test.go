package api_test

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
)

func TestRequestLog(t *testing.T) {
	e := newTestEnv(t)
	var logs bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&logs, nil))
	// Without a connection, because the log is written after the answer.
	handler := e.apiServer.Routes()
	cookies := map[string]*http.Cookie{}
	request := func(method, path string, body any) {
		t.Helper()
		logs.Reset()
		r := e.newJSONRequest(t, method, path, body)
		if r.Body == nil {
			r.Body = http.NoBody
		}
		r.RemoteAddr = "192.0.2.10:1234"
		for _, cookie := range cookies {
			r.AddCookie(cookie)
			if cookie.Name == auth.CSRFCookieName {
				r.Header.Set(auth.CSRFHeaderName, cookie.Value)
			}
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		for _, cookie := range w.Result().Cookies() {
			cookies[cookie.Name] = cookie
		}
	}
	login := func(username, password string) {
		t.Helper()
		request(http.MethodPost, "/api/auth/login", map[string]string{"username": username, "password": password})
	}
	expect := func(name string, lines ...string) {
		t.Helper()
		for _, line := range lines {
			if !strings.Contains(logs.String(), line) {
				t.Errorf("%s: no %q in the log: %s", name, line, &logs)
			}
		}
		for _, secret := range []string{"s3cret-password", "password-in-the-wrong-field"} {
			if strings.Contains(logs.String(), secret) {
				t.Errorf("%s: %s is in the log: %s", name, secret, &logs)
			}
		}
	}

	login("password-in-the-wrong-field", "x")
	expect("wrong login", `level=WARN msg="login failed" address=192.0.2.10 reason="wrong user name or password"`, "path=/api/auth/login status=401")
	login("admin", "")
	expect("login without a password", `msg="login failed" address=192.0.2.10 reason="not checked"`)
	request(http.MethodPost, "/api/config/save", nil)
	expect("change without a session", "path=/api/config/save status=401", `address=192.0.2.10 user=""`)

	login("admin", "s3cret-password")
	expect("login", `level=INFO msg="signed in" address=192.0.2.10 user=admin`)
	request(http.MethodPost, "/api/config/save", nil)
	expect("change", "method=POST path=/api/config/save status=204", "address=192.0.2.10 user=admin")
	request(http.MethodGet, "/api/auth/session", nil)
	expect("read", "path=/api/auth/session status=200")
	if strings.Contains(logs.String(), "address=") {
		t.Errorf("the address of a read is in the log: %s", &logs)
	}

	e.apiServer.Limiter.BaseDelay = time.Hour
	for range 6 {
		login("admin", "x")
	}
	expect("too many logins", `msg="login failed" address=192.0.2.10 reason="not checked"`, "status=429")
}

func TestRequestLog_OneTimeCode(t *testing.T) {
	e := newOTPTestEnv(t, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")
	var logs bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&logs, nil))
	for code, line := range map[string]string{
		"":       `level=INFO msg="login waits for the one-time code" address=127.0.0.1 user=alice`,
		"wrong!": `level=WARN msg="login failed" address=127.0.0.1 user=alice reason="wrong one-time code"`,
	} {
		logs.Reset()
		_ = e.loginWith(t, map[string]string{"username": "alice", "password": "s3cret-password", "otpCode": code})
		if !strings.Contains(logs.String(), line) || strings.Contains(logs.String(), "wrong!") {
			t.Errorf("code %q: no %q in the log: %s", code, line, &logs)
		}
	}
}
