package api_test

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

var ruleHitsRoutes = []string{"/api/firewall/hits", "/api/nat/source/hits", "/api/nat/destination/hits", "/api/nat66/source/hits", "/api/nat66/destination/hits"}

func TestRuleHits_RequireAuth(t *testing.T) {
	e := newTestEnv(t)
	for _, route := range ruleHitsRoutes {
		resp := e.doJSON(t, http.MethodGet, route, nil)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s: status = %d, want 401", route, resp.StatusCode)
		}
	}
}

func TestRuleHits(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.ShowOutputs["firewall"] = `Rulesets Information

---------------------------------
ipv4 Firewall "name GUESTS"

Rule     Action    Protocol      Packets    Bytes  Conditions
-------  --------  ----------  ---------  -------  ---------------------
10       drop      tcp                 2      120  ip saddr 192.0.2.0/24
`
	const nat = "Rule    Packets    Bytes    Interface\n------  ---------  -------  -----------\n"
	e.fakeVyOS.ShowOutputs["nat source statistics"] = nat + "100     1          84       eth0\n"
	e.fakeVyOS.ShowOutputs["nat destination statistics"] = "NAT is not configured\n"
	e.fakeVyOS.ShowOutputs["nat66 source statistics"] = nat + "10      2          184      eth0\n"
	e.fakeVyOS.ShowOutputs["nat66 destination statistics"] = "NAT66 is not configured\n"

	for i, want := range []string{
		`{"rulesets":{"ipv4 name GUESTS":{"10":{"packets":2,"bytes":120}}}}`,
		`{"rules":{"100":{"packets":1,"bytes":84}}}`,
		`{"rules":{}}`,
		`{"rules":{"10":{"packets":2,"bytes":184}}}`,
		`{"rules":{}}`,
	} {
		resp := e.doJSON(t, http.MethodGet, ruleHitsRoutes[i], nil)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if got := strings.TrimSpace(string(b)); resp.StatusCode != http.StatusOK || got != want {
			t.Errorf("%s: status %d, body = %s, want exactly %s", ruleHitsRoutes[i], resp.StatusCode, got, want)
		}
	}
}
