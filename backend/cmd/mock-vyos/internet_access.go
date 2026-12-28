package main

import (
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// prefixDelegationConfig asks the provider for a prefix, for two of the
// networks.
func prefixDelegationConfig() map[string]any {
	return map[string]any{"pd": map[string]any{"0": map[string]any{
		"length": "56",
		"interface": map[string]any{
			"eth1":     map[string]any{"sla-id": "0", "address": "1"},
			"bond0.30": map[string]any{"sla-id": "30", "address": "1"},
		},
	}}}
}

// pppoeConfig has a backup connection that works, and one that doesn't.
func pppoeConfig() map[string]any {
	return map[string]any{
		"pppoe0": map[string]any{
			"description":            "DSL as a backup",
			"source-interface":       "eth0.7",
			"authentication":         map[string]any{"username": "customer-4711@dsl.example", "password": "mock-password"},
			"default-route-distance": "220",
			"no-peer-dns":            map[string]any{},
			"ip":                     map[string]any{"adjust-mss": "clamp-mss-to-pmtu"},
		},
		"pppoe1": map[string]any{
			"description":      "Old connection",
			"source-interface": "eth5",
			"authentication":   map[string]any{"username": "old@dsl.example", "password": "mock-password"},
			"no-default-route": map[string]any{},
		},
	}
}

// addInternetAccess adds what the providers gave the router. pppoe1 isn't
// connected, so its interface doesn't exist.
func addInternetAccess(interfaces []map[string]any, elapsed time.Duration) []map[string]any {
	address := func(family, local string, length int, more map[string]any) map[string]any {
		out := map[string]any{"family": family, "local": local, "prefixlen": length, "scope": "global"}
		for key, value := range more {
			out[key] = value
		}
		return out
	}
	fromProvider := map[string]map[string]any{
		"eth0": address("inet6", "2001:db8:50::5054:ff:feaa:bbcc", 64, map[string]any{
			"dynamic": true, "valid_life_time": 2592000 - int(elapsed.Seconds())%600,
		}),
		"eth1":     address("inet6", "2001:db8:5a00::1", 64, nil),
		"bond0.30": address("inet6", "2001:db8:5a00:1e::1", 64, nil),
	}
	for _, iface := range interfaces {
		if added, ok := fromProvider[iface["ifname"].(string)]; ok {
			iface["addr_info"] = append(iface["addr_info"].([]map[string]any), added)
		}
	}
	t := elapsed.Seconds()
	stats := map[string]any{
		"rx": map[string]any{"bytes": int64(48211 + 9*t), "errors": 0, "dropped": 0},
		"tx": map[string]any{"bytes": int64(39104 + 9*t), "errors": 0, "dropped": 0},
	}
	return append(interfaces,
		map[string]any{
			"ifname": "eth0.7", "mtu": 1500, "operstate": "UP", "address": "52:54:00:aa:bb:cc", "ifalias": "DSL modem",
			"flags": []string{"BROADCAST", "MULTICAST", "UP", "LOWER_UP"}, "addr_info": []map[string]any{}, "stats64": stats,
		},
		map[string]any{
			"ifname": "pppoe0", "mtu": 1492, "operstate": "UNKNOWN", "ifalias": "DSL as a backup",
			"flags":     []string{"POINTOPOINT", "MULTICAST", "NOARP", "UP", "LOWER_UP"},
			"addr_info": []map[string]any{address("inet", "198.51.100.77", 32, map[string]any{"address": "198.51.100.1"})},
			"stats64":   stats,
		})
}

func seedInternetAccess(fake *testutil.FakeVyOS) {
	boot := time.Now().UTC().Add(-uptimeAtStart)
	connected := time.Now().UTC().Add(-31 * time.Hour)
	fake.ShowOutputs["bridge eth0.7 detail"] = linkChanges("eth0.7", 1, boot, 0, time.Time{})
	fake.ShowOutputs["bridge pppoe0 detail"] = linkChanges("pppoe0", 1, connected, 1, connected)
}
