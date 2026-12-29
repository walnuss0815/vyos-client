package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedFailoverRoutes adds a second and a third line for the internet access,
// of which the last one is down, a second way to another site and the routes of
// a VRF.
func seedFailoverRoutes(fake *testutil.FakeVyOS) {
	type object = map[string]any
	set := object{}

	at(fake.Config, "protocols")["failover"] = object{"route": object{
		"0.0.0.0/0": object{
			"next-hop": object{
				"203.0.113.1": object{
					"interface": "eth0", "metric": "1",
					"check": object{"target": object{"192.0.2.53": set}, "timeout": "5"},
				},
				"192.0.2.1": object{
					"interface": "pppoe0", "metric": "3", "onlink": set,
					"check": object{"target": object{"198.51.100.80": set, "198.51.100.81": set}, "policy": "all-available", "timeout": "30"},
				},
			},
			"dhcp-interface": object{"eth1.90": object{
				"metric": "2",
				"check":  object{"target": object{"198.51.100.53": set}, "type": "tcp", "port": "53"},
			}},
		},
		"10.70.0.0/16": object{"next-hop": object{
			"192.168.2.30": object{"interface": "bond0", "check": object{"target": object{"192.168.2.30": set}, "type": "arp"}},
			"192.168.2.31": object{"interface": "bond0", "metric": "2", "check": object{"target": object{"10.70.0.1": set}}},
		}},
	}}
	at(fake.Config, "protocols", "static", "route")["198.51.100.53/32"] = object{
		"description": "Check of the second line", "dhcp-interface": "eth1.90",
	}
	fake.ShowOutputs["ip route kernel"] = "Codes: K - kernel route, C - connected, L - local, S - static,\n\n" +
		"IPv4 unicast VRF default:\n" +
		"K * 0.0.0.0/0 [0/2] via 198.51.100.129, eth1.90, weight 1, 2d11h05m\n" +
		"K>* 0.0.0.0/0 [0/1] via 203.0.113.1, eth0, weight 1, 3d02h15m\n" +
		"K>* 10.70.0.0/16 [0/1] via 192.168.2.30, bond0, weight 1, 3d02h15m\n"

	at(fake.Config, "vrf", "name", "cameras")["protocols"] = object{
		"static": object{"route": object{
			"0.0.0.0/0":    object{"next-hop": object{"192.168.60.254": object{"distance": "210"}}},
			"10.44.8.0/24": object{"interface": object{"veth1": set}, "description": "Lab"},
		}},
		"failover": object{"route": object{"10.61.0.0/16": object{"next-hop": object{
			"192.168.60.2": object{"interface": "eth1.60", "check": object{"target": object{"192.168.60.2": set}}},
			"192.168.60.3": object{"interface": "eth1.60", "metric": "2", "check": object{"target": object{"192.168.60.3": set}}},
		}}}},
	}
	fake.ShowOutputs["ip route vrf cameras kernel"] = "VRF cameras:\n" +
		"K>* 10.61.0.0/16 [0/2] via 192.168.60.3, eth1.60, weight 1, 00:43:10\n"
}
