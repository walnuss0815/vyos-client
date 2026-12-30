package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedRoutingNeighbors populates the live state of the BGP, OSPF and OSPFv3
// neighbors. Only 192.168.2.20 is down, so that the Dashboard doesn't have too
// many hints. 192.168.30.40 connected from a listen range.
func seedRoutingNeighbors(fake *testutil.FakeVyOS) {
	type object = map[string]any
	setShowOutputJSON(fake, "bgp vrf all neighbors json", object{"cameras": object{
		"vrfId": 9, "vrfName": "cameras",
		"192.168.60.9": object{
			"remoteAs": 64530, "bgpState": "Established", "bgpTimerUpString": "2d04h11m",
			"addressFamilyInfo": object{"ipv4Unicast": object{"acceptedPrefixCounter": 2, "sentPrefixCounter": 5}},
		},
	}, "default": object{
		"vrfId": 0, "vrfName": "default",
		"10.255.0.2": object{
			"remoteAs": 64500, "bgpState": "Established", "bgpTimerUpString": "2d04h11m",
			"addressFamilyInfo": object{
				"l2VpnEvpn": object{"acceptedPrefixCounter": 37, "sentPrefixCounter": 52},
				"ipv4Vpn":   object{"acceptedPrefixCounter": 4, "sentPrefixCounter": 0},
			},
		},
		"203.0.113.1": object{
			"remoteAs": 64501, "bgpState": "Established", "bgpTimerUpString": "03w2d05h", "lastResetDueTo": "Waiting for peer OPEN",
			"addressFamilyInfo": object{"ipv4Unicast": object{"acceptedPrefixCounter": 948213, "sentPrefixCounter": 2}},
		},
		"192.168.2.20": object{
			"remoteAs": 64510, "bgpState": "Active", "lastResetDueTo": "BGP Notification send",
			"addressFamilyInfo": object{
				"ipv4Unicast": object{"acceptedPrefixCounter": 0},
				"ipv6Unicast": object{"acceptedPrefixCounter": 0},
			},
		},
		"192.168.2.21": object{
			"remoteAs": 64510, "bgpState": "Idle", "adminShutDown": true, "lastResetDueTo": "Admin. shutdown",
			"addressFamilyInfo": object{},
		},
		"eth4": object{
			"remoteAs": 64520, "bgpState": "Established", "bgpTimerUpString": "03w2d05h", "lastResetDueTo": "Waiting for peer OPEN",
			"addressFamilyInfo": object{"ipv6Unicast": object{"acceptedPrefixCounter": 1, "sentPrefixCounter": 4}},
		},
		"192.168.30.40": object{
			"remoteAs": 64510, "bgpState": "Established", "bgpTimerUpString": "1d02h33m",
			"addressFamilyInfo": object{
				"ipv4Unicast": object{"acceptedPrefixCounter": 3, "sentPrefixCounter": 14},
				"ipv6Unicast": object{"acceptedPrefixCounter": 1, "sentPrefixCounter": 1},
			},
		},
	}})
	setShowOutputJSON(fake, "ip ospf neighbor json", object{"neighbors": object{
		"192.168.2.2": []object{{"nbrState": "Full/DR", "upTimeInMsec": 2005965000, "ifaceName": "bond0:192.168.2.1"}},
		"192.168.2.3": []object{{"nbrState": "Full/Backup", "upTimeInMsec": 2005921000, "ifaceName": "bond0:192.168.2.1"}},
		"192.168.2.4": []object{{"nbrState": "2-Way/DROther", "upTimeInMsec": 95584000, "ifaceName": "bond0:192.168.2.1"}},
		"192.168.3.9": []object{{"nbrState": "Full/-", "upTimeInMsec": 754000, "ifaceName": "br0:192.168.3.1"}},
	}})
	fake.ShowOutputs["ipv6 ospfv3 neighbor"] = "Neighbor ID     Pri    DeadTime    State/IfState         Duration I/F[State]\n" +
		"192.168.30.2      1    00:00:33     Full/DR           23d05:12:45 bond0.30[DROther]\n" +
		"192.168.30.3      1    00:00:38     Full/BDR          23d05:12:41 bond0.30[DROther]\n" +
		"192.168.30.4      1    00:00:36   Twoway/DROther       1d02:33:04 bond0.30[DROther]\n" +
		"192.168.30.5      1    00:00:31     Full/DROther         00:04:19 bond0.30[DROther]\n"
}
