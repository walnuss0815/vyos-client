package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedFirewallRules adds rules that match more than addresses and ports, and
// options for all rules.
func seedFirewallRules(fake *testutil.FakeVyOS) {
	set := map[string]any{}

	at(fake.Config, "firewall", "group", "mac-group")["KIDS"] = map[string]any{
		"description": "Tablets and consoles",
		"mac-address": []any{"52:54:00:aa:00:01", "52:54:00:aa:00:02"},
	}

	at(fake.Config, "firewall", "ipv4")["forward"] = map[string]any{"filter": map[string]any{
		"description": "What passes through the router",
		"rule": map[string]any{
			"10": map[string]any{
				"action":             "continue",
				"description":        "Smaller TCP segments for the uplink",
				"protocol":           "tcp",
				"outbound-interface": map[string]any{"name": "eth0"},
				"tcp":                map[string]any{"flags": map[string]any{"syn": set, "not": map[string]any{"ack": set}}},
				"set":                map[string]any{"tcp-mss": "1360"},
			},
			"20": map[string]any{
				"action":      "drop",
				"description": "No internet for the kids at night",
				"source":      map[string]any{"group": map[string]any{"mac-group": "KIDS"}},
				"time": map[string]any{
					"weekdays":  "Sunday,Monday,Tuesday,Wednesday,Thursday",
					"starttime": "21:00",
				},
			},
			"30": map[string]any{
				"action":            "drop",
				"description":       "Slow down password guessing",
				"protocol":          "tcp",
				"state":             "new",
				"inbound-interface": map[string]any{"name": "eth0"},
				"destination":       map[string]any{"port": "22"},
				"recent":            map[string]any{"count": "4", "time": "minute"},
				"log":               set,
				"log-options":       map[string]any{"level": "info"},
			},
			"40": map[string]any{
				"action":      "continue",
				"description": "Recognize calls for QoS",
				"protocol":    "udp",
				"dscp":        "46",
				"set":         map[string]any{"mark": "10"},
			},
			"50": map[string]any{
				"action":            "accept",
				"description":       "Branch offices, only encrypted",
				"inbound-interface": map[string]any{"group": "!TRUSTED"},
				"source":            map[string]any{"group": map[string]any{"network-group": "BRANCH-OFFICES"}},
				"ipsec":             map[string]any{"match-ipsec-in": set},
			},
		},
	}}

	at(fake.Config, "firewall", "ipv4", "input", "filter", "rule")["50"] = map[string]any{
		"action":      "accept",
		"description": "Monitoring of the provider",
		"protocol":    "tcp",
		"source":      map[string]any{"fqdn": "monitoring.example.net"},
		"destination": map[string]any{"port": "9100"},
		"disable":     set,
	}

	at(fake.Config, "firewall", "ipv4", "name", "WAN-LAN-v4")["default-log"] = set

	options := at(fake.Config, "firewall", "global-options")
	options["send-redirects"] = "disable"
	options["timeout"] = map[string]any{"tcp": map[string]any{"established": "86400"}}
	at(options, "state-policy", "invalid")["log"] = set
}
