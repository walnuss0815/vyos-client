package main

import (
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// seedVPP adds the VPP dataplane with two fast cards of its own: one to an
// internet exchange, and one to the servers of customers.
func seedVPP(fake *testutil.FakeVyOS) {
	flag := map[string]any{}

	interfaces := at(fake.Config, "interfaces")
	ethernet := at(interfaces, "ethernet")
	ethernet["eth10"] = map[string]any{"description": "Internet exchange", "address": "198.51.100.129/25", "mtu": "9000"}
	ethernet["eth11"] = map[string]any{
		"description": "Customers",
		"mtu":         "9000",
		"vif": map[string]any{
			"200": map[string]any{"description": "Customers with NAT", "address": "100.64.0.1/16"},
			"201": map[string]any{"description": "Servers with own addresses", "address": "198.51.100.1/26"},
		},
	}
	interfaces["vpp"] = map[string]any{
		"gre": map[string]any{
			"vppgre0": map[string]any{
				"description": "Backup data center", "address": "10.60.255.1/30",
				"source-address": "198.51.100.129", "remote": "203.0.113.200", "key": "60",
			},
		},
		"vxlan": map[string]any{
			"vppvxlan0": map[string]any{
				"description":    "Customer network in both data centers",
				"source-address": "198.51.100.129", "remote": "203.0.113.200", "vni": "4200",
			},
		},
		"loopback": map[string]any{
			"vpplo0": map[string]any{"description": "Router in the customer network", "address": "10.42.0.1/24"},
		},
		"bridge": map[string]any{
			"vppbr1": map[string]any{
				"description": "Customer network",
				"member":      map[string]any{"interface": map[string]any{"vppvxlan0": flag, "vpplo0": map[string]any{"bvi": flag}}},
			},
		},
	}

	fake.Config["vpp"] = map[string]any{
		"settings": map[string]any{
			"interface": map[string]any{
				"eth10": map[string]any{"num-rx-queues": "2"},
				"eth11": map[string]any{"num-rx-queues": "2"},
			},
			"resource-allocation": map[string]any{
				"cpu-cores": "3",
				"memory":    map[string]any{"main-heap-size": "4G"},
				"buffers":   map[string]any{"data-size": "9216"},
			},
		},
		"nat": map[string]any{"nat44": map[string]any{
			"interface":    map[string]any{"inside": "eth11.200", "outside": "eth10"},
			"address-pool": map[string]any{"translation": map[string]any{"address": "198.51.100.200-198.51.100.207"}},
			"static": map[string]any{"rule": map[string]any{
				"10": map[string]any{
					"description": "Web server of a customer", "protocol": "tcp",
					"external": map[string]any{"address": "198.51.100.210", "port": "443"},
					"local":    map[string]any{"address": "100.64.3.10", "port": "8443"},
				},
				"20": map[string]any{
					"description": "Mail server of a customer",
					"external":    map[string]any{"address": "198.51.100.211"},
					"local":       map[string]any{"address": "100.64.3.25"},
				},
			}},
			"exclude": map[string]any{"rule": map[string]any{
				"10": map[string]any{
					"description": "SSH to this router", "external-interface": "eth10", "protocol": "tcp", "local-port": "22",
				},
			}},
			"timeout": map[string]any{"tcp-established": "3600"},
		}},
		"acl": map[string]any{
			"ip": map[string]any{
				"tag-name": map[string]any{
					"exchange-in": map[string]any{
						"description": "From the internet exchange",
						"rule": map[string]any{
							"10": map[string]any{
								"description": "No private senders", "action": "deny",
								"source": map[string]any{"prefix": "10.0.0.0/8"},
							},
							"20": map[string]any{
								"description": "No mail from outside", "action": "deny", "protocol": "tcp",
								"destination": map[string]any{"prefix": "198.51.100.0/26", "port": "25"},
								"tcp-flags":   map[string]any{"is-set": "syn", "is-not-set": "ack"},
							},
							"1000": map[string]any{"description": "All other IPv4", "action": "permit"},
							"1010": map[string]any{
								"description": "All IPv6", "action": "permit",
								"source": map[string]any{"prefix": "::/0"}, "destination": map[string]any{"prefix": "::/0"},
							},
						},
					},
				},
				"interface": map[string]any{
					"eth10": map[string]any{"input": map[string]any{"acl-tag": map[string]any{"10": map[string]any{"tag-name": "exchange-in"}}}},
				},
			},
			"mac": map[string]any{"tag-name": map[string]any{
				"servers": map[string]any{
					"description": "Known servers",
					"rule": map[string]any{
						"10": map[string]any{
							"description": "Backup server", "action": "permit",
							"mac-address": "52:54:00:20:10:01", "prefix": "198.51.100.10/32",
						},
					},
				},
			}},
		},
		"ipfix": map[string]any{
			"interface":        map[string]any{"eth10": flag},
			"collector":        map[string]any{"192.168.1.10": map[string]any{"source-address": "192.168.1.1"}},
			"flowprobe-record": []any{"l3", "l4"},
		},
	}

	at(fake.Config, "system", "option")["kernel"] = map[string]any{
		"cpu":    map[string]any{"isolate-cpus": "5-7"},
		"memory": map[string]any{"hugepage-size": map[string]any{"2M": map[string]any{"hugepage-count": "3072"}}},
	}

	boot := time.Now().UTC().Add(-uptimeAtStart)
	for _, name := range []string{"eth10", "eth11", "eth11.200", "eth11.201", "vppgre0", "vppvxlan0", "vpplo0"} {
		fake.ShowOutputs["bridge "+name+" detail"] = linkChanges(name, 1, boot, 0, time.Time{})
	}
	// What the kernel has instead of the cards.
	tap := ethernetCard{driver: "tun", speed: "10000Mb/s"}
	for _, name := range []string{"eth10", "eth11"} {
		fake.ShowOutputs["interfaces ethernet "+name+" physical"] = tap.physical(name)
	}

	fake.ShowOutputs["interfaces vpp"] = "Codes: S - State, L - Link, u - Up, D - Down, A - Admin Down\n" + formatTabulateTable(
		[]string{"Kernel", "Dataplane", "Type", "IP Address", "MAC", "MTU", "S/L"},
		[][]string{
			{"", "eth10", "dpdk", "198.51.100.129/25", "52:54:00:10:00:0a", "9000", "u/u"},
			{"", "eth11", "dpdk", "", "52:54:00:10:00:0b", "9000", "u/u"},
			{"", "eth11.200", "dpdk", "100.64.0.1/16", "00:00:00:00:00:00", "9000", "u/u"},
			{"", "eth11.201", "dpdk", "198.51.100.1/26", "00:00:00:00:00:00", "9000", "u/u"},
			{"", "gre0", "GRE", "10.60.255.1/30", "d0:0b:ee:d0:00:00", "1476", "u/u"},
			{"", "local0", "local", "", "00:00:00:00:00:00", "0", "A/D"},
			{"", "loop0", "Loopback", "10.42.0.1/24", "02:ab:c2:23:27:c0", "9000", "u/u"},
			{"", "vxlan_tunnel0", "VXLAN", "", "02:fe:3d:32:63:bf", "1450", "u/u"},
			{"eth10", "tap4096", "virtio", "", "02:fe:78:2d:66:3b", "9000", "u/u"},
		},
	)
}
