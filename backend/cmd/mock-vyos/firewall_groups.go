package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedFirewallGroups adds groups that include others, block lists from the
// internet, rules that fill dynamic groups, and rules that match countries.
func seedFirewallGroups(fake *testutil.FakeVyOS) {
	set := map[string]any{}

	networks := at(fake.Config, "firewall", "group", "network-group")
	networks["HOME"] = map[string]any{"network": "192.168.0.0/16", "description": "All networks at home"}
	networks["TRUSTED-NETS"] = map[string]any{
		"include":     []any{"HOME", "BRANCH-OFFICES"},
		"description": "May manage the router",
	}
	at(fake.Config, "firewall", "group", "port-group")["ADMIN-PORTS"] = map[string]any{
		"port":        []any{"22", "8443"},
		"include":     "WEB-PORTS",
		"description": "SSH and web interfaces",
	}
	at(fake.Config, "firewall", "group")["remote-group"] = map[string]any{
		"BLOCKLIST": map[string]any{
			"url":         "https://lists.example.net/drop.txt",
			"interval":    "12h",
			"description": "Known attackers",
		},
		"PARTNERS": map[string]any{
			"url":         "https://router:mock-list-password@intranet.example.com/partners.txt",
			"description": "Networks of our partners",
		},
	}
	at(fake.Config, "firewall", "group", "dynamic-group", "address-group")["KNOCKED"] = map[string]any{
		"description": "Knocked on port 7001",
	}

	input := at(fake.Config, "firewall", "ipv4", "input", "filter", "rule")
	input["5"] = map[string]any{
		"action":      "drop",
		"description": "Port scanners, for an hour",
		"source":      map[string]any{"group": map[string]any{"dynamic-address-group": "SCANNERS"}},
	}
	input["60"] = map[string]any{
		"action":      "drop",
		"description": "Remember who knocks",
		"protocol":    "tcp",
		"destination": map[string]any{"port": "7001"},
		"add-address-to-group": map[string]any{
			"source-address": map[string]any{"address-group": "KNOCKED", "timeout": "30s"},
		},
	}
	input["70"] = map[string]any{
		"action":      "accept",
		"description": "SSH after knocking",
		"protocol":    "tcp",
		"source":      map[string]any{"group": map[string]any{"dynamic-address-group": "KNOCKED"}},
		"destination": map[string]any{"port": "22"},
	}

	wan := at(fake.Config, "firewall", "ipv4", "name", "WAN-LAN-v4", "rule")
	wan["5"] = map[string]any{
		"action":      "drop",
		"description": "Known attackers",
		"source":      map[string]any{"group": map[string]any{"remote-group": "BLOCKLIST"}},
	}
	wan["7"] = map[string]any{
		"action":      "drop",
		"description": "The shop only sells nearby",
		"protocol":    "tcp",
		"source": map[string]any{"geoip": map[string]any{
			"country-code":  []any{"at", "ch", "de", "li"},
			"inverse-match": set,
		}},
		"destination": map[string]any{"port": "443"},
	}
	at(fake.Config, "firewall", "ipv6", "name", "WAN-LAN-v6", "rule")["5"] = map[string]any{
		"action":      "drop",
		"description": "A provider with many scanners",
		"source":      map[string]any{"geoip": map[string]any{"asn": []any{"64496", "64511"}}},
	}

	at(fake.Config, "policy", "route", "LAN", "rule")["35"] = map[string]any{
		"description": "British television",
		"destination": map[string]any{"geoip": map[string]any{"country-code": "gb"}},
		"set":         map[string]any{"table": "100"},
	}

	fake.ShowOutputs["file /var/cache/vyos"] = "########## DIRECTORY LISTING ##########\nPath:\t /var/cache/vyos\ntotal 90M\n" +
		"-rw-r--r-- 1 root 90M Dec 28 04:30 geoip-lookup.db\n"
}
