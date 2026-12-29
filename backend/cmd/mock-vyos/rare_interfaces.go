package main

import (
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// addRareInterfaces adds the types of interfaces that few routers have: networks
// of other sites, two encrypted cables, a second address from the provider, a
// cable to the VRF of the cameras, and shaping of the second provider's
// downloads. The VLANs in VLAN 100 of bond0 belong to customers.
func addRareInterfaces(config map[string]any) {
	set := map[string]any{}
	interfaces := at(config, "interfaces")

	at(interfaces, "bonding", "bond0")["vif-s"] = map[string]any{
		"100": map[string]any{
			"description": "Customers",
			"vif-c": map[string]any{
				"201": map[string]any{"address": "10.80.1.1/24", "description": "Customer Miller"},
				"202": map[string]any{"address": "10.80.2.1/24", "description": "Customer Schulz"},
			},
		},
	}
	at(interfaces, "ethernet", "eth1", "vif", "90")["redirect"] = "ifb0"
	at(config, "qos", "interface")["ifb0"] = map[string]any{"egress": "GUESTS"}
	interfaces["input"] = map[string]any{"ifb0": map[string]any{"description": "Downloads, second provider"}}

	interfaces["vxlan"] = map[string]any{
		"vxlan0": map[string]any{
			"description":    "Offices",
			"vni":            "2010",
			"source-address": "203.0.113.50",
			"remote":         []any{"198.51.100.71", "198.51.100.72"},
			"address":        "10.41.0.1/24",
			"mtu":            "1450",
		},
	}
	interfaces["geneve"] = map[string]any{
		"gnv0": map[string]any{"description": "Virtual machines", "vni": "77", "remote": "192.168.20.30", "address": "10.42.0.1/24"},
	}
	interfaces["l2tpv3"] = map[string]any{
		"l2tpeth0": map[string]any{
			"description":     "Warehouse, old router",
			"source-address":  "203.0.113.50",
			"remote":          "198.51.100.80",
			"tunnel-id":       "1",
			"peer-tunnel-id":  "2",
			"session-id":      "10",
			"peer-session-id": "20",
			"disable":         set,
		},
	}
	interfaces["macsec"] = map[string]any{
		"macsec0": map[string]any{
			"description":      "Switch in the basement",
			"source-interface": "bond0.20",
			"address":          "10.43.0.1/30",
			"security": map[string]any{
				"cipher": "gcm-aes-256", "encrypt": set, "replay-window": "32",
				"mka": map[string]any{"ckn": "4d6f636b", "cak": "mock-macsec-key"},
			},
		},
		"macsec1": map[string]any{
			"description":      "Garage",
			"source-interface": "eth5",
			"address":          "10.43.0.5/30",
			"security": map[string]any{
				"cipher": "gcm-aes-128", "encrypt": set,
				"static": map[string]any{
					"key":  "mock-macsec-key",
					"peer": map[string]any{"garage": map[string]any{"mac": "52:54:00:43:00:06", "key": "mock-macsec-key"}},
				},
			},
		},
	}
	interfaces["pseudo-ethernet"] = map[string]any{
		"peth0": map[string]any{
			"description": "Second address for the mail server", "source-interface": "eth0", "address": "203.0.113.51/24",
		},
	}
	interfaces["virtual-ethernet"] = map[string]any{
		"veth0": map[string]any{"description": "To the cameras", "peer-name": "veth1", "address": "10.44.0.1/30"},
		"veth1": map[string]any{"description": "From the cameras", "peer-name": "veth0", "address": "10.44.0.2/30", "vrf": "cameras"},
	}
	config["netns"] = map[string]any{"name": map[string]any{"lab": map[string]any{"description": "Tests of new programs"}}}
}

// rareInterfaces is their live state. macsec1 is on a port without a cable.
var rareInterfaces = []struct {
	name, alias, state, address string
	length, mtu                 int
	rx, tx                      float64
}{
	{"bond0.100", "Customers", "UP", "", 0, 9000, 84.1e9, 12.6e9},
	{"bond0.100.201", "Customer Miller", "UP", "10.80.1.1", 24, 9000, 61.7e9, 8.3e9},
	{"bond0.100.202", "Customer Schulz", "UP", "10.80.2.1", 24, 9000, 22.4e9, 4.3e9},
	{"ifb0", "Downloads, second provider", "UNKNOWN", "", 0, 1500, 2.6e9, 2.6e9},
	{"vxlan0", "Offices", "UNKNOWN", "10.41.0.1", 24, 1450, 9.4e9, 3.7e9},
	{"gnv0", "Virtual machines", "UNKNOWN", "10.42.0.1", 24, 1500, 1.8e9, 2.2e9},
	{"l2tpeth0", "Warehouse, old router", "DOWN", "", 0, 1488, 0, 0},
	{"macsec0", "Switch in the basement", "UP", "10.43.0.1", 30, 1460, 5.1e9, 4.9e9},
	{"macsec1", "Garage", "DOWN", "10.43.0.5", 30, 1460, 0, 0},
	{"peth0", "Second address for the mail server", "UP", "203.0.113.51", 24, 1500, 740e6, 2.9e9},
	{"veth0", "To the cameras", "UP", "10.44.0.1", 30, 1500, 31e6, 28e6},
	{"veth1", "From the cameras", "UP", "10.44.0.2", 30, 1500, 28e6, 31e6},
}

func rareInterfacesOutput() []map[string]any {
	out := []map[string]any{}
	for _, i := range rareInterfaces {
		flags, addresses := []string{"BROADCAST", "MULTICAST"}, []map[string]any{}
		if i.name != "l2tpeth0" {
			flags = append(flags, "UP")
		}
		if i.address != "" {
			addresses = append(addresses, map[string]any{"family": "inet", "local": i.address, "prefixlen": i.length, "scope": "global"})
		}
		out = append(out, map[string]any{
			"ifname": i.name, "mtu": i.mtu, "operstate": i.state, "ifalias": i.alias, "flags": flags, "addr_info": addresses,
			"stats64": map[string]any{
				"rx": map[string]any{"bytes": int64(i.rx), "errors": 0, "dropped": 0},
				"tx": map[string]any{"bytes": int64(i.tx), "errors": 0, "dropped": 0},
			},
		})
	}
	return out
}

func seedRareInterfaces(fake *testutil.FakeVyOS) {
	addRareInterfaces(fake.Config)
	fake.ShowOutputs["qos cake interface ifb0"] = cakeStatus
	boot := time.Now().UTC().Add(-uptimeAtStart)
	for _, i := range rareInterfaces {
		if i.state == "DOWN" {
			fake.ShowOutputs["bridge "+i.name+" detail"] = linkChanges(i.name, 0, time.Time{}, 0, time.Time{})
		} else {
			fake.ShowOutputs["bridge "+i.name+" detail"] = linkChanges(i.name, 1, boot, 0, time.Time{})
		}
	}
}
