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
	paths := []string{"/api/interfaces/eth0/link-changes", "/api/dhcp/client-leases", "/api/bridges/macs"}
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
	get(paths[0], 200, `{"ups":2,"downs":1,"lastChange":"2026-12-27 23:28:26"}`)
	get("/api/interfaces/$(id)/link-changes", 404, `{"error":"unknown interface"}`)
	get(paths[1], 200, `{"leases":[{"interface":"eth0","address":"198.51.100.20","active":true,"routers":["198.51.100.1"],"nameServers":[],"server":"","expiry":"Tue Dec 29 00:29:00 CET 2026"}]}`)
	get(paths[2], 200, `{"macs":[{"macAddress":"52:54:00:00:02:01","port":"eth1","bridge":"br0"}]}`)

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
