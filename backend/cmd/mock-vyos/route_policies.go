package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedRoutePolicies adds access lists, and route maps with the rarer
// conditions and changes.
func seedRoutePolicies(fake *testutil.FakeVyOS) {
	set := map[string]any{}
	policy := at(fake.Config, "policy")

	policy["access-list"] = map[string]any{
		"10": map[string]any{
			"description": "Networks that OSPF announces",
			"rule": map[string]any{
				"10": map[string]any{
					"action":      "deny",
					"description": "Guests",
					"source":      map[string]any{"network": "192.168.50.0", "inverse-mask": "0.0.0.255"},
				},
				"20": map[string]any{
					"action": "permit",
					"source": map[string]any{"network": "192.168.0.0", "inverse-mask": "0.0.255.255"},
				},
				"30": map[string]any{"action": "permit", "source": map[string]any{"host": "10.255.0.1"}},
			},
		},
		"110": map[string]any{
			"description": "Whole sites, without their parts",
			"rule": map[string]any{
				"10": map[string]any{
					"action":      "permit",
					"source":      map[string]any{"network": "10.0.0.0", "inverse-mask": "0.255.255.255"},
					"destination": map[string]any{"host": "255.255.0.0"},
				},
				"20": map[string]any{
					"action":      "permit",
					"source":      map[string]any{"any": set},
					"destination": map[string]any{"network": "255.0.0.0", "inverse-mask": "0.255.0.0"},
				},
			},
		},
	}
	policy["access-list6"] = map[string]any{
		"SITES-V6": map[string]any{
			"rule": map[string]any{
				"10": map[string]any{
					"action": "deny",
					"source": map[string]any{"network": "fd00:1234:5678:50::/64", "exact-match": set},
				},
				"20": map[string]any{"action": "permit", "source": map[string]any{"network": "fd00:1234:5678::/48"}},
			},
		},
	}
	policy["extcommunity-list"] = map[string]any{
		"SITE-VPN": map[string]any{
			"rule": map[string]any{"10": map[string]any{"action": "permit", "regex": "rt 64500:100"}},
		},
	}

	at(policy, "route-map")["SITES"] = map[string]any{
		"description": "Between our own sites",
		"rule": map[string]any{
			"10": map[string]any{
				"action":      "deny",
				"description": "Announced by the wrong AS",
				"match":       map[string]any{"rpki": "invalid"},
			},
			"20": map[string]any{
				"action":      "permit",
				"description": "Mark the main sites",
				"match":       map[string]any{"ip": map[string]any{"address": map[string]any{"access-list": "110"}}},
				"set": map[string]any{
					"large-community": map[string]any{"add": []any{"64500:1:10", "64500:1:20"}},
					"extcommunity":    map[string]any{"rt": "64500:100"},
				},
				"on-match": map[string]any{"goto": "40"},
			},
			"30": map[string]any{
				"action": "deny",
				"match": map[string]any{
					"ip": map[string]any{"nexthop": map[string]any{"type": "blackhole"}},
				},
			},
			"40": map[string]any{
				"action": "permit",
				"call":   "PROVIDER-OUT",
				"set": map[string]any{
					"ip-next-hop":   "peer-address",
					"metric-type":   "type-1",
					"ipv6-next-hop": map[string]any{"prefer-global": set},
				},
			},
		},
	}
}
