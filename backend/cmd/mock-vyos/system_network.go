package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedSystemNetwork adds connection tracking, the export of flow data and the
// IP options, which are also below System > More.
func seedSystemNetwork(fake *testutil.FakeVyOS) {
	system := at(fake.Config, "system")

	system["conntrack"] = map[string]any{
		"flow-accounting": map[string]any{},
		"modules":         map[string]any{"ftp": map[string]any{}, "pptp": map[string]any{}},
		"ignore": map[string]any{
			"ipv4": map[string]any{"rule": map[string]any{
				"10": map[string]any{
					"description": "Questions to the public DNS server",
					"protocol":    "udp",
					"destination": map[string]any{"address": "203.0.113.53", "port": "53"},
				},
				"20": map[string]any{
					"description": "Its answers",
					"protocol":    "udp",
					"source":      map[string]any{"address": "203.0.113.53", "port": "53"},
				},
			}},
		},
		"timeout": map[string]any{"custom": map[string]any{
			"ipv4": map[string]any{"rule": map[string]any{
				"10": map[string]any{
					"description":       "SIP registrations of the phones",
					"inbound-interface": "eth1",
					"destination":       map[string]any{"port": "5060"},
					"protocol":          map[string]any{"udp": map[string]any{"replied": "600", "unreplied": "60"}},
				},
			}},
		}},
	}

	system["flow-accounting"] = map[string]any{"netflow": map[string]any{
		"interface":      []any{"eth1", "br0"},
		"server":         map[string]any{"192.168.1.10": map[string]any{"port": "9995", "source-address": "192.168.1.1"}},
		"active-timeout": "60",
	}}

	system["ip"] = map[string]any{
		"multipath": map[string]any{"layer4-hashing": map[string]any{}},
		"arp":       map[string]any{"table-size": "16384"},
	}
	system["frr"] = map[string]any{"snmp": map[string]any{"bgpd": map[string]any{}, "ospfd": map[string]any{}}}
}
