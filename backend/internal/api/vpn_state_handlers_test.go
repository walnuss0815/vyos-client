package api_test

import (
	"bytes"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
)

func TestVPNState_RequiresAuth(t *testing.T) {
	e := newTestEnv(t)
	for _, path := range []string{"/api/vpn/ipsec/tunnels", "/api/vpn/dmvpn/peers", "/api/vpn/users/ipsec"} {
		resp := e.doJSON(t, http.MethodGet, path, nil)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s: status = %d, want 401", path, resp.StatusCode)
		}
	}
}

// User names and addresses are personal data.
func TestVPNState_PassesOnOnlyWhatIsShownAndLogsNoUsers(t *testing.T) {
	e := newTestEnv(t)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	e.login(t)
	show := e.fakeVyOS.ShowOutputs
	show["vpn ipsec connections"] = "Connection     State    Type    Remote address    Remote id\n" +
		"-------------  -------  ------  ----------------  -----------\n" +
		"home           up       IKEv2   192.0.2.2         192.0.2.2\n" +
		"home-tunnel-1  up       IPsec   192.0.2.2         192.0.2.2\n"
	show["vpn ipsec sa"] = "Connection     State    Uptime    Bytes In/Out    Remote address\n" +
		"-------------  -------  --------  --------------  ----------------\n" +
		"home-tunnel-1  up       5m        1K/2K           192.0.2.2\n"
	show["openconnect-server sessions"] = "Interface    Username    IP          Remote IP    RX       TX       State      Uptime\n" +
		"-----------  ----------  ----------  -----------  -------  -------  ---------  --------\n" +
		"sslvpn0      alice       10.98.0.50  192.0.2.9    0 bytes  5 bytes  connected  31s\n"
	show["ip nhrp cache"] = "Iface    Type     Protocol    NBMA         Claimed NBMA    Flags  Identity\n" +
		"tun0     dynamic  10.9.0.2    192.0.2.9    10.1.1.1         T     alice\n"
	show["pptp-server sessions"] = "pptp server is not running\n"
	show["ipoe-server sessions"] = " ifname | username | calling-sid       | ip         | state  | uptime\n" +
		"--------+----------+-------------------+------------+--------+----------\n" +
		" ipoe0  | alice    | 02:00:00:00:00:01 | 100.64.0.2 | active | 00:00:14\n"
	show["pppoe-server sessions"] = "alice 02:00:00:00:00:01 in a new format\n"
	show["l2tp-server sessions"] = "Service l2tp is not configured\n"
	show["vpn ipsec remote-access summary"] = "alice 192.0.2.9 in a new format\n"
	e.fakeVyOS.ShowErrors["sstp-server sessions"] = "Traceback (most recent call last):\nValueError: alice 192.0.2.9"

	for _, tt := range []struct {
		path   string
		status int
		want   string
	}{
		{"/api/vpn/ipsec/tunnels", 200, `{"tunnels":[{"name":"home-tunnel-1","state":"up","upFor":"5m","received":"1K","sent":"2K"}]}`},
		{"/api/vpn/dmvpn/peers", 200, `{"peers":[{"interface":"tun0","kind":"dynamic","address":"10.9.0.2","publicAddress":"192.0.2.9"}]}`},
		{"/api/vpn/users/openconnect", 200, `{"running":true,"users":[{"name":"alice","address":"10.98.0.50","remoteAddress":"192.0.2.9","connectedFor":"31s","received":"0 bytes","sent":"5 bytes"}]}`},
		{"/api/vpn/users/ipoe", 200, `{"running":true,"users":[{"name":"alice","address":"100.64.0.2","remoteAddress":"02:00:00:00:00:01","connectedFor":"00:00:14","received":"","sent":""}]}`},
		{"/api/vpn/users/pppoe", 502, `{"error":"failed fetching the connected VPN users"}`},
		{"/api/vpn/users/pptp", 200, `{"running":false,"users":[]}`},
		{"/api/vpn/users/l2tp", 404, `{"error":"not configured"}`},
		{"/api/vpn/users/ipsec", 502, `{"error":"failed fetching the connected VPN users"}`},
		{"/api/vpn/users/sstp", 422, `{"error":"VyOS could not list the connected users"}`},
		{"/api/vpn/users/other", 404, `{"error":"unknown VPN server"}`},
	} {
		resp := e.doJSON(t, http.MethodGet, tt.path, nil)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if got := strings.TrimSpace(string(b)); resp.StatusCode != tt.status || got != tt.want {
			t.Errorf("%s = %d %s, want %d and exactly %s", tt.path, resp.StatusCode, got, tt.status, tt.want)
		}
	}
	for _, private := range []string{"alice", "192.0.2.9", "02:00:00"} {
		if strings.Contains(log.String(), private) {
			t.Errorf("the log contains %q: %s", private, log.String())
		}
	}
}
