package api_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"regexp"
	"strings"
	"testing"
)

func TestBFDAndIGMPProxyAndAccessAddresses(t *testing.T) {
	e := newTestEnv(t)
	get := func(path string) (int, string) {
		resp := e.doJSON(t, http.MethodGet, path, nil)
		defer func() { _ = resp.Body.Close() }()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, strings.TrimSpace(string(b))
	}
	const bfd, igmp, access = "/api/protocols/bfd/sessions", "/api/protocols/igmp-proxy/status", "/api/access-addresses"
	for _, path := range []string{bfd, igmp, access, "/api/protocols/pim/status", "/api/protocols/pim6/status"} {
		if status, _ := get(path); status != http.StatusUnauthorized {
			t.Errorf("%s without a session: status = %d, want 401", path, status)
		}
	}
	e.login(t)

	e.fakeVyOS.ShowOutputs["ip multicast interface"] = "IGMP proxy is not configured.\n"
	if status, body := get(igmp); status != http.StatusNotFound {
		t.Errorf("%s if it isn't configured = %d %s", igmp, status, body)
	}
	e.fakeVyOS.ShowOutputs["ip multicast interface"] = "IGMP proxy is not running.\n"
	e.fakeVyOS.ShowOutputs["bfd peers"] = "BFD Peers:\n\tpeer 192.0.2.2 vrf default\n\t\tID: 1\n\t\tStatus: up\n\t\tPeer Type: dynamic\n"
	e.fakeVyOS.ShowOutputs["ip pim neighbor"] = "pimd is not running\n"
	e.fakeVyOS.ShowOutputs["ipv6 pim neighbor"] = "Interface  Neighbor  Uptime  Holdtime  DR Pri\n eth1  fe80::1  00:04:37  00:01:37  1\n"
	e.fakeVyOS.ShowOutputs["ipv6 pim rp-info"] = "RP address  group/prefix-list  OIF  I am RP  Source  Group-Type\n 2001:db8::1  ff00::/8  eth1  yes  Static  ASM\n"
	e.fakeVyOS.ShowOutputs["ipv6 mld groups"] = "Interface  Group  Version  Uptime\n eth1  ff15::1  2  00:00:44.040\n"
	e.fakeVyOS.ShowOutputs["ip rip status"] = "  Routing Information Sources:\n    Gateway          BadPackets BadRoutes  Distance Last Update\n    192.0.2.2  1  0  120  00:00:04\n"
	e.fakeVyOS.ShowOutputs["ipv6 ripng status"] = "% RIPng instance not found\n"
	e.fakeVyOS.ShowOutputs["babel neighbor"] = "Neighbour fe80::1 dev eth1 reach ff80 rxcost 256 txcost 264 rtt 0.000 rttcost 0.\n"
	e.fakeVyOS.ShowOutputs["rpki cache-connection vrf red"] = "Connected to group 1\nrpki tcp cache 192.0.2.4 323 pref 1 (connected)\n"
	e.fakeVyOS.ShowOutputs["mpls ldp neighbor"] = "AF   ID              State       Remote Address    Uptime\nipv4 10.255.0.2      OPERATIONAL 10.255.0.2      00:00:44\n"
	e.fakeVyOS.ShowOutputs["mpls ldp discovery"] = "AF   ID              Type     Source           Holdtime\nipv4 10.255.0.2      Link     eth1                 15\n"
	e.fakeVyOS.ShowOutputs["mpls table"] = " Inbound Label  Type  Nexthop      Outbound Label\n 16             LDP   192.0.2.2    implicit-null\n"
	e.fakeVyOS.ShowOutputs["segment-routing srv6 locator"] = "Locator:\nMAIN    1 2001:db8:a::/48          Up\n"
	if status, body := get("/api/protocols/ripng/neighbors"); status != http.StatusNotFound {
		t.Errorf("RIPng if it isn't configured = %d %s", status, body)
	}
	if status, body := get("/api/protocols/rpki/connections?vrf=a%20b"); status != http.StatusBadRequest {
		t.Errorf("RPKI in an invalid VRF = %d %s", status, body)
	}
	e.fakeVyOS.ShowOutputs["ip route 0.0.0.0/0"] = "Routing entry for 0.0.0.0/0\n  * 192.0.2.1, via eth0, weight 1\n"
	e.fakeVyOS.ShowOutputs["ip route 127.0.0.1"] = "Routing entry for 127.0.0.0/8\n  * 192.0.2.9, via eth1, weight 1\n"
	// Its ports differ with each run, and have a test of their own.
	listening := regexp.MustCompile(`,"appPort".*}$`)
	for path, want := range map[string]string{
		bfd:                         `{"sessions":[{"peer":"192.0.2.2","state":"up","configured":false}]}`,
		igmp:                        `{"running":false,"interfaces":[],"groups":[]}`,
		"/api/protocols/pim/status": `{"running":false,"neighbors":[],"rendezvousPoints":[],"groups":[]}`,
		"/api/protocols/pim6/status": `{"running":true,"neighbors":[{"address":"fe80::1","interface":"eth1","uptime":"00:04:37"}],` +
			`"rendezvousPoints":[{"address":"2001:db8::1","groups":"ff00::/8","interface":"eth1","self":true,"learned":false}],` +
			`"groups":[{"interface":"eth1","address":"ff15::1"}]}`,
		"/api/protocols/rip/neighbors":            `{"neighbors":[{"address":"192.0.2.2","badPackets":1,"badRoutes":0,"lastHeard":"00:00:04"}]}`,
		"/api/protocols/babel/neighbors":          `{"neighbors":[{"address":"fe80::1","interface":"eth1","state":"connected","cost":264,"rtt":0}]}`,
		"/api/protocols/ldp/neighbors":            `{"neighbors":[{"routerId":"10.255.0.2","family":"ipv4","state":"connected","uptime":"00:00:44","sources":["eth1"]}]}`,
		"/api/protocols/ldp/labels":               `{"count":1}`,
		"/api/protocols/srv6/locators":            `{"locators":[{"name":"MAIN","prefix":"2001:db8:a::/48","up":true}]}`,
		"/api/protocols/rpki/connections?vrf=red": `{"connected":[{"host":"192.0.2.4","port":"323"}]}`,
		access: `{"client":"127.0.0.1","clientRoute":"127.0.0.0/8","clientGateways":["192.0.2.9"],"gateways":["192.0.2.1"],"incomplete":false,"proxied":false}`,
	} {
		status, body := get(path)
		if path == access {
			body = listening.ReplaceAllString(body, "}")
		}
		if status != http.StatusOK || body != want {
			t.Errorf("%s = %d %s, want exactly %s", path, status, body, want)
		}
	}

	server, err := url.Parse(e.server.URL)
	if err != nil {
		t.Fatal(err)
	}
	e.fakeVyOS.ShowOutputs["ip route 192.0.2.7"] = "Routing entry for 192.0.2.0/24\n  * directly connected, eth1, weight 1\n"
	e.fakeVyOS.ShowOutputs["ipv6 route fe80::1"] = "Routing entry for fe80::/64\n  * directly connected, eth1, weight 1\n"
	for remote, want := range map[string]string{
		"[::ffff:192.0.2.7]:1234": `{"client":"192.0.2.7","clientRoute":"192.0.2.0/24",`,
		"[fe80::1%eth0]:1234":     `{"client":"fe80::1","clientRoute":"fe80::/64",`,
	} {
		req := httptest.NewRequest(http.MethodGet, access, nil)
		req.RemoteAddr = remote
		for _, cookie := range e.jar.Cookies(server) {
			req.AddCookie(cookie)
		}
		rec := httptest.NewRecorder()
		e.apiServer.Routes().ServeHTTP(rec, req)
		if body := rec.Body.String(); !strings.HasPrefix(body, want) {
			t.Errorf("%s from %s = %s, want %s...", access, remote, body, want)
		}
	}

	e.fakeVyOS.ShowErrors["ip route 0.0.0.0/0"] = "failed"
	e.fakeVyOS.ShowErrors["ip route 127.0.0.1"] = "failed"
	want := `{"client":"127.0.0.1","clientRoute":"","clientGateways":[],"gateways":[],"incomplete":true,"proxied":false}`
	if status, body := get(access); status != http.StatusOK || listening.ReplaceAllString(body, "}") != want {
		t.Errorf("%s without the routes = %d %s, want exactly %s", access, status, body, want)
	}
}
