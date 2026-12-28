package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedPolicyRoutes adds policies that send some devices through a VPN or the
// second provider, and the routing tables for them. Table 120 has no routes.
func seedPolicyRoutes(fake *testutil.FakeVyOS) {
	set := map[string]any{}

	at(fake.Config, "protocols", "static")["table"] = map[string]any{
		"100": map[string]any{
			"description": "VPN",
			"route": map[string]any{"0.0.0.0/0": map[string]any{
				"interface": map[string]any{"wg0": set},
				"blackhole": map[string]any{"distance": "254"},
			}},
			"route6": map[string]any{"::/0": map[string]any{"interface": map[string]any{"wg0": set}}},
		},
		"110": map[string]any{
			"description": "Second-provider",
			"route": map[string]any{
				"0.0.0.0/0": map[string]any{"dhcp-interface": "eth1.90"},
			},
		},
	}

	policy := at(fake.Config, "policy")
	policy["route"] = map[string]any{
		"LAN": map[string]any{
			"description": "Special ways for some devices",
			"interface":   []any{"bond0.20", "br0"},
			"rule": map[string]any{
				"10": map[string]any{
					"description": "Local networks stay reachable",
					"destination": map[string]any{"address": "192.168.0.0/16"},
					"action":      "accept",
				},
				"20": map[string]any{
					"description": "TV through the VPN",
					"source":      map[string]any{"address": "192.168.2.40"},
					"set":         map[string]any{"table": "100"},
				},
				"30": map[string]any{
					"description": "Consoles use the second line",
					"source":      map[string]any{"group": map[string]any{"mac-group": "KIDS"}},
					"set":         map[string]any{"table": "110"},
				},
				"40": map[string]any{
					"description": "Backups at night",
					"protocol":    "tcp",
					"destination": map[string]any{"port": "22,873"},
					"time":        map[string]any{"starttime": "01:00", "stoptime": "05:00"},
					"set":         map[string]any{"table": "120", "dscp": "8"},
				},
				"50": map[string]any{
					"action":      "drop",
					"description": "Old test",
					"protocol":    "udp",
					"log":         set,
					"disable":     set,
				},
			},
		},
		"GUESTS": map[string]any{"description": "Not in use yet"},
	}
	policy["route6"] = map[string]any{
		"LAN": map[string]any{
			"interface": []any{"bond0.20", "br0"},
			"rule": map[string]any{
				"20": map[string]any{
					"description": "TV through the VPN",
					"source":      map[string]any{"address": "fd00:1234:5678::40"},
					"destination": map[string]any{"address": "!fd00:1234:5678::/48"},
					"set":         map[string]any{"table": "100"},
				},
			},
		},
	}
}
