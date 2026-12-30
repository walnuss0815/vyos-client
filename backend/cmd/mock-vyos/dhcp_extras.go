package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// garageDUID is the ID of a camera, which its lease has too.
const garageDUID = "00:03:00:01:02:00:00:60:00:02"

// seedDHCPExtras adds the less common options of the DHCP servers: network
// boot, routes and settings for some devices, client classes, a second server
// and updates of a DNS server.
func seedDHCPExtras(fake *testutil.FakeVyOS) {
	set := map[string]any{}
	network := func(name string) map[string]any {
		return at(fake.Config, "service", "dhcp-server", "shared-network-name", name)
	}
	server := at(fake.Config, "service", "dhcp-server")

	server["hostfile-update"] = set
	server["high-availability"] = map[string]any{
		"status":         "primary",
		"source-address": "192.168.1.1",
		"remote":         "192.168.1.3",
		"name":           "edge-router2",
		"mode":           "active-passive",
	}
	server["client-class"] = map[string]any{
		"BIOS": map[string]any{
			"vendor-class-id": map[string]any{"substring": map[string]any{"value": "PXEClient:Arch:00000"}},
			"option":          map[string]any{"bootfile-server": "192.168.1.10", "bootfile-name": "undionly.kpxe"},
		},
		"UEFI": map[string]any{
			"vendor-class-id": map[string]any{"substring": map[string]any{"value": "PXEClient:Arch:00007"}},
			"option":          map[string]any{"bootfile-server": "192.168.1.10", "bootfile-name": "ipxe.efi"},
		},
		"DESK-PHONES": map[string]any{
			"vendor-class-id": map[string]any{"substring": map[string]any{"value": "yealink"}},
			"option":          map[string]any{"tftp-server-name": "phones.lan.example.com"},
		},
		"LOBBY": map[string]any{
			"relay-agent-information": map[string]any{"circuit-id": "lobby-port-12"},
			"option":                  map[string]any{"ntp-server": "192.168.1.1"},
			"disable":                 set,
		},
	}

	lan := network("LAN")
	lan["description"] = "Office"
	lan["option"].(map[string]any)["vendor-option"] = map[string]any{"ubiquiti": map[string]any{"unifi-controller": "192.168.1.10"}}
	subnet := at(lan, "subnet", "192.168.1.0/24")
	subnet["option"].(map[string]any)["static-route"] = map[string]any{"10.20.0.0/16": map[string]any{"next-hop": "192.168.1.2"}}
	at(subnet, "static-mapping", "doorbell")["option"] = map[string]any{"name-server": "192.0.2.53"}
	at(subnet, "static-mapping", "tv")["description"] = "Meeting room"

	guests := network("GUESTS")
	guests["description"] = "Visitors"
	guests["option"] = map[string]any{"captive-portal": "https://portal.example.com/api"}
	guests["dynamic-dns-update"] = map[string]any{"send-updates": "disable"}

	at(network("PHONES"), "subnet", "192.168.30.0/24", "range", "0")["client-class"] = "DESK-PHONES"

	server["dynamic-dns-update"] = map[string]any{
		"qualifying-suffix":   "lan.example.com",
		"replace-client-name": "when-not-present",
		"generated-prefix":    "device",
		"tsig-key": map[string]any{
			"dhcp-updates": map[string]any{"algorithm": "sha256", "secret": "bW9jay1zZWNyZXQtZm9yLXRoZS1kZW1v"},
		},
		"forward-domain": map[string]any{
			"lan.example.com.": map[string]any{
				"key-name":   "dhcp-updates",
				"dns-server": map[string]any{"1": map[string]any{"address": "192.168.1.10", "port": "5300"}},
			},
		},
		"reverse-domain": map[string]any{
			"168.192.in-addr.arpa.": map[string]any{
				"key-name":   "dhcp-updates",
				"dns-server": map[string]any{"1": map[string]any{"address": "192.168.1.10", "port": "5300"}},
			},
		},
	}

	at(fake.Config, "vrf", "name", "cameras")["service"] = map[string]any{"dhcp-server": map[string]any{
		"listen-interface": "eth1.60",
		"shared-network-name": map[string]any{"CAMERAS": map[string]any{
			"description": "Garden and garage",
			"subnet": map[string]any{"192.168.60.0/24": map[string]any{
				"subnet-id": "60",
				"range":     map[string]any{"0": map[string]any{"start": "192.168.60.100", "stop": "192.168.60.119"}},
				"option":    map[string]any{"ntp-server": "192.168.60.1"},
				"static-mapping": map[string]any{
					"garage": map[string]any{"mac": "02:00:00:60:00:02", "ip-address": "192.168.60.12"},
				},
			}},
		}},
	}}

	v6 := at(fake.Config, "service", "dhcpv6-server")
	v6["listen-interface"] = []any{"eth1", "eth1.50", "bond0.30"}
	networks := at(v6, "shared-network-name")
	at(networks, "LAN")["interface"] = "eth1"
	at(networks, "LAN", "option")["sip-server"] = "phones.lan.example.com"
	at(networks, "GUESTS")["interface"] = "eth1.50"
	at(networks, "ROUTERS")["interface"] = "bond0.30"

	at(fake.Config, "interfaces", "ethernet", "eth1", "vif", "60")["address"] = []any{"192.168.60.1/24", "fd00:1234:5678:60::1/64"}
	at(fake.Config, "service", "router-advert", "interface")["eth1.60"] = map[string]any{
		"managed-flag": set,
		"prefix":       map[string]any{"fd00:1234:5678:60::/64": map[string]any{"no-autonomous-flag": set}},
	}
	at(fake.Config, "vrf", "name", "cameras", "service")["dhcpv6-server"] = map[string]any{
		"listen-interface": "eth1.60",
		"shared-network-name": map[string]any{"CAMERAS": map[string]any{
			"interface": "eth1.60",
			"subnet": map[string]any{"fd00:1234:5678:60::/64": map[string]any{
				"subnet-id": "60",
				"range":     map[string]any{"1": map[string]any{"start": "fd00:1234:5678:60::100", "stop": "fd00:1234:5678:60::1ff"}},
				"static-mapping": map[string]any{
					"garage": map[string]any{"duid": garageDUID, "ipv6-address": "fd00:1234:5678:60::12"},
				},
			}},
		}},
	}
}
