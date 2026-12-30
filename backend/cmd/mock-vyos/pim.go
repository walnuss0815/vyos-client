package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedPIM adds multicast over IPv6 between two networks and a second router,
// with cameras that send to a group. Not for IPv4: VyOS doesn't run PIM
// together with the IGMP proxy.
func seedPIM(fake *testutil.FakeVyOS) {
	type object = map[string]any
	set := object{}

	at(fake.Config, "policy", "prefix-list6")["CAMERA-GROUPS"] = object{
		"description": "Multicast groups of the cameras",
		"rule":        object{"10": object{"action": "permit", "prefix": "ff18::/16", "le": "128"}},
	}
	at(fake.Config, "protocols")["pim6"] = object{
		"interface": object{
			"bond0":   object{"dr-priority": "10", "mld": object{"disable": set}},
			"eth1":    object{"passive": set},
			"eth1.50": object{"passive": set, "mld": object{"join": object{"ff18::50": object{"source": "fd00:1234:5678::60"}}}},
		},
		"rp": object{"address": object{"fd00:1234:5678::1": object{"group": "ff00::/8"}}},
	}
	fake.ShowOutputs["ipv6 pim neighbor"] = ` Interface  Neighbor           Uptime    Holdtime  DR Pri  
 bond0      fe80::ff:fe12:4020  3d04h12m  00:01:31  1       

`
	fake.ShowOutputs["ipv6 pim rp-info"] = ` RP address         group/prefix-list  OIF   I am RP  Source  Group-Type  
 fd00:1234:5678::1  ff00::/8           eth1  yes      Static  ASM         

`
	fake.ShowOutputs["ipv6 mld groups"] = `Total MLD groups: 0
Watermark warn limit(Not Set): 0
 Interface  Group              Version  Uptime        
 eth1       ff02::2            2        3d04h12m      
 eth1       ff18::50           2        00:42:11.310  
 eth1.50    ff18::50           2        3d04h12m      
 eth1.50    ff18::51           2        00:03:58.004  
`
	fake.ShowOutputs["ip pim neighbor"] = "pimd is not running\n"

	at(fake.Config, "protocols", "static")["mroute"] = object{
		"10.20.0.0/16": object{"next-hop": object{"192.168.2.20": set}, "interface": object{"wg0": object{"distance": "10"}}},
	}
}
