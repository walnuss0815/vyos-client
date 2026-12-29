package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedRareProtocols adds BFD, the IGMP proxy for the TV of a provider, fixed
// ARP entries, of which one is not active, and addresses that the router
// answers for.
func seedRareProtocols(fake *testutil.FakeVyOS) {
	type object = map[string]any
	set := object{}

	protocols := at(fake.Config, "protocols")
	protocols["bfd"] = object{
		"profile": object{
			"fast":      object{"interval": object{"transmit": "100", "receive": "100"}},
			"satellite": object{"interval": object{"transmit": "1000", "receive": "1000", "multiplier": "5"}, "passive": set},
		},
		"peer": object{
			"192.168.60.2": object{"profile": "fast", "vrf": "cameras", "source": object{"interface": "eth1.60"}},
			"10.70.0.1":    object{"multihop": set, "source": object{"address": "192.168.2.1"}, "minimum-ttl": "250"},
			"192.168.2.40": object{"shutdown": set},
		},
	}
	at(fake.Config, "protocols", "static", "route", "10.20.0.0/16", "next-hop")["192.168.2.20"] = object{"bfd": object{"profile": "fast"}}
	session := func(peer, state, details, kind, timeout string) string {
		return "\tpeer " + peer + "\n\t\tID: 1\n\t\tActive mode\n\t\tStatus: " + state + "\n" + details +
			"\t\tRemote diagnostics: ok\n\t\tPeer Type: " + kind + "\n\t\tLocal timers:\n\t\t\tDetection timeout: " + timeout + "\n\n"
	}
	fake.ShowOutputs["bfd peers"] = "BFD Peers:\n" +
		session("192.168.2.20 vrf default interface bond0", "down",
			"\t\tDowntime: 2 hour(s), 11 minute(s), 4 second(s)\n\t\tDiagnostics: control detection time expired\n", "dynamic", "300ms") +
		session("192.168.60.2 vrf cameras interface eth1.60", "up",
			"\t\tUptime: 3 day(s), 2 hour(s), 15 minute(s), 9 second(s)\n\t\tDiagnostics: ok\n", "configured", "300ms") +
		session("10.70.0.1 multihop local-address 192.168.2.1 vrf default", "up",
			"\t\tUptime: 43 minute(s), 10 second(s)\n\t\tDiagnostics: ok\n", "configured", "900ms") +
		session("192.168.2.40 vrf default", "shutdown", "\t\tDiagnostics: administratively down\n", "configured", "3000ms")

	protocols["igmp-proxy"] = object{"interface": object{
		"eth1.90": object{"role": "upstream", "alt-subnet": []any{"198.51.100.0/24", "203.0.113.0/24"}},
		"eth1":    object{},
		"eth1.50": object{"role": "downstream", "whitelist": "239.35.0.0/16", "threshold": "2"},
	}}
	fake.ShowOutputs["ip multicast interface"] = formatTabulateTable(
		[]string{"Interface", "PktsIn", "PktsOut", "BytesIn", "BytesOut", "Local"},
		[][]string{
			{"eth1.90", "1482310", "0", "1.87 GB", "0 B", "198.51.100.130"},
			{"eth1", "0", "1482310", "0 B", "1.87 GB", "192.168.1.1"},
			{"eth1.50", "0", "0", "0 B", "0 B", "192.168.50.1"},
		})
	fake.ShowOutputs["ip multicast group"] = formatTabulateTable(
		[]string{"Interface", "Family", "Address"},
		[][]string{
			{"eth1.90", "inet", "239.35.10.4"}, {"eth1.90", "inet", "239.35.20.11"}, {"eth1.90", "inet", "224.0.0.1"},
			{"eth1", "inet", "224.0.0.22"}, {"eth1", "inet", "224.0.0.1"},
		})

	static := at(fake.Config, "protocols", "static")
	static["arp"] = object{"interface": object{"eth1": object{"address": object{
		"192.168.1.10": object{"mac": "02:00:00:12:34:57", "description": "NAS, for Wake-on-LAN"},
		"192.168.1.33": object{"mac": "02:00:00:12:34:99", "description": "Old scale"},
	}}}}
	static["neighbor-proxy"] = object{
		"arp": object{"192.168.1.60": object{"interface": "eth1"}},
		"nd":  object{"fd00:1234:5678::60": object{"interface": []any{"eth1", "eth1.50"}}},
	}
	fake.ShowOutputs["ip route 0.0.0.0/0"] = "Routing entry for 0.0.0.0/0\n" +
		"  Known via \"kernel\", distance 0, metric 1, best\n  Last update 3d02h15m ago\n  * 203.0.113.1, via eth0, weight 1\n"
}
