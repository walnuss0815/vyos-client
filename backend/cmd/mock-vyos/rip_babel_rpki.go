package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedRIPBabelRPKI adds an old router in the storehouse that only speaks RIP
// and another one with a wrong password, a mesh with Babel, and RPKI caches,
// also one in a VRF that can't be reached.
func seedRIPBabelRPKI(fake *testutil.FakeVyOS) {
	type object = map[string]any
	set := object{}

	lists := at(fake.Config, "policy", "prefix-list")
	lists["STOREHOUSE"] = object{
		"description": "What the old router may announce",
		"rule":        object{"10": object{"action": "permit", "prefix": "10.80.0.0/16", "le": "24"}},
	}

	protocols := at(fake.Config, "protocols")
	protocols["rip"] = object{
		"interface": object{
			"eth1.50": object{"authentication": object{"md5": object{"1": object{"password": "storehouse"}, "2": object{"password": "storehouse2"}}}},
			"bond0":   object{"split-horizon": object{"poison-reverse": set}, "receive": object{"version": "2"}},
		},
		"passive-interface":   "eth1",
		"default-information": object{"originate": set},
		"distribute-list": object{
			"interface": object{"eth1.50": object{"prefix-list": object{"in": "STOREHOUSE"}, "access-list": object{"out": "10"}}},
		},
		"network-distance": object{"192.168.50.0/24": object{"distance": "130"}},
		"redistribute":     object{"connected": set, "static": object{"metric": "3"}},
		"timers":           object{"update": "15", "timeout": "90"},
	}
	protocols["ripng"] = object{
		"interface":         object{"eth1.50": set},
		"aggregate-address": "fd00:1234:5678::/48",
		"redistribute":      object{"connected": set},
	}
	fake.ShowOutputs["ip rip status"] = "Routing Protocol is \"rip\"\n  Routing Information Sources:\n" +
		"    Gateway          BadPackets BadRoutes  Distance Last Update\n" +
		"    192.168.50.2              0         0       130    00:00:07\n" +
		"    192.168.2.61            214         0       120    00:00:12\n  Distance: (default is 120)\n"
	fake.ShowOutputs["ipv6 ripng status"] = "Routing Protocol is \"RIPng\"\n  Routing Information Sources:\n" +
		"    Gateway          BadPackets BadRoutes  Distance Last Update\n" +
		"    fe80::ff:fe12:5002 \n                        0          0        120      00:00:19\n"

	protocols["babel"] = object{
		"interface": object{
			"wlan0": object{"type": "wireless", "enable-timestamps": set},
			"eth2":  object{"type": "wired", "rxcost": "64"},
		},
		"redistribute":    object{"ipv4": object{"connected": set, "static": set}, "ipv6": object{"connected": set}},
		"distribute-list": object{"ipv6": object{"access-list": object{"in": "SITES-V6"}}},
	}
	fake.ShowOutputs["babel neighbor"] = "Neighbour fe80::ff:fe12:7001 dev wlan0 reach fff0 rxcost 256 txcost 287 rtt 4.182 rttcost 0.\n" +
		"Neighbour fe80::ff:fe12:7002 dev wlan0 reach 0000 rxcost 65535 txcost 256 rtt 0.000 rttcost 0.\n" +
		"Neighbour fe80::ff:fe12:7003 dev eth2 reach ffff rxcost 64 txcost 96 rtt 0.000 rttcost 0.\n"

	at(fake.Config, "pki", "openssh")["rpki-cache"] = object{
		"public":  object{"type": "ssh-rsa", "key": "AAAAB3NzaC1yc2EAAAADAQABAAABmockcache"},
		"private": object{"key": "mock-private-key"},
	}
	protocols["rpki"] = object{"cache": object{
		"rtr.example.net": object{"port": "3323", "preference": "1"},
		"203.0.113.80":    object{"port": "22", "preference": "2", "ssh": object{"username": "rpki", "key": "rpki-cache"}},
	}}
	fake.ShowOutputs["rpki cache-connection"] = "Connected to group 1\n" +
		"rpki tcp cache rtr.example.net 3323 pref 1 (connected)\nrpki ssh cache 203.0.113.80 22 pref 2\n"
	at(fake.Config, "vrf", "name", "cameras", "protocols")["rpki"] = object{"cache": object{
		"192.168.60.9": object{"port": "323", "preference": "1"},
	}}
	fake.ShowOutputs["rpki cache-connection vrf cameras"] = "No connection to RPKI cache server.\n"
}
