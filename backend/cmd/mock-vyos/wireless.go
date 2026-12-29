package main

import (
	"fmt"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// seedWireless adds two Wi-Fi networks and a client that doesn't reach its
// network, a mobile connection as a backup, two SSTP connections, and a port
// that signs in to a company network.
func seedWireless(fake *testutil.FakeVyOS, elapsed func() time.Duration) {
	set := map[string]any{}
	config := fake.Config
	interfaces := at(config, "interfaces")

	at(config, "system")["wireless"] = map[string]any{"country-code": "de"}
	interfaces["wireless"] = map[string]any{
		"wlan0": map[string]any{
			"description": "Lab", "type": "access-point", "physical-device": "phy0", "ssid": "Lab",
			"mode": "ac", "channel": "36",
			"security": map[string]any{"wpa": map[string]any{"mode": "wpa2", "password": "mock-password"}},
			"capabilities": map[string]any{
				"ht":  map[string]any{"channel-set-width": "ht40+", "short-gi": []any{"20", "40"}},
				"vht": map[string]any{"channel-set-width": "1", "center-channel-freq": map[string]any{"freq-1": "42"}, "short-gi": "80"},
			},
		},
		"wlan1": map[string]any{
			"description": "Visitors", "type": "access-point", "physical-device": "phy1", "ssid": "Visitors",
			"mode": "n", "channel": "6", "address": "192.168.90.1/24", "isolate-stations": set, "max-stations": "30",
			"security": map[string]any{
				"wpa":             map[string]any{"mode": "wpa2", "password": "mock-password"},
				"station-address": map[string]any{"deny": map[string]any{"mac": "52:54:00:90:00:66"}},
			},
		},
		"wlan2": map[string]any{
			"description": "Camping site", "type": "station", "physical-device": "phy2", "ssid": "Camping", "address": "dhcp",
			"dhcp-options": map[string]any{"no-default-route": set},
			"security":     map[string]any{"wpa": map[string]any{"mode": "wpa2", "password": "mock-password"}},
		},
	}
	at(interfaces, "bridge", "br0", "member", "interface")["wlan0"] = map[string]any{"native-vlan": "1"}

	interfaces["wwan"] = map[string]any{
		"wwan0": map[string]any{
			"description": "LTE as a backup", "apn": "internet.example", "address": "dhcp",
			"authentication": map[string]any{"username": "mobile", "password": "mock-password"},
			"dhcp-options":   map[string]any{"default-route-distance": "230"},
		},
	}
	interfaces["sstpc"] = map[string]any{
		"sstpc0": map[string]any{
			"description": "Tax consultant", "server": "vpn.example.net",
			"ssl":            map[string]any{"ca-certificate": "example-root"},
			"authentication": map[string]any{"username": "example-ltd", "password": "mock-password"},
		},
		"sstpc1": map[string]any{
			"description": "Old office", "server": "198.51.100.90", "port": "8443",
			"ssl":            map[string]any{"ca-certificate": "example-old"},
			"authentication": map[string]any{"username": "router", "password": "mock-password"},
		},
	}
	at(interfaces, "ethernet", "eth9")["eapol"] = map[string]any{"certificate": "openconnect", "ca-certificate": "example-root"}

	fake.ShowOutputs["interfaces wwan wwan0 signal"] = "Access technology:  lte\nSignal quality:     67%\n" +
		"Operator:           Example Mobile\nRegistration:       home\nPacket service:     attached\nState:              connected\n"
	stations := func(rows ...[]string) string {
		return formatTabulateTable([]string{"Station", "Signal", "RX bytes", "RX packets", "TX bytes", "TX packets"}, rows) + "\n"
	}
	bytes := func(start, perSecond float64) string {
		return fmt.Sprint(int64(start + perSecond*elapsed().Seconds()))
	}
	fake.ShowFuncs["interfaces wireless wlan0 stations"] = func() string {
		return stations(
			[]string{"52:54:00:70:00:11", "-48", bytes(182.4e6, 900), "201443", bytes(2.1e9, 12000), "1610331"},
			[]string{"52:54:00:70:00:12", "-71", bytes(9.2e6, 40), "30118", bytes(44.8e6, 200), "51200"},
		)
	}
	fake.ShowFuncs["interfaces wireless wlan1 stations"] = func() string {
		return stations([]string{"52:54:00:90:00:21", "-79", bytes(1.2e6, 10), "4021", bytes(8.1e6, 60), "9120"})
	}

	boot := time.Now().UTC().Add(-uptimeAtStart)
	for name, ups := range map[string]int{"wlan0": 1, "wlan1": 1, "wlan2": 0, "wwan0": 3, "sstpc0": 1, "sstpc1": 0} {
		fake.ShowOutputs["bridge "+name+" detail"] = linkChanges(name, ups, boot, 0, time.Time{})
	}
}

// wirelessOutput is their live state. sstpc1 isn't connected, so its interface
// doesn't exist.
func wirelessOutput(elapsed time.Duration) []map[string]any {
	t := elapsed.Seconds()
	out := []map[string]any{}
	for _, i := range []struct {
		name, alias, state, mac, address string
		length, mtu                      int
		rx, tx                           float64
	}{
		{"wlan0", "Lab", "UP", "52:54:00:70:00:01", "", 0, 1500, 191.6e6 + 940*t, 2.15e9 + 12200*t},
		{"wlan1", "Visitors", "UP", "52:54:00:70:00:02", "192.168.90.1", 24, 1500, 1.2e6 + 10*t, 8.1e6 + 60*t},
		{"wlan2", "Camping site", "DORMANT", "52:54:00:70:00:03", "", 0, 1500, 0, 0},
		{"wwan0", "LTE as a backup", "UNKNOWN", "", "10.142.7.31", 30, 1430, 48211 + 9*t, 39104 + 9*t},
		{"sstpc0", "Tax consultant", "UNKNOWN", "", "10.98.0.10", 32, 1452, 5.1e6 + 30*t, 2.2e6 + 12*t},
	} {
		addresses := []map[string]any{}
		if i.address != "" {
			addresses = append(addresses, map[string]any{"family": "inet", "local": i.address, "prefixlen": i.length, "scope": "global"})
		}
		iface := map[string]any{
			"ifname": i.name, "mtu": i.mtu, "operstate": i.state, "ifalias": i.alias, "address": i.mac,
			"flags": []string{"BROADCAST", "MULTICAST", "UP"}, "addr_info": addresses,
			"stats64": map[string]any{
				"rx": map[string]any{"bytes": int64(i.rx), "errors": 0, "dropped": 0},
				"tx": map[string]any{"bytes": int64(i.tx), "errors": 0, "dropped": 0},
			},
		}
		if i.name == "wlan0" {
			iface["master"], iface["linkinfo"] = "br0", bridgePort("forwarding")
		}
		out = append(out, iface)
	}
	return out
}
