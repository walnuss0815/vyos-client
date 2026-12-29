package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedFirewallChains adds raw and bridge rulesets and a flowtable.
func seedFirewallChains(fake *testutil.FakeVyOS) {
	set := map[string]any{}

	at(fake.Config, "firewall")["flowtable"] = map[string]any{
		"FAST": map[string]any{
			"description": "Internet access of the LAN",
			"interface":   []any{"eth0", "eth1"},
		},
	}
	at(fake.Config, "firewall", "ipv4", "forward", "filter", "rule")["5"] = map[string]any{
		"action":         "offload",
		"offload-target": "FAST",
		"description":    "Known connections take the fast path",
		"state":          []any{"established", "related"},
	}

	at(fake.Config, "firewall", "ipv4")["prerouting"] = map[string]any{"raw": map[string]any{
		"description": "Before connection tracking",
		"rule": map[string]any{
			"10": map[string]any{
				"action":            "drop",
				"description":       "Forged addresses of the branch offices",
				"inbound-interface": map[string]any{"name": "eth0"},
				"source":            map[string]any{"group": map[string]any{"network-group": "BRANCH-OFFICES"}},
			},
			"20": map[string]any{
				"action":      "notrack",
				"description": "Many short DNS queries",
				"protocol":    "udp",
				"destination": map[string]any{"port": "53"},
			},
		},
	}}
	at(fake.Config, "firewall", "ipv6")["prerouting"] = map[string]any{"raw": map[string]any{
		"rule": map[string]any{
			"10": map[string]any{
				"action":      "drop",
				"description": "NAT64 not into the own networks",
				"destination": map[string]any{"address": "64:ff9b::192.168.0.0/112"},
			},
		},
	}}

	at(fake.Config, "firewall")["bridge"] = map[string]any{
		"forward": map[string]any{"filter": map[string]any{
			"description": "Between the ports of the switch",
			"rule": map[string]any{
				"10": map[string]any{
					"action":        "drop",
					"description":   "No IPv6 for the cameras",
					"ethernet-type": "802.1q",
					"vlan":          map[string]any{"id": "30", "ethernet-type": "ipv6"},
				},
				"20": map[string]any{
					"action":            "jump",
					"jump-target":       "CAMERAS",
					"description":       "What the cameras may do",
					"inbound-interface": map[string]any{"name": "eth3"},
				},
				"30": map[string]any{
					"action":      "drop",
					"description": "Only known devices reach the servers",
					"source":      map[string]any{"group": map[string]any{"mac-group": "!KIDS"}},
					"destination": map[string]any{"group": map[string]any{"ipv4-address-group": "MOCK-SERVERS"}},
					"log":         set,
				},
			},
		}},
		"name": map[string]any{
			"CAMERAS": map[string]any{
				"description":    "From the cameras to other ports",
				"default-action": "drop",
				"rule": map[string]any{
					"10": map[string]any{"action": "accept", "ethernet-type": "arp", "description": "Finding other devices"},
					"20": map[string]any{
						"action":      "accept",
						"description": "Video to the recorder",
						"protocol":    "tcp",
						"destination": map[string]any{"address": "192.168.1.20", "port": "554"},
					},
				},
			},
		},
	}
}
