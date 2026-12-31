package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/api"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// interceptVyOS calls before for each request to VyOS, with its path and data,
// before VyOS gets it.
func (e *testEnv) interceptVyOS(t *testing.T, version string, timeout time.Duration, before func(request string)) *vyos.Client {
	t.Helper()
	target, err := url.Parse(e.fakeVyOS.URL())
	if err != nil {
		t.Fatal(err)
	}
	proxy := httputil.NewSingleHostReverseProxy(target)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/info" {
			_, _ = io.WriteString(w, `{"success":true,"data":{"version":"`+version+`"}}`)
			return
		}
		body, _ := io.ReadAll(r.Body)
		r.Body = io.NopCloser(bytes.NewReader(body))
		before(r.URL.Path + " " + string(body))
		proxy.ServeHTTP(w, r)
	}))
	t.Cleanup(srv.Close)
	client, err := vyos.New(vyos.Config{BaseURL: srv.URL, APIKey: "test-api-key", Timeout: timeout})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := client.Info(context.Background()); err != nil {
		t.Fatal(err)
	}
	e.apiServer.VyOS = client
	return client
}

var otherChange = []vyos.ConfigOp{{Op: vyos.OpSet, Path: []string{"system", "domain-name"}, Value: "other"}}

func (e *testEnv) domainName() any {
	return e.fakeVyOS.Config["system"].(map[string]any)["domain-name"]
}

// A commit from the command line shifts the numbers right before the load.
func TestRestoreRevision_CommitBeforeTheLoad(t *testing.T) {
	for _, version := range []string{"2026.03", "2026.11"} {
		t.Run(version, func(t *testing.T) {
			e, times, call := newRevisionEnv(t)
			e.login(t)
			cli, err := vyos.New(vyos.Config{BaseURL: e.fakeVyOS.URL(), APIKey: "test-api-key"})
			if err != nil {
				t.Fatal(err)
			}
			var commitErr error
			e.interceptVyOS(t, version, 0, func(request string) {
				if strings.HasPrefix(request, "/config-file") {
					_, commitErr = cli.Configure(context.Background(), otherChange, 0)
				}
			})
			status, body := call(http.MethodPost, "/api/config/revisions/1/restore", map[string]any{"time": times[1], "newest": times[0]})
			if commitErr != nil {
				t.Fatal(commitErr)
			}
			if status != http.StatusOK || e.hostname() != "b" {
				t.Errorf("restore = %d %s, host name = %v, want that of the chosen revision", status, body, e.hostname())
			}
		})
	}
}

// The commit of another user has to wait for the whole restore.
func TestRestoreRevision_ChecksInItsOwnTurn(t *testing.T) {
	for _, version := range []string{"2026.03", "2026.11"} {
		t.Run(version, func(t *testing.T) {
			e, times, call := newRevisionEnv(t)
			e.login(t)
			other := make(chan error, 1)
			var once sync.Once
			var client *vyos.Client
			client = e.interceptVyOS(t, version, 0, func(request string) {
				if strings.HasPrefix(request, "/show") {
					once.Do(func() {
						go func() { _, err := client.Configure(context.Background(), otherChange, 0); other <- err }()
						time.Sleep(50 * time.Millisecond)
					})
				}
			})
			status, body := call(http.MethodPost, "/api/config/revisions/1/restore", map[string]any{"time": times[1], "newest": times[0]})
			if err := <-other; err != nil {
				t.Fatal(err)
			}
			if status != http.StatusOK || e.hostname() != "b" || e.domainName() != "other" {
				t.Errorf("restore = %d %s, host name = %v, domain name = %v, want the revision and the other change on top",
					status, body, e.hostname(), e.domainName())
			}
		})
	}
}

// Pages repeat a 503, but would show an answer with gaps.
func TestPartialAnswers_FailWhileACommitIsRunning(t *testing.T) {
	for path, first := range map[string]string{
		"/api/interfaces/link":      `"kernel"`,
		"/api/system/disks":         `"scsi"`,
		"/api/dhcp/leases":          `"leases"`,
		"/api/access-addresses":     "",
		"/api/interfaces/eth0/card": `"physical"]`,
	} {
		t.Run(path, func(t *testing.T) {
			e := newTestEnv(t)
			e.fakeVyOS.ShowOutputs["interfaces kernel json"] = `[{"ifname":"eth0"}]`
			e.fakeVyOS.ShowOutputs["hardware storage scsi"] = "[0:0:0:0] disk ATA /dev/sda\n"
			e.login(t)
			release := make(chan struct{})
			other := make(chan error, 1)
			var once sync.Once
			var client *vyos.Client
			start := func() {
				once.Do(func() {
					go func() { _, err := client.Configure(context.Background(), otherChange, 0); other <- err }()
					time.Sleep(50 * time.Millisecond)
				})
			}
			client = e.interceptVyOS(t, "2026.03", 500*time.Millisecond, func(request string) {
				if strings.HasPrefix(request, "/configure") {
					<-release
				} else if first != "" && strings.Contains(request, first) {
					start()
				}
			})
			if first == "" {
				start()
			}
			resp := e.doJSON(t, http.MethodGet, path, nil)
			body, _ := io.ReadAll(resp.Body)
			_ = resp.Body.Close()
			close(release)
			start()
			if err := <-other; err != nil {
				t.Fatal(err)
			}
			if resp.StatusCode != http.StatusServiceUnavailable {
				t.Errorf("status = %d %s, want 503", resp.StatusCode, body)
			}
		})
	}
}

// The reads before a change count too, or the answer comes after the server has
// closed the connection.
func TestChange_HasOneTimeoutWithItsReads(t *testing.T) {
	t.Cleanup(api.SetChangeTimeout(400 * time.Millisecond))
	for name, request := range map[string]struct {
		path string
		body func(times []string) map[string]any
	}{
		"commit": {"/api/config/commit", func([]string) map[string]any {
			return map[string]any{"confirmSeconds": 60, "ops": []map[string]any{
				{"op": "delete", "path": []string{"system", "login", "user", "bob", "authentication", "encrypted-password"}, "value": "••••••••"},
			}}
		}},
		"restore": {"/api/config/revisions/1/restore", func(times []string) map[string]any {
			return map[string]any{"confirmSeconds": 60, "time": times[1], "newest": times[0]}
		}},
	} {
		for _, version := range []string{"2026.03", "2026.11"} {
			t.Run(name+" on "+version, func(t *testing.T) {
				e, times, call := newRevisionEnv(t)
				e.login(t)
				var reads sync.Once
				e.interceptVyOS(t, version, 0, func(request string) {
					if strings.HasPrefix(request, "/config") {
						time.Sleep(600 * time.Millisecond)
					} else {
						reads.Do(func() { time.Sleep(250 * time.Millisecond) })
					}
				})
				started := time.Now()
				status, body := call(http.MethodPost, request.path, request.body(times))
				var answer struct{ Undo *struct{ Seconds int } }
				if err := json.Unmarshal([]byte(body), &answer); err != nil {
					t.Fatal(err)
				}
				if status != http.StatusGatewayTimeout || answer.Undo == nil {
					t.Errorf("answer = %d %s, want 504 with undo", status, body)
				}
				if took := time.Since(started); took > 550*time.Millisecond {
					t.Errorf("took %s, want one timeout of 400ms for all", took)
				}
			})
		}
	}
}
