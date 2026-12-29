package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedIPv6NAT adds NAT66 for a guest network and a server behind another
// prefix, and NAT64 for devices that only have IPv6.
func seedIPv6NAT(fake *testutil.FakeVyOS) {
	set := map[string]any{}

	fake.Config["nat66"] = map[string]any{
		"source": map[string]any{"rule": map[string]any{
			"10": map[string]any{
				"description":        "Guests share one address",
				"outbound-interface": map[string]any{"name": "eth0"},
				"source":             map[string]any{"prefix": "fd00:1234:50::/64"},
				"translation":        map[string]any{"address": "masquerade"},
			},
			"20": map[string]any{
				"description":        "LAN to the prefix of the second line",
				"outbound-interface": map[string]any{"name": "eth1.90"},
				"source":             map[string]any{"prefix": "fd00:1234:5678::/64"},
				"destination":        map[string]any{"prefix": "!fd00::/8"},
				"translation":        map[string]any{"address": "2001:db8:90::/64"},
			},
		}},
		"destination": map[string]any{"rule": map[string]any{
			"10": map[string]any{
				"description":       "Web server",
				"inbound-interface": map[string]any{"name": "eth0"},
				"protocol":          "tcp",
				"destination":       map[string]any{"address": "2001:db8:90::80", "port": "80,443"},
				"translation":       map[string]any{"address": "fd00:1234:5678::10"},
			},
			"20": map[string]any{
				"description": "Old mail server",
				"protocol":    "tcp",
				"destination": map[string]any{"address": "2001:db8:90::25", "port": "25"},
				"translation": map[string]any{"address": "fd00:1234:5678::11"},
				"disable":     set,
			},
		}},
	}
	fake.Config["nat64"] = map[string]any{
		"source": map[string]any{"rule": map[string]any{
			"10": map[string]any{
				"description": "Phones without IPv4",
				"source":      map[string]any{"prefix": "64:ff9b::/96"},
				"translation": map[string]any{"pool": map[string]any{
					"1": map[string]any{"address": "203.0.113.30", "port": "1024-32767"},
					"2": map[string]any{
						"address":     "203.0.113.31",
						"port":        "1024-32767",
						"protocol":    map[string]any{"tcp": set, "udp": set},
						"description": "Reserve",
						"disable":     set,
					},
				}},
			},
		}},
	}

	at(fake.Config, "service", "dns", "forwarding")["dns64-prefix"] = "64:ff9b::/96"

	nat := []string{"Rule", "Packets", "Bytes", "Interface"}
	fake.ShowOutputs["nat66 source statistics"] = formatTabulateTable(nat, [][]string{
		{"10", "20418", "1633440", "eth0"},
		{"20", "0", "0", "eth1.90"},
	})
	fake.ShowOutputs["nat66 destination statistics"] = formatTabulateTable(nat, [][]string{{"10", "731", "58480", "eth0"}})
}
