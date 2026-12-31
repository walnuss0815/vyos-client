package api_test

import (
	"bytes"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
)

func TestHardwareAndSmallStates_RequireAuth(t *testing.T) {
	e := newTestEnv(t)
	for _, path := range []string{
		"/api/system/hardware",
		"/api/system/sensors",
		"/api/system/disks",
		"/api/system/connections",
		"/api/service/ssh/host-keys",
		"/api/service/ssh/blocked",
		"/api/firewall/dynamic-groups/members",
		"/api/firewall/geoip-database",
		"/api/service/suricata/rules",
		"/api/service/webproxy/lists",
	} {
		resp := e.doJSON(t, http.MethodGet, path, nil)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s: status = %d, want 401", path, resp.StatusCode)
		}
	}
}

func TestHardwareAndSmallStates_PassOnOnlyWhatIsShown(t *testing.T) {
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

	show, fail := e.fakeVyOS.ShowOutputs, e.fakeVyOS.ShowErrors
	show["version"] = "Build commit ID:  0123\nBoot via:         livecd\nSystem type:      KVM guest\nHardware vendor:  QEMU\n" +
		"Hardware model:   PC\nHardware S/N:     SERIAL-1\nHardware UUID:    UUID-1\n"
	show["environment sensors"] = "nvme-pci-0050\nComposite:    +49.9°C  (high = +69.8°C)\n"
	show["hardware storage scsi"] = "[1:0:1:0]    disk    ATA      EXAMPLE      2.5+  /dev/sda\n" +
		"[1:0:2:0]    disk    ATA      EXAMPLE      2.5+  /dev/sdb\n[1:0:3:0]    disk    ATA      EXAMPLE      2.5+  /dev/sdc\n"
	show["hardware storage smart sda"] = "Serial Number:    SERIAL-1\nSMART overall-health self-assessment test result: PASSED\nPower On Hours: 0\n"
	fail["hardware storage smart sdb"] = "Traceback SERIAL-1"
	show["hardware storage smart sdc"] = "Serial Number:    SERIAL-1\n"
	show["file /proc/net/stat/nf_conntrack"] = "########## FILE INFO ##########\nType:\t\tASCII text\n\n" +
		"########## FILE DATA ##########\nentries  found\n00000038  00000001\n"
	show["ssh fingerprints"] = "Type       Key Size  Fingerprint  Comment\n-------  ----------  -----------  ---------\n" +
		"ED25519         256  SHA256:abc   root@vyos\n"
	show["ssh dynamic-protection"] = "Blocked attackers:\n192.0.2.7\n"
	show["firewall group"] = "Name    Type                    References  Members    Timeout    Expires\n" +
		"------  ----------------------  ----------  ---------  ---------  ---------\n" +
		"BLOCK   address_group(dynamic)  N/D         192.0.2.7  3600       3599\n"

	get("/api/system/hardware", 200, `{"systemType":"KVM guest","vendor":"QEMU","model":"PC","serial":"SERIAL-1","bootVia":"livecd","secureBoot":""}`)
	get("/api/system/sensors", 200, `{"sensors":[{"chip":"nvme-pci-0050","name":"Composite","value":"+49.9°C","tooHot":false}]}`)
	get("/api/system/disks", 200, `{"disks":[{"name":"sda","checkFailed":false,"health":"passed","powerOnHours":0},`+
		`{"name":"sdb","checkFailed":true,"health":""},{"name":"sdc","checkFailed":false,"health":""}]}`)
	get("/api/system/connections", 200, `{"count":56}`)
	get("/api/service/ssh/host-keys", 200, `{"keys":[{"type":"ED25519","bits":"256","fingerprint":"SHA256:abc"}]}`)
	get("/api/service/ssh/blocked", 200, `{"addresses":["192.0.2.7"]}`)
	show["file /var/cache/vyos"] = "########## DIRECTORY LISTING ##########\nPath:\t /var/cache/vyos\ntotal 90M\n" +
		"-rw-r--r-- 1 root 90M Dec 24 00:15 geoip-lookup.db\n"
	get("/api/firewall/geoip-database", 200, `{"present":true,"modified":"Dec 24 00:15"}`)
	show["file /var/lib/suricata/rules"] = "########## DIRECTORY LISTING ##########\nPath:\t /var/lib/suricata/rules\ntotal 76K\n" +
		"-rw-r--r-- 1 root  72K Dec 29 06:36 suricata.rules\n"
	get("/api/service/suricata/rules", 200, `{"present":false}`)
	show["file /config/url-filtering/squidguard/db"] = "########## DIRECTORY LISTING ##########\nPath:\t /config/url-filtering/squidguard/db\ntotal 4K\n" +
		"drwxr-xr-x 2 proxy  180 Dec 26 08:15 adult/\n"
	get("/api/service/webproxy/lists", 200, `{"categories":["adult"],"modified":"Dec 26 08:15"}`)
	get("/api/firewall/dynamic-groups/members", 200, `{"members":[{"group":"BLOCK","address":"192.0.2.7","expiresSeconds":3599}]}`)

	const private = "Traceback: SERIAL-1 192.0.2.7"
	for path, command := range map[string]string{
		"/api/system/hardware":                 "version",
		"/api/system/disks":                    "hardware storage scsi",
		"/api/service/ssh/blocked":             "ssh dynamic-protection",
		"/api/firewall/dynamic-groups/members": "firewall group",
	} {
		show[command] = private
		for range 2 {
			resp := e.doJSON(t, http.MethodGet, path, nil)
			b, _ := io.ReadAll(resp.Body)
			_ = resp.Body.Close()
			if resp.StatusCode < 400 || strings.Contains(string(b), "SERIAL-1") || strings.Contains(string(b), "192.0.2.7") {
				t.Errorf("%s = %d %s", path, resp.StatusCode, b)
			}
			fail[command] = private
		}
	}
	show["ssh fingerprints"] = "SSH server is not enabled.\n"
	get("/api/service/ssh/host-keys", 404, `{"error":"not configured"}`)

	for _, secret := range []string{"SERIAL-1", "UUID-1", "192.0.2.7"} {
		if strings.Contains(log.String(), secret) {
			t.Errorf("the log contains %q: %s", secret, log.String())
		}
	}
}

func TestRoutes_VRF(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.ShowOutputs["ip route vrf red json"] = `{"198.51.100.0/24":[{"protocol":"static","selected":true,"nexthops":[]}]}`
	e.fakeVyOS.ShowOutputs["ipv6 route vrf red json"] = "{}"
	for query, want := range map[string]struct {
		status int
		body   string
	}{
		"red":    {200, `"prefix":"198.51.100.0/24"`},
		"red;id": {400, `invalid VRF name`},
		"-c":     {400, `invalid VRF name`},
	} {
		req := "/api/routes?vrf=" + strings.ReplaceAll(query, ";", "%3B")
		resp := e.doJSON(t, http.MethodGet, req, nil)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if resp.StatusCode != want.status || !strings.Contains(string(b), want.body) {
			t.Errorf("%s = %d %s", req, resp.StatusCode, b)
		}
	}
}

// VyOS 2026.02 answers a refused command with a success. The page can't help,
// and each refresh would say the same, so it is logged once.
func TestSensors_RefusedByVyOS(t *testing.T) {
	e := newTestEnv(t)
	var log bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&log, nil))
	e.login(t)
	e.fakeVyOS.ShowOutputs["environment sensors"] = "This account is not authorized to run this command\n"
	for range 3 {
		resp := e.doJSON(t, http.MethodGet, "/api/system/sensors", nil)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if got := strings.TrimSpace(string(b)); resp.StatusCode != http.StatusNotImplemented || got != `{"error":"refused by vyos"}` {
			t.Errorf("sensors = %d %s", resp.StatusCode, got)
		}
	}
	if n := strings.Count(log.String(), "level=WARN"); n != 1 || strings.Contains(log.String(), "level=ERROR") {
		t.Errorf("log has %d lines about it, want 1 and no error:\n%s", n, log.String())
	}
}
