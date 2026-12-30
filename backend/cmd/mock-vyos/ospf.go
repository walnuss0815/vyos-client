package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedOSPF adds rarer options to OSPF and OSPFv3: a virtual link, whose keys
// area 0 allows, summaries, filters and graceful restart. The VRF of the
// cameras has an OSPF of its own.
func seedOSPF(fake *testutil.FakeVyOS) {
	type object = map[string]any
	set := object{}

	ospf := at(fake.Config, "protocols", "ospf")
	at(ospf, "area", "10")["import-list"] = "10"
	at(ospf, "area")["20"] = object{
		"network": "192.168.4.0/24",
		"virtual-link": object{"192.168.4.2": object{
			"dead-interval":  "20",
			"hello-interval": "5",
			"authentication": object{"md5": object{"key-id": object{"1": object{"md5-key": "mock-link-key"}}}},
		}},
	}
	at(ospf, "interface", "br0")["bfd"] = object{"profile": "fast"}
	at(ospf, "redistribute")["table"] = object{"100": object{"route-map": "SITES"}}
	ospf["summary-address"] = object{
		"10.0.0.0/8":    object{"tag": "64500"},
		"172.16.0.0/12": object{"no-advertise": set},
	}
	ospf["graceful-restart"] = object{"helper": object{"enable": set}}
	ospf["max-metric"] = object{"router-lsa": object{"on-startup": "120"}}
	ospf["log-adjacency-changes"] = set

	ospfv3 := at(fake.Config, "protocols", "ospfv3")
	at(ospfv3, "area", "0")["export-list"] = "SITES-V6"
	at(ospfv3, "interface", "eth1")["mtu-ignore"] = set
	ospfv3["graceful-restart"] = object{"helper": object{"enable": set}}

	at(fake.Config, "vrf", "name", "cameras", "protocols")["ospf"] = object{
		"parameters": object{"router-id": "192.168.60.1"},
		"area":       object{"0": object{"authentication": "plaintext-password"}},
		"interface": object{
			"eth1.60": object{"area": "0", "authentication": object{"plaintext-password": "mockpass"}},
			"veth1":   object{"area": "0", "passive": set},
		},
		"redistribute": object{"static": set},
	}
	setShowOutputJSON(fake, "ip ospf vrf cameras neighbor json", object{"cameras": object{
		"vrfName": "cameras", "vrfId": 12, "neighbors": object{
			"192.168.60.2": []object{{"nbrState": "Full/DR", "upTimeInMsec": 1205965000, "ifaceName": "eth1.60:192.168.60.1"}},
			"192.168.60.3": []object{{"nbrState": "Full/Backup", "upTimeInMsec": 1205921000, "ifaceName": "eth1.60:192.168.60.1"}},
		},
	}})
	fake.ShowOutputs["ipv6 ospfv3 vrf cameras neighbor"] = "% OSPFv3 instance not found\n"
}
