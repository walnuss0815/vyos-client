package api_test

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestRoutingNeighbors(t *testing.T) {
	e := newTestEnv(t)
	get := func(path string) (int, string) {
		resp := e.doJSON(t, http.MethodGet, path, nil)
		defer func() { _ = resp.Body.Close() }()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, strings.TrimSpace(string(b))
	}
	const bgp, ospf, ospfv3 = "/api/protocols/bgp/neighbors", "/api/protocols/ospf/neighbors", "/api/protocols/ospfv3/neighbors"

	for _, path := range []string{bgp, ospf, ospfv3} {
		if status, _ := get(path); status != http.StatusUnauthorized {
			t.Errorf("%s without a session: status = %d, want 401", path, status)
		}
	}
	e.login(t)

	e.fakeVyOS.ShowOutputs["bgp vrf all neighbors json"] = "{}"
	e.fakeVyOS.ShowOutputs["ip ospf neighbor json"] = "{}"
	e.fakeVyOS.ShowOutputs["ipv6 ospfv3 neighbor"] = "% OSPFv3 instance not found\n"
	for path, want := range map[string]int{bgp: http.StatusOK, ospf: http.StatusNotFound, ospfv3: http.StatusNotFound} {
		if status, body := get(path); status != want {
			t.Errorf("%s if it isn't configured: status = %d, want %d, body = %s", path, status, want, body)
		}
	}

	e.fakeVyOS.ShowOutputs["bgp vrf all neighbors json"] = `{"red": {"vrfId": 8, "vrfName": "red", "192.0.2.2": {
		"remoteAs": 65002, "nbrDesc": "Upstream", "hostname": "upstream", "bgpState": "Established",
		"bgpTimerUpMsec": 98000, "bgpTimerUpString": "00:01:38", "authenticationEnabled": 1,
		"addressFamilyInfo": {"ipv4Unicast": {"acceptedPrefixCounter": 1, "sentPrefixCounter": 2}},
		"lastResetDueTo": "Waiting for peer OPEN"
	}}}`
	e.fakeVyOS.ShowOutputs["ip ospf neighbor json"] = `{"neighbors": {"192.0.2.2": [{
		"nbrState": "Full/DR", "nbrPriority": 1, "upTimeInMsec": 55218, "ifaceAddress": "192.0.2.2", "ifaceName": "eth1:192.0.2.1"
	}]}}`
	e.fakeVyOS.ShowOutputs["ipv6 ospfv3 neighbor"] = "Neighbor ID     Pri    DeadTime    State/IfState         Duration I/F[State]\n" +
		"192.0.2.2         1    00:00:39     Full/DR              00:00:55 eth1[BDR]\n"
	const ospfNeighbors = `{"neighbors":[{"routerId":"192.0.2.2","interface":"eth1","state":"Full","role":"DR","stateFor":"00:00:55"}]}`
	for path, want := range map[string]string{
		bgp:    `{"neighbors":[{"vrf":"red","name":"192.0.2.2","remoteAs":65002,"state":"Established","shutDown":false,"upFor":"00:01:38","families":[{"name":"ipv4Unicast","received":1,"sent":2}]}]}`,
		ospf:   ospfNeighbors,
		ospfv3: ospfNeighbors,
	} {
		if status, body := get(path); status != http.StatusOK || body != want {
			t.Errorf("%s = %d %s, want exactly %s", path, status, body, want)
		}
	}
}

func TestOSPFNeighbors_VRF(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.ShowOutputs["ip ospf vrf red neighbor json"] = `{"red": {"neighbors": {}}}`
	e.fakeVyOS.ShowOutputs["ipv6 ospfv3 vrf red neighbor"] = "Neighbor ID     Pri    DeadTime    State/IfState         Duration I/F[State]\n"

	for _, version := range []string{"ospf", "ospfv3"} {
		for query, want := range map[string]string{"red": `{"neighbors":[]}`, "a+b": `{"error":"invalid VRF name"}`} {
			resp := e.doJSON(t, http.MethodGet, "/api/protocols/"+version+"/neighbors?vrf="+query, nil)
			b, _ := io.ReadAll(resp.Body)
			_ = resp.Body.Close()
			if got := strings.TrimSpace(string(b)); got != want {
				t.Errorf("%s, %q: got %s, want %s", version, query, got, want)
			}
		}
	}
}
