package api_test

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/api"
)

func TestDiagnostics_RequireAuth(t *testing.T) {
	e := newTestEnv(t)
	for _, request := range []string{
		"POST /api/diagnostics/ping", "POST /api/diagnostics/traceroute", "POST /api/diagnostics/connections", "GET /api/diagnostics/processes",
	} {
		method, path, _ := strings.Cut(request, " ")
		resp := e.doJSON(t, method, path, map[string]any{})
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s: status = %d, want 401", request, resp.StatusCode)
		}
	}
}

// Targets and connections show who talks to whom.
func TestDiagnostics_PassOnOnlyWhatIsShownAndLogNoTargets(t *testing.T) {
	e := newTestEnv(t)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	e.login(t)
	check := func(method, path string, body any, status int, want string) {
		t.Helper()
		resp := e.doJSON(t, method, path, body)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if got := strings.TrimSpace(string(b)); resp.StatusCode != status || got != want {
			t.Errorf("%s %v = %d %s, want %d and exactly %s", path, body, resp.StatusCode, got, status, want)
		}
	}
	const pingPath, tracePath, connectionsPath = "/api/diagnostics/ping", "/api/diagnostics/traceroute", "/api/diagnostics/connections"
	ping := map[string]any{"target": "annas-laptop", "count": 3}
	target := map[string]any{"target": "annas-laptop"}
	address := map[string]any{"address": "192.0.2.77"}
	const failure = "Traceback (most recent call last):\nOSError: annas-laptop 192.0.2.77"

	check("POST", pingPath, ping, 200, `{"available":false,"output":""}`)
	e.fakeVyOS.Ping = func(host string, count int) (string, string) { return fmt.Sprint("PING ", host, " ", count), "" }
	check("POST", pingPath, ping, 200, `{"available":true,"output":"PING annas-laptop 3"}`)
	e.fakeVyOS.Ping = func(host string, _ int) (string, string) { return "ping: Unknown host: " + host, "" }
	const unknownHost = `{"error":"The router can't find this name. Check the name, and the name servers of the router."}`
	check("POST", pingPath, ping, 422, unknownHost)
	e.fakeVyOS.Ping = func(string, int) (string, string) { return "", failure }
	check("POST", pingPath, ping, 422, `{"error":"VyOS could not ping this target."}`)
	e.fakeVyOS.Ping = func(string, int) (string, string) { return failure, "" }
	check("POST", pingPath, ping, 502, `{"error":"failed pinging"}`)

	e.fakeVyOS.Traceroute = func(host string) (string, string) {
		return "{'report': {'mtr': {'src': 'secret-router'}, 'hubs': [{'count': 1, 'host': '" + host + "', 'Loss%': 0.0, 'Snt': 1, 'Last': 1.5, 'Avg': 1.5, 'Best': 1.5, 'Wrst': 1.5, 'StDev': 0.0}]}}", ""
	}
	check("POST", tracePath, target, 200, `{"hops":[{"number":1,"host":"annas-laptop","milliseconds":1.5}]}`)
	e.fakeVyOS.Traceroute = func(host string) (string, string) { return "", "Unknown host: " + host }
	check("POST", tracePath, target, 422, unknownHost)
	e.fakeVyOS.Traceroute = func(string) (string, string) { return failure, "" }
	check("POST", tracePath, target, 502, `{"error":"failed tracing the route"}`)
	e.fakeVyOS.Traceroute = func(string) (string, string) { return "", failure }
	check("POST", tracePath, target, 422, `{"error":"VyOS could not trace the way to this target. Check whether the router has a route to it."}`)

	show := e.fakeVyOS.ShowOutputs
	show["conntrack table ipv4"] = "Id   Original src   Original dst  Reply src     Reply dst     Protocol  State  Timeout\n" +
		"---  -------------  ------------  ------------  ------------  --------  -----  -------\n" +
		"99   192.0.2.77:50  192.0.2.5:53  192.0.2.5:53  192.0.2.1:50  udp              27\n"
	check("POST", connectionsPath, address, 200, `{"tracked":1,"total":1,"connections":[{"protocol":"udp","state":"","source":"192.0.2.77:50","destination":"192.0.2.5:53","translatedSource":"192.0.2.1:50"}]}`)
	show["conntrack table ipv4"] = "Entries not found\n"
	check("POST", connectionsPath, address, 200, `{"tracked":0,"total":0,"connections":[]}`)
	show["conntrack table ipv4"] = failure
	check("POST", connectionsPath, address, 502, `{"error":"failed fetching the connections"}`)
	e.fakeVyOS.ShowErrors["conntrack table ipv4"] = failure
	check("POST", connectionsPath, address, 422, `{"error":"VyOS could not list the connections"}`)

	show["system processes extensive"] = "    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND\n" +
		"      1 root      20   0  168188  12808   9368 S   0.0   0.3   0:04.42 app --user annas-laptop\n"
	check("GET", "/api/diagnostics/processes", nil, 200, `{"processes":[{"id":1,"name":"app","user":"root","memoryBytes":13115392,"memoryPercent":0.3}]}`)

	for _, private := range []string{"annas-laptop", "192.0.2.77"} {
		if strings.Contains(log.String(), private) {
			t.Errorf("the log contains %q: %s", private, log.String())
		}
	}
}

func TestDiagnostics_RefuseBadInput(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.Requests = nil
	for _, tc := range []struct {
		path string
		body map[string]any
	}{
		{"ping", map[string]any{"target": "-f", "count": 3}},
		{"ping", map[string]any{"target": "a b", "count": 3}},
		{"ping", map[string]any{"target": "192.0.2.1", "count": 0}},
		{"ping", map[string]any{"target": "192.0.2.1", "count": 11}},
		{"traceroute", map[string]any{"target": "--help"}},
		{"traceroute", map[string]any{"target": ""}},
		{"connections", map[string]any{"address": "example.com"}},
		{"connections", map[string]any{"address": "fe80::1%eth0"}},
	} {
		resp := e.doJSON(t, http.MethodPost, "/api/diagnostics/"+tc.path, tc.body)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusBadRequest {
			t.Errorf("%s %v: status = %d, want 400", tc.path, tc.body, resp.StatusCode)
		}
	}
	if len(e.fakeVyOS.Requests) != 0 {
		t.Errorf("VyOS was asked: %v", e.fakeVyOS.Requests)
	}
}

func TestDiagnostics_Timeout(t *testing.T) {
	s := &api.Server{Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	for action, want := range map[string]string{
		"pinging":           `{"error":"VyOS did not answer in time."}`,
		"tracing the route": `{"error":"VyOS did not answer in time. This can happen if the name servers of the router don't answer."}`,
	} {
		rec := httptest.NewRecorder()
		s.HandleDiagnosticsError(rec, action, fmt.Errorf("vyos: calling /ping: %w", context.DeadlineExceeded))
		if got := strings.TrimSpace(rec.Body.String()); rec.Code != http.StatusGatewayTimeout || got != want {
			t.Errorf("%s = %d %s", action, rec.Code, got)
		}
	}
}
