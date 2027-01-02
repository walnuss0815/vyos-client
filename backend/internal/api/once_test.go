package api_test

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"testing/iotest"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// send posts body with the ID that the frontend gives each click.
func (e *testEnv) send(ctx context.Context, t *testing.T, path, id, body string) (*http.Response, string, error) {
	t.Helper()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, e.server.URL+path, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set(auth.CSRFHeaderName, e.csrfToken())
	if id != "" {
		req.Header.Set("Idempotency-Key", id)
	}
	resp, err := e.client.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer func() { _ = resp.Body.Close() }()
	text, err := io.ReadAll(resp.Body)
	return resp, string(text), err
}

const hostNameCommit = `{"ops":[{"op":"set","path":["system","host-name"],"value":"once"}],"confirmSeconds":60}`

func TestOnce_RepeatGetsTheFirstAnswer(t *testing.T) {
	for path, test := range map[string]struct{ body, endpoint string }{
		"/api/config/commit":              {strings.Replace(hostNameCommit, "60", "0", 1), "/configure"},
		"/api/config/commit/confirm":      {"", "/config-file"},
		"/api/config/save":                {"", "/config-file"},
		"/api/config/rollback":            {"{}", "/config-file"},
		"/api/config/import":              {`{"content":"system { host-name x }","mode":"merge"}`, "/config-file"},
		"/api/config/revisions/1/restore": {"", "/config-file"},
		"/api/system/reboot":              {"", "/reboot"},
		"/api/system/poweroff":            {"", "/poweroff"},
		"/api/system/images":              {`{"url":"https://example.com/vyos.iso"}`, "/image"},
	} {
		t.Run(path, func(t *testing.T) {
			e, times, _ := newRevisionEnv(t)
			if path == "/api/config/import" {
				e.fakeVyOS.SavedConfig = map[string]any{}
			}
			e.login(t)
			if strings.HasSuffix(path, "/restore") {
				test.body = fmt.Sprintf(`{"time":%q,"newest":%q}`, times[1], times[0])
			}
			if path == "/api/system/images" {
				e.fakeVyOS.KeepImages(func(string) testutil.Install { return testutil.Install{Name: newImage, Output: testutil.SignedOutput} }, testutil.Image{Name: oldImage})
			}
			var calls atomic.Int32
			e.interceptVyOS(t, "2026.11", 0, func(request string) {
				if strings.HasPrefix(request, test.endpoint+" ") {
					calls.Add(1)
				}
			})
			first, firstBody, err := e.send(context.Background(), t, path, "a", test.body)
			if err != nil {
				t.Fatal(err)
			}
			ran := calls.Load()
			if ran == 0 {
				t.Fatalf("VyOS got no request: %d %s", first.StatusCode, firstBody)
			}
			repeat, repeatBody, err := e.send(context.Background(), t, path, "a", test.body)
			if err != nil {
				t.Fatal(err)
			}
			if calls.Load() != ran || repeat.StatusCode != first.StatusCode || repeatBody != firstBody {
				t.Errorf("%d calls, then %d; answers %d %q, then %d %q",
					ran, calls.Load(), first.StatusCode, firstBody, repeat.StatusCode, repeatBody)
			}
			if first.Header.Get("Age") != "" || repeat.Header.Get("Age") == "" {
				t.Errorf("Age = %q, then %q, want it only for the repeat", first.Header.Get("Age"), repeat.Header.Get("Age"))
			}
			if strings.HasSuffix(path, "/restore") {
				return // The revision has another number now.
			}
			// Another click, and a script without an ID.
			for _, id := range []string{"b", ""} {
				before := calls.Load()
				if _, _, err := e.send(context.Background(), t, path, id, test.body); err != nil {
					t.Fatal(err)
				}
				if calls.Load() == before {
					t.Errorf("with the ID %q, nothing ran", id)
				}
			}
		})
	}
}

// The browser sends the request again by itself when the connection dies.
func TestOnce_RepeatAfterALostConnection(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	var calls atomic.Int32
	running, answer := make(chan struct{}, 2), make(chan struct{})
	e.interceptVyOS(t, "2026.11", 0, func(request string) {
		if strings.HasPrefix(request, "/configure") {
			calls.Add(1)
			running <- struct{}{}
			<-answer
		}
	})
	ctx, disconnect := context.WithCancel(context.Background())
	lost := make(chan error, 1)
	go func() {
		_, _, err := e.send(ctx, t, "/api/config/commit", "a", hostNameCommit)
		lost <- err
	}()
	<-running
	disconnect()
	if err := <-lost; err == nil {
		t.Fatal("the first request got an answer")
	}
	// Both while the commit runs and afterwards.
	repeated := make(chan string, 1)
	go func() {
		resp, body, err := e.send(context.Background(), t, "/api/config/commit", "a", hostNameCommit)
		if err != nil {
			repeated <- err.Error()
			return
		}
		repeated <- resp.Status + body
	}()
	time.Sleep(100 * time.Millisecond)
	close(answer)
	if got := <-repeated; !strings.Contains(got, "200") || !strings.Contains(got, `"pendingConfirm":true`) {
		t.Errorf("the repeat got %s", got)
	}
	if calls.Load() != 1 {
		t.Errorf("%d commits, want 1", calls.Load())
	}
}

// Nothing has run then, so the repeat has to.
func TestOnce_ForgetsARequestThatDidNotArrive(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	server, err := url.Parse(e.server.URL)
	if err != nil {
		t.Fatal(err)
	}
	handler := e.apiServer.Routes()
	for i, body := range []io.Reader{
		// All of the JSON is there, but not the end of the request.
		io.MultiReader(strings.NewReader(hostNameCommit), iotest.ErrReader(io.ErrUnexpectedEOF)),
		bytes.NewReader([]byte(hostNameCommit)),
	} {
		req := httptest.NewRequest(http.MethodPost, "/api/config/commit", body)
		for _, cookie := range e.jar.Cookies(server) {
			req.AddCookie(cookie)
		}
		req.Header.Set(auth.CSRFHeaderName, e.csrfToken())
		req.Header.Set("Idempotency-Key", "a")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if want := []int{http.StatusBadRequest, http.StatusOK}[i]; rec.Code != want {
			t.Errorf("request %d: %d %s, want %d", i, rec.Code, rec.Body, want)
		}
	}
}

// The log must not look as if somebody had committed twice.
func TestOnce_RepeatIsLoggedWithUserAndAddress(t *testing.T) {
	e, _, _ := newRevisionEnv(t)
	logs := &syncBuffer{}
	e.apiServer.Logger = slog.New(slog.NewTextHandler(logs, nil))
	e.login(t)
	for range 2 {
		if _, _, err := e.send(context.Background(), t, "/api/config/save", "a", ""); err != nil {
			t.Fatal(err)
		}
	}
	var line string
	for _, l := range strings.Split(logs.String(), "\n") {
		if strings.Contains(l, "came again") {
			line = l
		}
	}
	if !strings.Contains(line, "user=admin") || !strings.Contains(line, "address=127.0.0.1") {
		t.Errorf("log line = %q, want the user and the address", line)
	}
}
