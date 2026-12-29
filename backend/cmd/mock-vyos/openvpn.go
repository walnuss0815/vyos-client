package main

import (
	"fmt"
	"strings"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// openVPNConfig has a server for employees, a connection to a customer that
// works and one that doesn't, and an old tunnel to another office.
func openVPNConfig() map[string]any {
	set := map[string]any{}
	return map[string]any{
		"vtun0": map[string]any{
			"description": "Employees",
			"mode":        "server",
			"local-port":  "1194",
			"tls":         map[string]any{"certificate": "openconnect", "ca-certificate": "example-root", "crypt-key": "employees"},
			"keep-alive":  map[string]any{"failure-count": "6"},
			"server": map[string]any{
				"subnet":         "10.70.0.0/24",
				"client-ip-pool": map[string]any{"start": "10.70.0.100", "stop": "10.70.0.199"},
				"name-server":    "10.70.0.1",
				"domain-name":    "home.example.com",
				"push-route":     map[string]any{"192.168.1.0/24": set, "192.168.20.0/24": set},
				"client": map[string]any{
					"alice-laptop":  map[string]any{"ip": "10.70.0.10"},
					"router-dora":   map[string]any{"ip": "10.70.0.20", "subnet": "10.60.0.0/16", "push-route": "192.168.30.0/24"},
					"former-intern": map[string]any{"disable": set},
				},
			},
		},
		"vtun1": map[string]any{
			"description":    "Customer Miller",
			"mode":           "client",
			"remote-host":    "vpn.miller.example",
			"tls":            map[string]any{"ca-certificate": "example-root"},
			"authentication": map[string]any{"username": "mock-user", "password": "mock-password"},
			"openvpn-option": "route-nopull",
		},
		"vtun2": map[string]any{
			"description": "Customer Schulz",
			"mode":        "client",
			"protocol":    "tcp-active",
			"remote-host": "203.0.113.200",
			"remote-port": "443",
			"tls":         map[string]any{"ca-certificate": "example-root", "certificate": "openconnect"},
		},
		"vtun3": map[string]any{
			"description":       "Branch office Essen",
			"mode":              "site-to-site",
			"local-port":        "1200",
			"remote-host":       "essen.example.com",
			"remote-port":       "1200",
			"local-address":     map[string]any{"10.70.255.1": set},
			"remote-address":    "10.70.255.2",
			"shared-secret-key": "essen",
			"encryption":        map[string]any{"cipher": "aes256"},
			"hash":              "sha256",
		},
	}
}

// seedOpenVPN fits openVPNConfig: two of the clients with settings are
// connected, and one without. Their traffic grows.
func seedOpenVPN(fake *testutil.FakeVyOS, elapsed func() time.Duration) {
	fake.Config["interfaces"].(map[string]any)["openvpn"] = openVPNConfig()
	key := func(digit string) map[string]any { return map[string]any{"key": strings.Repeat(digit, 512)} }
	fake.Config["pki"].(map[string]any)["openvpn"] = map[string]any{
		"shared-secret": map[string]any{"employees": key("a"), "essen": key("b")},
	}
	routes := fake.Config["protocols"].(map[string]any)["static"].(map[string]any)["route"].(map[string]any)
	routes["10.60.0.0/16"] = map[string]any{"interface": map[string]any{"vtun0": map[string]any{}}}

	start := time.Now().UTC()
	since := func(ago time.Duration) string { return start.Add(-ago).Format(time.DateTime) }
	fake.ShowFuncs["interfaces openvpn server"] = func() string {
		size := func(megabytes, perMinute float64) string {
			return fmt.Sprintf("%.1f MB", megabytes+perMinute*elapsed().Minutes())
		}
		return "\nOpenVPN status on vtun0\n\n" + formatTabulateTable(
			[]string{"Client CN", "Remote Host", "Tunnel IP", "Local Host", "TX bytes", "RX bytes", "Connected Since"},
			[][]string{
				{"alice-laptop", "udp4:192.0.2.61:51022", "10.70.0.10", "N/A", size(318, 2.5), size(41, 0.4), since(3 * time.Hour)},
				{"router-dora", "udp4:192.0.2.17:1194", "10.70.0.20", "N/A", size(92, 0.7), size(730, 5), since(52 * time.Hour)},
				{"bob-phone", "udp4:198.51.100.84:40211", "10.70.0.100", "N/A", size(12, 0.1), size(3, 0.1), since(17 * time.Minute)},
			},
		) + "\n\n"
	}

	boot := start.Add(-uptimeAtStart)
	for name, ups := range map[string]int{"vtun0": 1, "vtun1": 3, "vtun2": 0, "vtun3": 1} {
		fake.ShowOutputs["bridge "+name+" detail"] = linkChanges(name, ups, boot, 0, time.Time{})
	}
}
