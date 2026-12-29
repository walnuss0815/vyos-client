package api_test

import (
	"bytes"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
)

func TestInterfaceDetails(t *testing.T) {
	e := newTestEnv(t)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	paths := []string{"/api/interfaces/eth0/link-changes", "/api/dhcp/client-leases", "/api/bridges/macs", "/api/interfaces/eth0/card"}
	for _, path := range paths {
		resp := e.doJSON(t, http.MethodGet, path, nil)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s without a login: status = %d, want 401", path, resp.StatusCode)
		}
	}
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
	show["bridge eth0 detail"] = "  Link ups:       2    last: 2026/12/27 23:28:26.69\n" +
		"  Link downs:     1    last: 2026/12/27 23:28:21.73\n  HWaddr: 52:54:00:12:34:56\n"
	show["dhcp client leases"] = "Interface    eth0\nIP address   198.51.100.20  [Active]\nDomain Name  home.example.net\n" +
		"Router       198.51.100.1\nExpiry       Tue Dec 29 00:29:00 CET 2026\n"
	// Networks of containers are bridges too, but not asked for.
	show["interfaces kernel json"] = `[{"ifname":"eth1"},{"ifname":"br0"},{"ifname":"pod-web"},{"ifname":"br0.70"}]`
	show["bridge br0 fdb"] = "Interface    Mac address        State      Flags\n" +
		"-----------  -----------------  ---------  -------\n" +
		"eth1         52:54:00:00:02:01\n"
	get(paths[0], 200, `{"ups":2,"downs":1,"lastChange":"2026-12-27 23:28:26","upSince":"2026-12-27 23:28:26"}`)
	get("/api/interfaces/$(id)/link-changes", 404, `{"error":"unknown interface"}`)
	get(paths[1], 200, `{"leases":[{"interface":"eth0","address":"198.51.100.20","active":true,"routers":["198.51.100.1"],"nameServers":[],"server":"","expiry":"Tue Dec 29 00:29:00 CET 2026"}]}`)
	get(paths[2], 200, `{"macs":[{"macAddress":"52:54:00:00:02:01","port":"eth1","bridge":"br0"}]}`)

	show["interfaces ethernet eth0 physical"] = "\tSpeed: 1000Mb/s\ndriver: igb\n"
	show["interfaces ethernet eth0 physical offload"] = "generic-receive-offload  on\nlarge-receive-offload  off\n"
	get(paths[3], 200, `{"speedMbps":1000,"driver":"igb","autoNegotiation":false,"modes":[],"ringRxMax":0,"ringTxMax":0,"offloads":["gro","lro"]}`)
	get("/api/interfaces/eth0.10/card", 404, `{"error":"unknown interface"}`)
	get("/api/interfaces/$(id)/card", 404, `{"error":"unknown interface"}`)

	show["dhcp client leases"] = "new format: home.example.net 198.51.100.20\n"
	get(paths[1], 502, `{"error":"failed fetching the leases of the DHCP client"}`)
	for _, path := range []string{"dhcp client leases", "bridge br0 fdb"} {
		e.fakeVyOS.ShowErrors[path] = "Traceback (most recent call last):\nValueError: home.example.net 198.51.100.20 52:54:00:00:02:01"
	}
	get(paths[1], 422, `{"error":"VyOS could not list the leases of the DHCP client"}`)
	get(paths[2], 422, `{"error":"VyOS could not list the MAC addresses of a bridge"}`)

	for _, private := range []string{"home.example.net", "198.51.100", "52:54:00"} {
		if strings.Contains(log.String(), private) {
			t.Errorf("the log contains %q: %s", private, log.String())
		}
	}
}

// The answer must never contain more than what is shown, whatever VyOS prints.
func TestWireGuard_PassesOnNoSecrets(t *testing.T) {
	const (
		path      = "/api/interfaces/wireguard"
		routerKey = "UbDPi8Rr6stJ1f0G8bjFOSgLtFAzhb2lSeCyoEp6bUc="
		phoneKey  = "ZXRtv0/3V4E3puag8vQACa0AxgpnEvTasfTKTvolZQg="
	)
	e := newTestEnv(t)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	get := func() (int, string) {
		resp := e.doJSON(t, http.MethodGet, path, nil)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		return resp.StatusCode, strings.TrimSpace(string(b))
	}
	if status, _ := get(); status != http.StatusUnauthorized {
		t.Errorf("without a login: status = %d, want 401", status)
	}
	e.login(t)
	show := e.fakeVyOS.ShowOutputs
	show["interfaces kernel json"] = `[{"ifname":"eth1"},{"ifname":"wg0"},{"ifname":"wg1"}]`
	show["interfaces wireguard wg0 summary"] = "interface: wg0\n  public key: " + routerKey + "\n  private key: secret-1\n\n" +
		"peer: " + phoneKey + "\n  preshared key: secret-2\n  endpoint: 192.0.2.7:51878\n" +
		"  latest handshake: 5 seconds ago\n  transfer: 212 B received, 92 B sent\n"
	show["interfaces wireguard wg1 summary"] = "Unable to access interface: No such device\n"
	want := `{"interfaces":[{"name":"wg0","publicKey":"` + routerKey + `","peers":[{"publicKey":"` + phoneKey +
		`","lastHandshakeSeconds":5,"received":"212 B","sent":"92 B"}]}]}`
	if status, got := get(); status != http.StatusOK || got != want {
		t.Errorf("%s = %d %s, want exactly %s", path, status, got, want)
	}

	show["interfaces wireguard wg0 summary"] = "secret-1 in a new format\n"
	if status, got := get(); status != http.StatusBadGateway || got != `{"error":"failed fetching the WireGuard state"}` {
		t.Errorf("unknown output = %d %s", status, got)
	}
	e.fakeVyOS.ShowErrors["interfaces wireguard wg0 summary"] = "Traceback: secret-1"
	if status, got := get(); status != http.StatusUnprocessableEntity || got != `{"error":"VyOS could not list the WireGuard state"}` {
		t.Errorf("failed command = %d %s", status, got)
	}
	if strings.Contains(log.String(), "secret-") {
		t.Errorf("the log contains a secret: %s", log.String())
	}
}

// Names and addresses of users are for the page, but not for the log.
func TestOpenVPN_LogsNoUsers(t *testing.T) {
	const path = "/api/interfaces/openvpn"
	e := newTestEnv(t)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	get := func() (int, string) {
		resp := e.doJSON(t, http.MethodGet, path, nil)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		return resp.StatusCode, strings.TrimSpace(string(b))
	}
	if status, _ := get(); status != http.StatusUnauthorized {
		t.Errorf("without a login: status = %d, want 401", status)
	}
	e.login(t)
	show := e.fakeVyOS.ShowOutputs
	show["interfaces openvpn server"] = "\nOpenVPN status on vtun0\n\n" +
		"Client CN    Remote Host           Tunnel IP    Local Host    TX bytes    RX bytes    Connected Since      Extra\n" +
		"-----------  --------------------  -----------  ------------  ----------  ----------  -------------------  ------\n" +
		"alice        udp4:192.0.2.7:56302  10.8.0.2     N/A           2.1 KB      2.2 KB      2026-12-28 23:57:04  secret\n"
	want := `{"servers":[{"name":"vtun0","clients":[{"name":"alice","address":"10.8.0.2","remoteAddress":"192.0.2.7:56302",` +
		`"received":"2.2 KB","sent":"2.1 KB","connectedSince":"2026-12-28 23:57:04"}]}]}`
	if status, got := get(); status != http.StatusOK || got != want {
		t.Errorf("%s = %d %s, want exactly %s", path, status, got, want)
	}

	show["interfaces openvpn server"] = "alice in a new format\n"
	if status, got := get(); status != http.StatusBadGateway || got != `{"error":"failed fetching the OpenVPN clients"}` {
		t.Errorf("unknown output = %d %s", status, got)
	}
	e.fakeVyOS.ShowErrors["interfaces openvpn server"] = "Traceback: alice"
	if status, got := get(); status != http.StatusUnprocessableEntity || got != `{"error":"VyOS could not list the OpenVPN clients"}` {
		t.Errorf("failed command = %d %s", status, got)
	}
	if strings.Contains(log.String(), "alice") || strings.Contains(log.String(), "192.0.2.7") {
		t.Errorf("the log contains a user: %s", log.String())
	}
}

// The addresses of devices are for the page, but not for the log.
func TestWirelessAndModems(t *testing.T) {
	e := newTestEnv(t)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	get := func(path string, status int, want string) {
		t.Helper()
		resp := e.doJSON(t, http.MethodGet, path, nil)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if got := strings.TrimSpace(string(b)); resp.StatusCode != status || (want != "" && got != want) {
			t.Errorf("%s = %d %s, want %d and exactly %s", path, resp.StatusCode, got, status, want)
		}
	}
	const wireless, modems = "/api/interfaces/wireless", "/api/interfaces/wwan"
	get(wireless, http.StatusUnauthorized, "")
	get(modems, http.StatusUnauthorized, "")
	e.login(t)

	show := e.fakeVyOS.ShowOutputs
	// Only what is on the air is asked for, and no VLANs.
	show["interfaces kernel json"] = `[{"ifname":"eth1","operstate":"UP"},{"ifname":"wlan0","operstate":"DOWN"},` +
		`{"ifname":"wlan1","operstate":"UP"},{"ifname":"wlan1.5","operstate":"UP"},{"ifname":"wwan0"},{"ifname":"wwan1"}]`
	show["interfaces wireless wlan1 stations"] = "Station            Signal    RX bytes    RX packets    TX bytes    TX packets\n" +
		"-----------------  --------  ----------  ------------  ----------  ------------\n" +
		"02:00:00:00:02:02  -30       1875        19            866         9\n"
	get(wireless, http.StatusOK, `{"interfaces":[{"name":"wlan1","devices":[{"mac":"02:00:00:00:02:02","signal":-30,"received":1875,"sent":866}]}]}`)
	show["interfaces wwan wwan0 signal"] = "Access technology:  lte\nSignal quality:     67%\nOperator:           n/a\nIMEI: 490154203237518\n"
	show["interfaces wwan wwan1 signal"] = "No modem found for interface \"wwan1\"\n"
	get(modems, http.StatusOK, `{"modems":[{"interface":"wwan0","technology":"lte","signal":"67%"}]}`)

	show["interfaces wireless wlan1 stations"] = "02:00:00:00:02:02 in a new format\n"
	get(wireless, http.StatusBadGateway, `{"error":"failed fetching the Wi-Fi devices"}`)
	e.fakeVyOS.ShowErrors["interfaces wireless wlan1 stations"] = "Traceback: 02:00:00:00:02:02"
	get(wireless, http.StatusUnprocessableEntity, `{"error":"VyOS could not list the Wi-Fi devices"}`)
	e.fakeVyOS.ShowErrors["interfaces wwan wwan0 signal"] = "Traceback: 490154203237518"
	get(modems, http.StatusUnprocessableEntity, `{"error":"VyOS could not list the state of the modem"}`)
	if strings.Contains(log.String(), "02:00:00") || strings.Contains(log.String(), "490154") {
		t.Errorf("the log contains a device: %s", log.String())
	}
}
