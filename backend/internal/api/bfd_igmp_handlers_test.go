package api_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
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
	for _, path := range []string{bfd, igmp, access} {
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
	e.fakeVyOS.ShowOutputs["ip route 0.0.0.0/0"] = "Routing entry for 0.0.0.0/0\n  * 192.0.2.1, via eth0, weight 1\n"
	e.fakeVyOS.ShowOutputs["ip route 127.0.0.1"] = "Routing entry for 127.0.0.0/8\n  * 192.0.2.9, via eth1, weight 1\n"
	for path, want := range map[string]string{
		bfd:    `{"sessions":[{"peer":"192.0.2.2","state":"up","configured":false}]}`,
		igmp:   `{"running":false,"interfaces":[],"groups":[]}`,
		access: `{"client":"127.0.0.1","clientRoute":"127.0.0.0/8","clientGateways":["192.0.2.9"],"gateways":["192.0.2.1"],"incomplete":false}`,
	} {
		if status, body := get(path); status != http.StatusOK || body != want {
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
	want := `{"client":"127.0.0.1","clientRoute":"","clientGateways":[],"gateways":[],"incomplete":true}`
	if status, body := get(access); status != http.StatusOK || body != want {
		t.Errorf("%s without the routes = %d %s, want exactly %s", access, status, body, want)
	}
}
