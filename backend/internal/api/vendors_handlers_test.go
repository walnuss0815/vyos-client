package api_test

import (
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/api"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const vendorsFile = "########## FILE INFO ##########\nType:\t\tASCII text\n\n########## FILE DATA ##########\n" +
	"OUI:B827EB*\n ID_OUI_FROM_DATABASE=Raspberry Pi Foundation\n\n" +
	"OUI:001132*\n ID_OUI_FROM_DATABASE=Synology Incorporated\n\n" +
	"OUI:F4F5D8*\n ID_OUI_FROM_DATABASE=IEEE Registration Authority\n\n" +
	"OUI:F4F5D8ABC*\n ID_OUI_FROM_DATABASE=<img src=x onerror=alert(1)>\n\n"

// showDevices lets the five lists with vendors answer, each with a device of a
// known vendor, one that chose its address and one that is unknown.
func showDevices(e *testEnv) {
	show := e.fakeVyOS.ShowOutputs
	show["arp"] = "Address    Interface    Link layer address    State\n" +
		"---------  -----------  --------------------  ---------\n" +
		"192.0.2.2  eth1         b8:27:eb:00:00:01     REACHABLE\n" +
		"192.0.2.3  eth1         02:00:00:00:00:02     REACHABLE\n" +
		"192.0.2.4  eth1                               FAILED\n"
	show["dhcp server leases"] = "IP Address      MAC address        State    Lease start          Lease expiration     Remaining    Pool      Hostname    Origin\n" +
		"--------------  -----------------  -------  -------------------  -------------------  -----------  --------  ----------  --------\n" +
		"192.0.2.10      00:11:32:00:00:01  active   2026/12/29 09:51:05  2026/12/29 10:21:05  0:24:10      LAN       nas         local\n" +
		"192.0.2.11      d4:6e:0e:00:00:03  active   2026/12/29 09:51:05  2026/12/29 10:21:05  0:24:10      LAN       -           local\n"
	show["dhcpv6 server leases"] = "IPv6 address    MAC address        State    Last communication    Remaining    Pool    Hostname      Type    DUID\n" +
		"--------------  -----------------  -------  --------------------  -----------  ------  ------------  ------  -----------\n" +
		"2001:db8::1000  b8:27:eb:00:00:01  active   2026-12-27 23:08:41   1:59:10      LAN6    pi            IA_NA   00:01:00:01\n" +
		"2001:db8::1001  -                  active   2026-12-27 23:08:41   1:59:10      LAN6    -             IA_NA   00:01:00:01:b8:27:eb:00:00:09\n"
	show["interfaces kernel json"] = `[{"ifname":"br0"},{"ifname":"wlan1","operstate":"UP"}]`
	show["bridge br0 fdb"] = "Interface    Mac address        State      Flags\n" +
		"-----------  -----------------  ---------  -------\n" +
		"eth1         f4:f5:d8:ab:c0:00\n"
	show["interfaces wireless wlan1 stations"] = "Station            Signal    RX bytes    RX packets    TX bytes    TX packets\n" +
		"-----------------  --------  ----------  ------------  ----------  ------------\n" +
		"B8:27:EB:00:00:01  -30       1875        19            866         9\n"
}

func (e *testEnv) getBody(t *testing.T, path string) string {
	t.Helper()
	resp := e.doJSON(t, http.MethodGet, path, nil)
	b, _ := io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("%s = %d %s", path, resp.StatusCode, b)
	}
	return string(b)
}

func TestVendors_ShowInAllFiveLists(t *testing.T) {
	e := newTestEnv(t)
	e.fakeVyOS.ShowOutputs["file "+vyos.VendorsFile] = vendorsFile
	showDevices(e)
	e.apiServer.Options = api.NewRouterOptions(e.apiServer.VyOS, slog.New(slog.NewTextHandler(io.Discard, nil)))
	go e.apiServer.Options.Run(t.Context())
	e.login(t)

	// The list is read in the background.
	for start := time.Now(); !strings.Contains(e.getBody(t, "/api/neighbors/ipv4"), "vendor"); {
		if time.Since(start) > 5*time.Second {
			t.Fatal("no vendors after 5 seconds")
		}
		time.Sleep(10 * time.Millisecond)
	}
	for path, want := range map[string][]string{
		"/api/neighbors/ipv4":      {`"vendor":"Raspberry Pi Foundation"`, `"vendor":"Private address"`},
		"/api/dhcp/leases":         {`"vendor":"Synology Incorporated"`},
		"/api/dhcpv6/leases":       {`"device":"b8:27:eb:00:00:01","vendor":"Raspberry Pi Foundation"`},
		"/api/bridges/macs":        {`"vendor":"\u003cimg src=x onerror=alert(1)\u003e"`},
		"/api/interfaces/wireless": {`"vendor":"Raspberry Pi Foundation"`},
	} {
		body := e.getBody(t, path)
		for _, part := range want {
			if !strings.Contains(body, part) {
				t.Errorf("%s = %s, want %s", path, body, part)
			}
		}
		// Unknown devices, a missing address and a DUID have none.
		if strings.Count(body, `"vendor"`) != len(want) {
			t.Errorf("%s = %s, want only %d vendors", path, body, len(want))
		}
	}
}

// A router without the list still answers, with all its rows.
func TestVendors_MissingListHidesNoRow(t *testing.T) {
	e := newTestEnv(t)
	e.fakeVyOS.ShowOutputs["file "+vyos.VendorsFile] = "File or directory " + vyos.VendorsFile + " not found.\n"
	showDevices(e)
	e.apiServer.Options = api.NewRouterOptions(e.apiServer.VyOS, slog.New(slog.NewTextHandler(io.Discard, nil)))
	go e.apiServer.Options.Run(t.Context())
	e.login(t)

	time.Sleep(200 * time.Millisecond)
	body := e.getBody(t, "/api/neighbors/ipv4")
	if strings.Contains(body, "vendor") || strings.Count(body, `"address"`) != 3 {
		t.Errorf("neighbors = %s", body)
	}
}
