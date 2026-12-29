package main

import (
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// addVirtualInterfaces adds tunnels, and dummy and loopback interfaces: IPv6
// from a tunnel broker, a branch office, and a tunnel that nobody needs now.
func addVirtualInterfaces(interfaces map[string]any) {
	interfaces["tunnel"] = map[string]any{
		"tun0": map[string]any{
			"description":    "IPv6 from a tunnel broker",
			"encapsulation":  "sit",
			"source-address": "203.0.113.50",
			"remote":         "198.51.100.200",
			"address":        "2001:db8:66::2/64",
			"mtu":            "1480",
		},
		"tun1": map[string]any{
			"description":      "Branch office Bonn",
			"encapsulation":    "gre",
			"source-address":   "203.0.113.50",
			"remote":           "198.51.100.61",
			"address":          "10.40.255.1/30",
			"enable-multicast": map[string]any{},
			"parameters":       map[string]any{"ip": map[string]any{"key": "61"}},
			"ip":               map[string]any{"adjust-mss": "clamp-mss-to-pmtu"},
		},
		"tun2": map[string]any{
			"description":    "Old lab",
			"encapsulation":  "gretap",
			"source-address": "203.0.113.50",
			"remote":         "198.51.100.62",
			"disable":        map[string]any{},
		},
	}
	interfaces["dummy"] = map[string]any{
		"dum0": map[string]any{"description": "Address for monitoring", "address": []any{"10.255.255.1/32", "fd00:1234:5678:ff::1/128"}},
	}
	interfaces["loopback"] = map[string]any{"lo": map[string]any{"address": "10.255.255.254/32"}}
	interfaces["vti"].(map[string]any)["vti1"] = map[string]any{"description": "For a new branch", "address": "10.255.0.5/30"}
}

// virtualInterfacesOutput is their live state. The VTIs are down, like the
// tunnel to the data center.
func virtualInterfacesOutput(elapsed time.Duration) []map[string]any {
	type address struct {
		family, local string
		length        int
	}
	up := []string{"NOARP", "UP", "LOWER_UP"}
	t := elapsed.Seconds()
	out := []map[string]any{}
	for _, i := range []struct {
		name, alias, state string
		mtu                int
		flags              []string
		addresses          []address
		rx, tx             float64
	}{
		{"tun0", "IPv6 from a tunnel broker", "UNKNOWN", 1480, up, []address{{"inet6", "2001:db8:66::2", 64}}, 7.4e9 + 5200*t, 1.1e9 + 900*t},
		{"tun1", "Branch office Bonn", "UNKNOWN", 1476, up, []address{{"inet", "10.40.255.1", 30}}, 2.3e9 + 800*t, 3.8e9 + 2100*t},
		{"tun2", "Old lab", "DOWN", 1476, []string{"BROADCAST"}, nil, 0, 0},
		{"tun10", "Field sites (DMVPN)", "UNKNOWN", 1472, up, []address{{"inet", "10.99.0.1", 32}}, 412e6 + 300*t, 655e6 + 700*t},
		{"tun11", "Partner network (DMVPN)", "UNKNOWN", 1472, up, []address{{"inet", "10.98.4.12", 32}}, 0, 48e3 + 9*t},
		{"dum0", "Address for monitoring", "UNKNOWN", 1500, up, []address{{"inet", "10.255.255.1", 32}, {"inet6", "fd00:1234:5678:ff::1", 128}}, 0, 48e3},
		{"vti0", "Datacenter", "DOWN", 1500, []string{"NOARP"}, []address{{"inet", "10.255.0.1", 30}}, 0, 0},
		{"vti1", "For a new branch", "DOWN", 1500, []string{"NOARP"}, []address{{"inet", "10.255.0.5", 30}}, 0, 0},
		{"vtun0", "Employees", "UNKNOWN", 1500, up, []address{{"inet", "10.70.0.1", 24}}, 774e6 + 92e3*t, 422e6 + 55e3*t},
		{"vtun1", "Customer Miller", "UNKNOWN", 1500, up, []address{{"inet", "172.31.4.18", 24}}, 58e6 + 400*t, 9.1e6 + 300*t},
		{"vtun2", "Customer Schulz", "DOWN", 1500, []string{"NOARP", "UP"}, nil, 0, 0},
		{"vtun3", "Branch office Essen", "UNKNOWN", 1500, up, []address{{"inet", "10.70.255.1", 32}}, 1.4e9 + 900*t, 2.2e9 + 1100*t},
	} {
		addresses := []map[string]any{}
		for _, a := range i.addresses {
			addresses = append(addresses, map[string]any{"family": a.family, "local": a.local, "prefixlen": a.length, "scope": "global"})
		}
		out = append(out, map[string]any{
			"ifname": i.name, "mtu": i.mtu, "operstate": i.state, "ifalias": i.alias, "flags": i.flags, "addr_info": addresses,
			"stats64": map[string]any{
				"rx": map[string]any{"bytes": int64(i.rx), "errors": 0, "dropped": 0},
				"tx": map[string]any{"bytes": int64(i.tx), "errors": 0, "dropped": 0},
			},
		})
	}
	return out
}

// seedTunnels sends the networks of the branch office through its tunnel.
func seedTunnels(fake *testutil.FakeVyOS) {
	addVirtualInterfaces(fake.Config["interfaces"].(map[string]any))
	routes := fake.Config["protocols"].(map[string]any)["static"].(map[string]any)["route"].(map[string]any)
	routes["10.40.0.0/16"] = map[string]any{"interface": map[string]any{"tun1": map[string]any{}}}

	boot := time.Now().UTC().Add(-uptimeAtStart)
	for _, name := range []string{"tun0", "tun1", "dum0"} {
		fake.ShowOutputs["bridge "+name+" detail"] = linkChanges(name, 1, boot, 0, time.Time{})
	}
	for _, name := range []string{"tun2", "vti0", "vti1"} {
		fake.ShowOutputs["bridge "+name+" detail"] = linkChanges(name, 0, time.Time{}, 0, time.Time{})
	}
}
