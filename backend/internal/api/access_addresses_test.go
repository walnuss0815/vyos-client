package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
)

// accessAddresses asks as a client with this address, and these headers.
func (e *testEnv) accessAddresses(t *testing.T, remote string, headers map[string]string) map[string]any {
	t.Helper()
	server, err := url.Parse(e.server.URL)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodGet, "/api/access-addresses", nil)
	req.RemoteAddr = remote
	for name, value := range headers {
		req.Header.Set(name, value)
	}
	for _, cookie := range e.jar.Cookies(server) {
		req.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	e.apiServer.Routes().ServeHTTP(rec, req)
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("%d %s: %v", rec.Code, rec.Body.String(), err)
	}
	return body
}

func TestAccessAddressesNamesTheInterfaceOnlyIfItIsCertain(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.ShowOutputs["ip route 0.0.0.0/0"] = "Routing entry for 0.0.0.0/0\n  * 192.0.2.1, via eth0, weight 1\n"
	e.fakeVyOS.ShowOutputs["ip route 192.0.2.7"] = "Routing entry for 192.0.2.0/24\n  * directly connected, eth1, weight 1\n"
	e.fakeVyOS.ShowOutputs["ip route 192.0.2.8"] = "Routing entry for 192.0.2.0/24\n  * 10.0.0.1, via eth1, weight 1\n  * 10.0.0.2, via eth2, weight 1\n"
	e.fakeVyOS.ShowOutputs["ip route 192.0.2.9"] = "Routing entry for 192.0.2.0/24\n  * directly connected, eth1.20, weight 1\n"
	e.fakeVyOS.ShowOutputs["ip route 192.0.2.10"] = "Routing entry for 192.0.2.0/24\n  * directly connected, eth5v10v4, weight 1\n"
	e.fakeVyOS.ShowOutputs["ip route 192.0.2.11"] = "Routing entry for 192.0.2.0/24\n  * directly connected, br-docker, weight 1\n"
	e.fakeVyOS.Config["interfaces"] = map[string]any{
		"ethernet": map[string]any{
			"eth1": map[string]any{"vif": map[string]any{"20": map[string]any{}}},
			"eth5": map[string]any{},
		},
		"wireguard": map[string]any{"wg0": map[string]any{}},
	}

	for remote, want := range map[string]string{
		"192.0.2.7:1":  "eth1",
		"192.0.2.8:1":  "",          // two ways
		"192.0.2.9:1":  "eth1.20",   // a VLAN
		"192.0.2.10:1": "eth5v10v4", // the interface of a VRRP group
		"192.0.2.11:1": "",          // a network of containers: not in the configuration
	} {
		body := e.accessAddresses(t, remote, nil)
		got, _ := body["clientInterface"].(string)
		if got != want || body["proxied"] != false {
			t.Errorf("%s: clientInterface %q, proxied %v, want %q, false", remote, got, body["proxied"], want)
		}
	}

	// A VRF: the request can come through any of them.
	e.fakeVyOS.Config["vrf"] = map[string]any{"name": map[string]any{"red": map[string]any{"table": "100"}}}
	if body := e.accessAddresses(t, "192.0.2.7:1", nil); body["clientInterface"] != nil {
		t.Errorf("with a VRF: %v, want none", body["clientInterface"])
	}
	delete(e.fakeVyOS.Config, "vrf")

	// No interfaces in the configuration at all.
	delete(e.fakeVyOS.Config, "interfaces")
	if body := e.accessAddresses(t, "192.0.2.7:1", nil); body["clientInterface"] != nil {
		t.Errorf("without interfaces: %v, want none", body["clientInterface"])
	}
}

func TestAccessAddressesNamesNoInterfaceForLoopbackAndLinkLocalClients(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.ShowOutputs["ip route 0.0.0.0/0"] = "Routing entry for 0.0.0.0/0\n  * 192.0.2.1, via eth0, weight 1\n"
	e.fakeVyOS.ShowOutputs["ip route 127.0.0.1"] = "Routing entry for 0.0.0.0/0\n  * 192.0.2.1, via eth0, weight 1\n"
	e.fakeVyOS.ShowOutputs["ipv6 route ::1"] = "Routing entry for ::/0\n  * fe80::1, via eth0, weight 1\n"
	e.fakeVyOS.ShowOutputs["ipv6 route fe80::1"] = "Routing entry for fe80::/64\n  * directly connected, eth1, weight 1\n"
	e.fakeVyOS.ShowOutputs["ipv6 route 2001:db8::7"] = "Routing entry for 2001:db8::/64\n  * directly connected, eth1, weight 1\n"
	e.fakeVyOS.Config["interfaces"] = map[string]any{"ethernet": map[string]any{"eth0": map[string]any{}, "eth1": map[string]any{}}}

	for remote, want := range map[string]string{
		"127.0.0.1:1":          "", // an SSH tunnel: the default route would be named
		"[::1]:1":              "",
		"[fe80::1%eth1]:1":     "", // every interface has fe80::/64
		"[2001:db8::7]:1":      "eth1",
		"[::ffff:127.0.0.1]:1": "",
	} {
		body := e.accessAddresses(t, remote, nil)
		got, _ := body["clientInterface"].(string)
		if got != want {
			t.Errorf("%s: clientInterface %q, want %q", remote, got, want)
		}
		// The route itself stays what it was: others use it.
		if remote == "127.0.0.1:1" && (body["clientRoute"] != "0.0.0.0/0" || body["client"] != "127.0.0.1") {
			t.Errorf("%s: %v", remote, body)
		}
	}
}

func TestAccessAddressesSaysThatTheRequestWasProxied(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.ShowOutputs["ip route 0.0.0.0/0"] = "Routing entry for 0.0.0.0/0\n  * 192.0.2.1, via eth0, weight 1\n"
	e.fakeVyOS.ShowOutputs["ip route 192.0.2.7"] = "Routing entry for 192.0.2.0/24\n  * directly connected, eth1, weight 1\n"
	e.fakeVyOS.Config["interfaces"] = map[string]any{"ethernet": map[string]any{"eth1": map[string]any{}}}

	for name, headers := range map[string]map[string]string{
		"X-Forwarded-For": {"X-Forwarded-For": "198.51.100.4"},
		"Forwarded":       {"Forwarded": "for=198.51.100.4"},
		"Via":             {"Via": "1.1 proxy"},
		// What they say doesn't matter, only that they are there.
		"an empty value": {"Via": ""},
		"nonsense":       {"X-Forwarded-For": "not an address"},
	} {
		body := e.accessAddresses(t, "192.0.2.7:1", headers)
		want := true
		// The client and its route stay what they were: others use them.
		if body["proxied"] != want || body["client"] != "192.0.2.7" || body["clientRoute"] != "192.0.2.0/24" {
			t.Errorf("%s: %v", name, body)
		}
		if _, has := body["clientInterface"]; has == want {
			t.Errorf("%s: clientInterface is there: %v, want it there only without a proxy", name, has)
		}
	}
}
