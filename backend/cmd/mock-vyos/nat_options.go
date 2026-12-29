package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedNATOptions adds NAT rules with load balancing, a redirect, a range of
// addresses and the rarer conditions.
func seedNATOptions(fake *testutil.FakeVyOS) {
	set := map[string]any{}

	source := at(fake.Config, "nat", "source", "rule")
	source["40"] = map[string]any{
		"description":        "Phones keep their address",
		"outbound-interface": map[string]any{"name": "eth0"},
		"source":             map[string]any{"address": "192.168.60.0/24"},
		"translation": map[string]any{
			"address": "203.0.113.40-203.0.113.43",
			"options": map[string]any{"address-mapping": "persistent"},
		},
	}
	source["50"] = map[string]any{
		"description":        "Tablets of the kids to the shop",
		"outbound-interface": map[string]any{"name": "eth0"},
		"source":             map[string]any{"group": map[string]any{"mac-group": "KIDS"}},
		"destination":        map[string]any{"fqdn": "shop.example.com"},
		"translation":        map[string]any{"address": "masquerade", "options": map[string]any{"port-mapping": "random"}},
		"log":                set,
	}

	destination := at(fake.Config, "nat", "destination", "rule")
	destination["30"] = map[string]any{
		"description":       "Game servers",
		"inbound-interface": map[string]any{"name": "eth0"},
		"protocol":          "udp",
		"destination":       map[string]any{"address": "203.0.113.10", "port": "27015"},
		"load-balance": map[string]any{
			"hash": "source-address",
			"backend": map[string]any{
				"192.168.1.21": map[string]any{"weight": "50"},
				"192.168.1.22": map[string]any{"weight": "30"},
				"192.168.1.23": map[string]any{"weight": "20"},
			},
		},
	}
	destination["40"] = map[string]any{
		"description":       "All DNS queries to this router",
		"inbound-interface": map[string]any{"group": "TRUSTED"},
		"packet-type":       "host",
		"protocol":          "tcp_udp",
		"destination":       map[string]any{"port": "53"},
		"translation":       map[string]any{"redirect": map[string]any{"port": "53"}},
	}
}
