package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedProviderServices has the servers and the NAT of a small provider: a PPPoE
// server for homes, an IPoE server for a dormitory, and CGNAT for both.
func seedProviderServices(fake *testutil.FakeVyOS) {
	const mockSecret = "not a real secret"
	set := map[string]any{}
	pool := func(ranges string) map[string]any { return map[string]any{"range": ranges} }

	service := at(fake.Config, "service")
	service["pppoe-server"] = map[string]any{
		"description":         "Homes",
		"access-concentrator": "edge-router1",
		"interface": map[string]any{
			"bond0": map[string]any{"vlan": []any{"1000-1199", "1300"}},
		},
		"gateway-address": "100.64.0.1",
		"name-server":     []any{"192.168.1.1", "9.9.9.9"},
		"default-pool":    "homes",
		"client-ip-pool":  map[string]any{"homes": pool("100.64.0.0/24")},
		"client-ipv6-pool": map[string]any{"homes6": map[string]any{
			"prefix":   map[string]any{"2001:db8:640::/48": map[string]any{"mask": "64"}},
			"delegate": map[string]any{"2001:db8:6400::/40": map[string]any{"delegation-prefix": "56"}},
		}},
		"default-ipv6-pool": "homes6",
		"ppp-options":       map[string]any{"ipv6": "allow"},
		"pado-delay":        map[string]any{"100": set, "500": map[string]any{"sessions": "100"}},
		"session-control":   "deny",
		"authentication": map[string]any{
			"local-users": map[string]any{"username": map[string]any{
				"mueller@homes": map[string]any{
					"password":   mockSecret,
					"static-ip":  "100.64.0.20",
					"rate-limit": map[string]any{"upload": "40000", "download": "100000"},
				},
				"schmidt@homes": map[string]any{"password": mockSecret},
				"weber@homes":   map[string]any{"password": mockSecret, "disable": set},
			}},
		},
	}
	service["ipoe-server"] = map[string]any{
		"description": "Dormitory",
		"interface": map[string]any{
			"bond0": map[string]any{"vlan": "2010-2099", "network": "vlan"},
			"eth6":  map[string]any{"client-subnet": "100.64.2.0/24"},
		},
		"gateway-address": "100.64.1.1/24",
		"name-server":     "192.168.1.1",
		"default-pool":    "rooms",
		"client-ip-pool":  map[string]any{"rooms": pool("100.64.1.0/24")},
		"authentication": map[string]any{"interface": map[string]any{
			"bond0": map[string]any{"mac": map[string]any{
				"02:00:00:00:10:01": map[string]any{"vlan": "2010"},
				"02:00:00:00:11:01": map[string]any{
					"vlan":       "2011",
					"ip-address": "100.64.1.11",
					"rate-limit": map[string]any{"upload": "20000", "download": "50000"},
				},
			}},
			"eth6": map[string]any{"mac": map[string]any{"02:00:00:00:50:01": set}},
		}},
	}

	at(fake.Config, "nat")["cgnat"] = map[string]any{
		"log-allocation": set,
		"pool": map[string]any{
			"internal": map[string]any{
				"homes":     pool("100.64.0.0/24"),
				"dormitory": map[string]any{"range": []any{"100.64.1.0/24", "100.64.2.0/24"}},
			},
			"external": map[string]any{
				"homes": map[string]any{"range": map[string]any{"198.51.100.64/29": set}},
				"dormitory": map[string]any{
					"range": map[string]any{
						"198.51.100.72/30":            map[string]any{"seq": "10"},
						"198.51.100.80-198.51.100.81": map[string]any{"seq": "20"},
					},
					"per-user-limit": map[string]any{"port": "500"},
				},
			},
		},
		"rule": map[string]any{
			"10": map[string]any{
				"source":      map[string]any{"pool": "homes"},
				"translation": map[string]any{"pool": "homes"},
			},
			"20": map[string]any{
				"source":      map[string]any{"pool": "dormitory"},
				"translation": map[string]any{"pool": "dormitory"},
			},
		},
	}

	fake.ShowOutputs["pppoe-server sessions"] = accelSessions(
		[]string{"ppp0", "mueller@homes", "100.64.0.20", "2001:db8:640::1/64", "2001:db8:6400::/56", "02:00:00:00:01:20", "100000/40000", "active", "2.11:04:51", "1.9 GiB", "24.6 GiB"},
		[]string{"ppp1", "schmidt@homes", "100.64.0.2", "2001:db8:640:1::1/64", "", "02:00:00:00:01:31", "", "active", "07:41:12", "88.2 MiB", "1.3 GiB"},
	)
	fake.ShowOutputs["ipoe-server sessions"] = accelTable(
		[]string{"ifname", "username", "calling-sid", "ip", "ip6", "ip6-dp", "rate-limit", "type", "comp", "state", "uptime"},
		[]string{"bond0.2010", "bond0.2010", "02:00:00:00:10:01", "100.64.1.2", "", "", "", "ipoe", "", "active", "11:20:07"},
		[]string{"ipoe0", "eth6", "02:00:00:00:50:01", "100.64.2.2", "", "", "", "ipoe", "", "active", "00:18:33"},
	)
}
