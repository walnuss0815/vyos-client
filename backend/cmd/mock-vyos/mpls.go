package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedMPLS adds two neighbors with LDP, one of them with another password, and
// segment routing with SRv6 and with labels. OSPF announces no data for traffic
// engineering, so the page says that nobody hears about the links.
func seedMPLS(fake *testutil.FakeVyOS) {
	type object = map[string]any
	set := object{}

	protocols := at(fake.Config, "protocols")
	protocols["mpls"] = object{
		"interface": []any{"bond0", "eth2"},
		"ldp": object{
			"router-id": "10.255.255.1",
			"discovery": object{"transport-ipv4-address": "10.255.255.1"},
			"interface": object{"bond0": set, "eth2": object{"disable-establish-hello": set}},
			"neighbor": object{
				"10.255.255.2": object{"password": "mock-ldp-password"},
				"10.255.255.3": object{"password": "mock-ldp-password", "session-holdtime": "60"},
			},
			"allocation": object{"ipv4": object{"access-list": "10"}},
		},
	}
	fake.ShowOutputs["mpls ldp neighbor"] = "AF   ID              State       Remote Address  Uptime  \n" +
		"ipv4 10.255.255.2    OPERATIONAL 10.255.255.2    13d22h41m\n"
	fake.ShowOutputs["mpls ldp discovery"] = "AF   ID              Type     Source           Holdtime\n" +
		"ipv4 10.255.255.2    Link     bond0                15\n" +
		"ipv4 10.255.255.3    Link     eth2                 15\n"
	fake.ShowOutputs["mpls table"] = " Inbound Label  Type  Nexthop      Outbound Label  \n" +
		" --------------------------------------------------\n" +
		" 16             LDP   192.168.2.2  implicit-null   \n" +
		" 17             LDP   192.168.2.2  19              \n" +
		" 18             LDP   192.168.2.2  20              \n"

	protocols["segment-routing"] = object{
		"interface": object{"bond0": object{"srv6": set}, "eth2": object{"srv6": object{"hmac": "drop"}}},
		"srv6": object{
			"encapsulation": object{"source-address": "fd00:1234:5678:ff::1"},
			"locator": object{
				"MAIN":  object{"prefix": "fd00:5f00:1::/48", "block-len": "32", "node-len": "16", "behavior-usid": set, "format": "usid-f3216"},
				"TESTS": object{"prefix": "fd00:5f01:0:100::/64"},
			},
		},
		"traffic-engineering": object{
			"segment-list": object{
				"VIA-BERLIN": object{"index": object{
					"10": object{"mpls": object{"label": "16002"}},
					"20": object{"mpls": object{"label": "16005"}},
				}},
				"VIA-ESSEN": object{"index": object{
					"10": object{"nai": object{"adjacency": object{"ipv4": object{
						"source-identifier": "192.168.2.1", "destination-identifier": "192.168.2.2",
					}}}},
					"20": object{"nai": object{"prefix": object{"ipv4": object{
						"prefix-identifier": object{"10.255.255.5/32": object{"algorithm": object{"spf": set}}},
					}}}},
				}},
			},
		},
	}
	fake.ShowOutputs["segment-routing srv6 locator"] = "Locator:\n" +
		"Name                 ID      Prefix                   Status\n" +
		"-------------------- ------- ------------------------ -------\n" +
		"MAIN                       1 fd00:5f00:1::/48         Up\n" +
		"TESTS                      2 fd00:5f01:0:100::/64     Up\n"

	protocols["traffic-engineering"] = object{
		"admin-group": object{"FIBER": object{"bit-position": "0"}, "RADIO": object{"bit-position": "1"}},
		"interface": object{
			"bond0": object{"metric": "10", "max-bandwidth": "20000", "max-reservable-bandwidth": "15000", "admin-group": "FIBER"},
			"eth2":  object{"metric": "100", "max-bandwidth": "1000", "max-reservable-bandwidth": "500", "admin-group": "RADIO"},
		},
	}
}
