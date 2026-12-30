package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedISIS adds an IS-IS network with a backup router that can't be reached,
// one more in the VRF of the cameras, and a small OpenFabric with two spines.
func seedISIS(fake *testutil.FakeVyOS) {
	type object = map[string]any
	set := object{}
	const header = " System Id           Interface   L  State         Holdtime SNPA\n"

	protocols := at(fake.Config, "protocols")
	protocols["isis"] = object{
		"net":             "49.0001.1920.0000.2001.00",
		"level":           "level-1-2",
		"area-password":   object{"md5": "mock-area"},
		"domain-password": object{"plaintext-password": "mock-domain"},
		"interface": object{
			"bond0.20": object{
				"bfd": object{"profile": "fast"}, "circuit-type": "level-2-only", "metric": "20",
				"network": object{"point-to-point": set}, "password": object{"md5": "mock-link"},
				"fast-reroute": object{"lfa": object{"level-2": object{"enable": set}}},
			},
			"eth1.50": object{"password": object{"plaintext-password": "mock-link"}},
			"lo":      object{"passive": set},
		},
		"redistribute": object{
			"ipv4": object{
				"static":    object{"level-2": object{"route-map": "SITES"}},
				"connected": object{"level-1": object{"metric": "30"}, "level-2": set},
			},
			"ipv6": object{"connected": object{"level-2": set}},
		},
		"default-information":   object{"originate": object{"ipv4": object{"level-1": object{"always": set}}}},
		"log-adjacency-changes": set,
	}
	fake.ShowOutputs["isis neighbor"] = "Area VyOS:\n" + header +
		" core1               bond0.20    2  Up            25       0200.0012.5101\n" +
		" storehouse          eth1.50     1  Up            27       0200.0012.5002\n" +
		" storehouse          eth1.50     2  Up            27       0200.0012.5002\n" +
		" 1920.0000.2061      eth1.50     1  Initializing  21       0200.0012.5061\n"

	at(fake.Config, "vrf", "name", "cameras", "protocols")["isis"] = object{
		"net":       "49.0001.1921.6806.0001.00",
		"level":     "level-2",
		"interface": object{"eth1.60": object{"password": object{"md5": "mock-link"}}},
	}
	fake.ShowOutputs["isis vrf cameras neighbor"] = "Area VyOS:\n" + header +
		" nvr                 eth1.60     2  Up            28       0200.0012.6002\n"

	protocols["openfabric"] = object{
		"net": "49.0001.1920.0000.2001.00",
		"domain": object{"fabric": object{
			"domain-password": object{"md5": "mock-domain"},
			"fabric-tier":     "0",
			"interface": object{
				"eth7": object{"address-family": object{"ipv4": set, "ipv6": set}, "password": object{"md5": "mock-link"}},
				"eth9": object{"address-family": object{"ipv4": set, "ipv6": set}, "metric": "20"},
				"lo":   object{"address-family": object{"ipv4": set, "ipv6": set}},
			},
		}},
	}
	fake.ShowOutputs["openfabric neighbor"] = "Area fabric:\n" + header +
		" spine1              eth7        2  Up            9        2020.2020.2020\n" +
		" spine2              eth9        2  Up            8        2020.2020.2020\n"
}
