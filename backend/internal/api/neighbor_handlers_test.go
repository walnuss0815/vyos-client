package api_test

import (
	"bytes"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
)

func TestNeighborsAndDHCPv6Leases_RequireAuth(t *testing.T) {
	e := newTestEnv(t)
	for _, path := range []string{"/api/neighbors/ipv4", "/api/dhcpv6/leases"} {
		resp := e.doJSON(t, http.MethodGet, path, nil)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s: status = %d, want 401", path, resp.StatusCode)
		}
	}
}

// MAC addresses and host names are personal data.
func TestNeighborsAndLeases_PassOnOnlyWhatIsShownAndLogNoDevices(t *testing.T) {
	e := newTestEnv(t)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	e.login(t)
	get := func(path string, status int, want string) {
		t.Helper()
		resp := e.doJSON(t, http.MethodGet, path, nil)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if got := strings.TrimSpace(string(b)); resp.StatusCode != status || got != want {
			t.Errorf("%s = %d %s, want %d and exactly %s", path, resp.StatusCode, got, status, want)
		}
	}

	show := e.fakeVyOS.ShowOutputs
	show["arp"] = "Address    Interface    Link layer address    State\n" +
		"---------  -----------  --------------------  ---------\n" +
		"192.0.2.2  eth1         52:54:00:00:02:01     REACHABLE\n"
	show["ipv6 neighbors"] = "annas-laptop 52:54:00:00:02:01 in a new format\n"
	show["dhcpv6 server leases"] = "IPv6 address    MAC address        State    Last communication    Remaining    Pool    Hostname      Type    DUID\n" +
		"--------------  -----------------  -------  --------------------  -----------  ------  ------------  ------  -----------\n" +
		"2001:db8::1000  52:54:00:00:02:01  active   2026-12-27 23:08:41   1:59:10      LAN6    annas-laptop  IA_NA   00:01:00:01\n"
	get("/api/neighbors/ipv4", 200, `{"neighbors":[{"address":"192.0.2.2","interface":"eth1","macAddress":"52:54:00:00:02:01","state":"REACHABLE"}]}`)
	get("/api/neighbors/ipv6", 502, `{"error":"failed fetching the neighbors"}`)
	get("/api/neighbors/other", 404, `{"error":"unknown address family"}`)
	const lease = `{"leases":[{"address":"2001:db8::1000","delegated":false,"pool":"LAN6","hostname":"annas-laptop","device":"52:54:00:00:02:01","duid":"00:01:00:01","state":"active","remaining":"1:59:10"}]}`
	get("/api/dhcpv6/leases", 200, lease)

	show["dhcpv6 server vrf red leases"] = show["dhcpv6 server leases"]
	get("/api/dhcpv6/leases?vrf=red", 200, lease)
	get("/api/dhcpv6/leases?vrf=red+leases", 400, `{"error":"invalid VRF name"}`)
	show["dhcpv6 server leases"] = "DHCPv6 server is not configured\n"
	get("/api/dhcpv6/leases", 404, `{"error":"not configured"}`)

	failure := "Traceback (most recent call last):\nValueError: annas-laptop 52:54:00:00:02:01"
	for _, path := range []string{"arp", "dhcp server leases", "dhcpv6 server leases"} {
		e.fakeVyOS.ShowErrors[path] = failure
	}
	get("/api/neighbors/ipv4", 422, `{"error":"VyOS could not list the neighbors"}`)
	get("/api/dhcp/leases", 422, `{"error":"VyOS could not list the DHCP leases"}`)
	get("/api/dhcpv6/leases", 422, `{"error":"VyOS could not list the DHCPv6 leases"}`)

	for _, private := range []string{"annas-laptop", "52:54:00"} {
		if strings.Contains(log.String(), private) {
			t.Errorf("the log contains %q: %s", private, log.String())
		}
	}
}
