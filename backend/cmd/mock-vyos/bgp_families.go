package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedBGPFamilies adds BGP between the VRF "cameras" and the router itself, and
// EVPN to the other data center. The VRF of a customer isn't finished: nothing
// comes from it yet.
func seedBGPFamilies(fake *testutil.FakeVyOS) {
	type object = map[string]any
	set := object{}

	bgp := at(fake.Config, "protocols", "bgp")
	at(bgp, "address-family", "ipv4-unicast")["import"] = object{"vrf": "cameras"}
	at(bgp, "address-family")["l2vpn-evpn"] = object{
		"advertise-all-vni": set,
		"vni":               object{"2010": object{"route-target": object{"both": "64500:2010"}}},
	}
	at(bgp, "neighbor")["10.255.0.2"] = object{
		"remote-as":     "64500",
		"description":   "Second data center",
		"update-source": "lo",
		"address-family": object{
			"l2vpn-evpn": object{"soft-reconfiguration": object{"inbound": set}},
			"ipv4-vpn":   set,
		},
	}

	vrfs := at(fake.Config, "vrf", "name")
	at(vrfs, "cameras", "protocols")["bgp"] = object{
		"system-as": "64500",
		"neighbor": object{"192.168.60.9": object{
			"remote-as": "64530", "description": "Recorder in the warehouse",
			"address-family": object{"ipv4-unicast": object{"prefix-list": object{"import": "BRANCH-NETWORKS", "export": "BRANCH-NETWORKS"}}},
		}},
		"address-family": object{"ipv4-unicast": object{
			"import":       object{"vrf": "default"},
			"redistribute": object{"connected": set},
			"network":      object{"10.44.8.0/24": set},
		}},
	}
	vrfs["customer"] = object{"table": "170", "vni": "4000", "description": "Customer in both data centers"}
}
