package api_test

import (
	"bytes"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
)

func TestServiceStatus_RequiresAuth(t *testing.T) {
	e := newTestEnv(t)
	for path, method := range map[string]string{
		"/api/service/ntp/status":            http.MethodGet,
		"/api/service/dns/dynamic/status":    http.MethodGet,
		"/api/service/dns/forwarding/status": http.MethodGet,
		"/api/service/lldp/neighbors":        http.MethodGet,
		"/api/vpp/status":                    http.MethodGet,
		"/api/system/images/check-update":    http.MethodPost,
	} {
		resp := e.doJSON(t, method, path, nil)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s: status = %d, want 401", path, resp.StatusCode)
		}
	}
}

func TestServiceStatus_PassesOnOnlyWhatIsShown(t *testing.T) {
	e := newTestEnv(t)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	e.login(t)
	call := func(method, path string, status int, want string) {
		t.Helper()
		resp := e.doJSON(t, method, path, nil)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if got := strings.TrimSpace(string(b)); resp.StatusCode != status || got != want {
			t.Errorf("%s = %d %s, want %d and exactly %s", path, resp.StatusCode, got, status, want)
		}
	}

	show := e.fakeVyOS.ShowOutputs
	show["ntp system"] = "Reference ID    : C0000201 (time.example.net)\nStratum         : 4\nLeap status     : Normal\n"
	show["ntp sources"] = "MS Name/IP address         Stratum Poll Reach LastRx Last sample\n" +
		"===============================================================\n" +
		"^* time.example.net              3   6    37    19  +1408us[+5482us] +/-   63ms\n"
	show["dns dynamic status"] = "Hostname          IPv4 address    IPv4 status    IPv6 address    IPv6 status    Last update\n" +
		"----------------  --------------  -------------  --------------  -------------  -------------------\n" +
		"home.example.net  192.0.2.1       good                           noconnect      2026-12-27 22:14:06\n"
	show["dns forwarding statistics"] = "Cache entries    Max cache entries    Cache size\n" +
		"---------------  -------------------  ------------\n" +
		"28               10000                8.14 kbytes\n"
	show["lldp neighbors"] = "Device    Local Port    Protocol    Capability    Platform      Remote Port\n" +
		"--------  ------------  ----------  ------------  ------------  -------------\n" +
		"router-b  eth1          LLDP        R             VyOS 2025.11  eth2\n"
	show["system updates"] = "Current version: 2025.11\n\nUpdate available: 2026.11\nUpdate URL: https://example.com/vyos.iso\n"

	call("GET", "/api/service/ntp/status", 200, `{"state":"synced","source":"time.example.net","sources":[{"name":"time.example.net","state":"current"}]}`)
	call("GET", "/api/service/dns/dynamic/status", 200, `{"results":[{"hostname":"home.example.net","ipv4":"192.0.2.1","ipv4Status":"good","ipv6":"","ipv6Status":"noconnect","lastUpdate":"2026-12-27 22:14:06"}]}`)
	call("GET", "/api/service/dns/forwarding/status", 200, `{"entries":28,"maxEntries":10000,"size":"8.14 kbytes"}`)
	call("GET", "/api/service/lldp/neighbors", 200, `{"neighbors":[{"device":"router-b","localPort":"eth1","remotePort":"eth2","platform":"VyOS 2025.11"}]}`)
	call("POST", "/api/system/images/check-update", 200, `{"installed":"2025.11","offered":"2026.11","url":"https://example.com/vyos.iso"}`)

	show["interfaces vpp"] = "Kernel    Dataplane    Type    IP Address    MAC                  MTU  State\n" +
		"--------  -----------  ------  ------------  -----------------  -----  -------\n" +
		"          eth1         dpdk    192.0.2.1/24  52:54:00:12:34:57   1500  up\n"
	call("GET", "/api/vpp/status", 200, `{"interfaces":[{"name":"eth1","up":true}]}`)

	show["lldp neighbors"] = "LLDP is not configured\n"
	call("GET", "/api/service/lldp/neighbors", 404, `{"error":"not configured"}`)
	show["dns dynamic status"] = "home.example.net in a new format\n"
	call("GET", "/api/service/dns/dynamic/status", 502, `{"error":"failed fetching the dynamic DNS status"}`)
	show["system updates"] = "HTTP Error: 401 Client Error for url: https://user:hunter2@example.com/version.json\nUpdate not found\n"
	call("POST", "/api/system/images/check-update", 422, `{"error":"The update address answered with the HTTP error 401."}`)
	e.fakeVyOS.ShowErrors["system updates"] = "Traceback (most recent call last):\nValueError: https://user:hunter2@example.com/version.json"
	call("POST", "/api/system/images/check-update", 422, `{"error":"VyOS could not list the available updates"}`)

	for _, private := range []string{"hunter2", "home.example.net"} {
		if strings.Contains(log.String(), private) {
			t.Errorf("the log contains %q: %s", private, log.String())
		}
	}
}
