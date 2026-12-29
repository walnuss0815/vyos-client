package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedBGP adds the rarer options of BGP to the neighbors and networks in
// main.go: filters of the branches, a summary, and settings.
func seedBGP(fake *testutil.FakeVyOS) {
	type object = map[string]any
	bgp := fake.Config["protocols"].(object)["bgp"].(object)

	branches := bgp["peer-group"].(object)["BRANCHES"].(object)
	branches["password"] = "mock-branch-password"
	branches["bfd"] = object{"profile": "FAST"}
	families := branches["address-family"].(object)
	families["ipv4-unicast"].(object)["prefix-list"] = object{"import": "BRANCH-NETWORKS"}
	families["ipv4-unicast"].(object)["default-originate"] = object{}

	munich := bgp["neighbor"].(object)["192.168.2.21"].(object)
	munich["timers"] = object{"keepalive": "10", "holdtime": "30"}

	ipv4 := bgp["address-family"].(object)["ipv4-unicast"].(object)
	ipv4["aggregate-address"] = object{"192.168.0.0/16": object{"summary-only": object{}}}
	ipv4["redistribute"].(object)["connected"] = object{"route-map": "LOCAL-NETWORKS"}
	ipv4["redistribute"].(object)["table"] = object{"100": object{"metric": "200"}}
	ipv4["maximum-paths"] = object{"ebgp": "2"}

	parameters := bgp["parameters"].(object)
	parameters["log-neighbor-changes"] = object{}
	parameters["graceful-restart"] = object{"stalepath-time": "300"}
	parameters["bestpath"] = object{"as-path": object{"multipath-relax": object{}}}
	bgp["listen"].(object)["limit"] = "20"

	fake.Config["protocols"].(object)["bfd"] = object{
		"profile": object{"FAST": object{"interval": object{"receive": "300", "transmit": "300", "multiplier": "3"}}},
	}
	policy := fake.Config["policy"].(object)
	policy["prefix-list"].(object)["BRANCH-NETWORKS"] = object{
		"description": "Networks of the branch offices",
		"rule":        object{"10": object{"action": "permit", "prefix": "192.168.128.0/17", "le": "24"}},
	}
	policy["route-map"].(object)["LOCAL-NETWORKS"] = object{
		"description": "Without the management network",
		"rule": object{
			"10": object{"action": "deny", "match": object{"interface": "eth0"}},
			"20": object{"action": "permit"},
		},
	}
}
