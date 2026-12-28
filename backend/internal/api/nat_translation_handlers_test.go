package api_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const (
	natTranslationsRoute = "/api/nat/translations"
	ipv4Connections      = "conntrack table ipv4"
)

func TestNATTranslations_RequireAuth(t *testing.T) {
	e := newTestEnv(t)
	resp := e.doJSON(t, http.MethodPost, natTranslationsRoute, map[string]any{})
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", resp.StatusCode)
	}
}

func TestNATTranslations(t *testing.T) {
	e := newTestEnv(t)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	e.login(t)
	check := func(body map[string]any, status int, want string) {
		t.Helper()
		resp := e.doJSON(t, http.MethodPost, natTranslationsRoute, body)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if got := strings.TrimSpace(string(b)); resp.StatusCode != status || got != want {
			t.Errorf("%v = %d %s, want %d and exactly %s", body, resp.StatusCode, got, status, want)
		}
	}

	e.fakeVyOS.ShowOutputs[ipv4Connections] = `Original src      Original dst      Original packets    Original bytes    Reply src         Reply dst          Reply packets    Reply bytes    Protocol    State        Timeout    Mark    Zone
----------------  ----------------  ------------------  ----------------  ----------------  -----------------  ---------------  -------------  ----------  -----------  ---------  ------  ------
192.0.2.10:51544  198.51.100.7:443  12                  1840              198.51.100.7:443  203.0.113.1:51544  0                0              tcp         ESTABLISHED  431999     0
192.0.2.10        198.51.100.7      0                   0                 192.0.2.20        192.0.2.10         0                0              icmp                     n/a        7       100
192.0.2.10:51700  192.0.2.1:22      5                   300               192.0.2.1:22      192.0.2.10:51700   5                300            tcp         ESTABLISHED  431999     0
`
	const (
		outgoing = `{"protocol":"tcp","state":"ESTABLISHED","source":"192.0.2.10:51544","destination":"198.51.100.7:443","translatedSource":"203.0.113.1:51544","sent":{"packets":12,"bytes":1840},"received":{"packets":0,"bytes":0},"expiresSeconds":431999}`
		incoming = `{"protocol":"icmp","state":"","source":"192.0.2.10","destination":"198.51.100.7","translatedDestination":"192.0.2.20"}`
		traffic  = `"listsTraffic":true,"countsTraffic":true}`
	)
	check(map[string]any{}, 200, `{"tracked":3,"total":2,"translations":[`+outgoing+`,`+incoming+`],`+traffic)
	check(map[string]any{"kind": "source"}, 200, `{"tracked":3,"total":1,"translations":[`+outgoing+`],`+traffic)
	check(map[string]any{"kind": "destination", "address": "192.0.2.20"}, 200, `{"tracked":3,"total":1,"translations":[`+incoming+`],`+traffic)
	check(map[string]any{"port": 443}, 200, `{"tracked":3,"total":1,"translations":[`+outgoing+`],`+traffic)
	check(map[string]any{"protocol": "icmp"}, 200, `{"tracked":3,"total":1,"translations":[`+incoming+`],`+traffic)
	check(map[string]any{"kind": "source", "address": "192.0.2.20"}, 200, `{"tracked":3,"total":0,"translations":[],`+traffic)

	e.fakeVyOS.ShowOutputs[ipv4Connections] = "Entries not found\n"
	check(map[string]any{}, 200, `{"tracked":0,"total":0,"translations":[],"listsTraffic":false,"countsTraffic":false}`)
	e.fakeVyOS.ShowErrors[ipv4Connections] = "ValueError: 192.0.2.10:51544"
	check(map[string]any{"address": "192.0.2.10"}, 422, `{"error":"VyOS could not list the connections"}`)
	if strings.Contains(log.String(), "192.0.2") {
		t.Errorf("the log contains an address: %s", log.String())
	}
}

func TestNATTranslations_ReturnAtMost200(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	var table strings.Builder
	const row = "%-18s  %-16s  %-16s  %-17s  %-8s  %-11s  %s\n"
	fmt.Fprintf(&table, row, "Original src", "Original dst", "Reply src", "Reply dst", "Protocol", "State", "Timeout")
	dashes := func(n int) string { return strings.Repeat("-", n) }
	fmt.Fprintf(&table, row, dashes(18), dashes(16), dashes(16), dashes(17), dashes(8), dashes(11), dashes(7))
	for i := range 450 {
		// Every third is of another device.
		source := "192.0.2.10"
		if i%3 == 0 {
			source = "192.0.2.11"
		}
		port := 10000 + i
		fmt.Fprintf(&table, row, fmt.Sprintf("%s:%d", source, port), "198.51.100.7:443", "198.51.100.7:443",
			fmt.Sprintf("203.0.113.1:%d", port), "tcp", "ESTABLISHED", "431999")
	}
	e.fakeVyOS.ShowOutputs[ipv4Connections] = table.String()

	for _, tc := range []struct {
		body         map[string]any
		total, shown int
	}{
		{map[string]any{}, 450, 200},
		{map[string]any{"kind": "source", "address": "192.0.2.10"}, 300, 200},
		{map[string]any{"address": "192.0.2.11"}, 150, 150},
		{map[string]any{"kind": "destination"}, 0, 0},
		// Beyond the first 200.
		{map[string]any{"port": 10449}, 1, 1},
		{map[string]any{"protocol": "udp"}, 0, 0},
	} {
		resp := e.doJSON(t, http.MethodPost, natTranslationsRoute, tc.body)
		var got vyos.NATTranslations
		err := json.NewDecoder(resp.Body).Decode(&got)
		_ = resp.Body.Close()
		if err != nil || got.Tracked != 450 || got.Total != tc.total || len(got.Translations) != tc.shown {
			t.Errorf("%v = %d of %d of %d, %v, want %d of %d of 450",
				tc.body, len(got.Translations), got.Total, got.Tracked, err, tc.shown, tc.total)
		}
	}
}

func TestNATTranslations_RefuseBadInput(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.Requests = nil
	for _, body := range []map[string]any{
		{"kind": "static"},
		{"address": "example.com"},
		{"address": "192.0.2.0/24"},
		{"address": "2001:db8::1"},
		{"port": 65536},
		{"port": -1},
	} {
		resp := e.doJSON(t, http.MethodPost, natTranslationsRoute, body)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusBadRequest {
			t.Errorf("%v: status = %d, want 400", body, resp.StatusCode)
		}
	}
	if len(e.fakeVyOS.Requests) != 0 {
		t.Errorf("VyOS was asked: %v", e.fakeVyOS.Requests)
	}
}
