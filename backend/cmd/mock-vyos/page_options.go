package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedPageOptions adds the rarer options of pages whose main examples are
// elsewhere.
func seedPageOptions(fake *testutil.FakeVyOS) {
	set := map[string]any{}

	firewall := at(fake.Config, "firewall")
	at(firewall, "zone")["GUEST"] = map[string]any{
		"description":          "Guests, only to the internet",
		"member":               map[string]any{"interface": "br0"},
		"default-firewall":     map[string]any{"name": "WAN-LAN-v4", "ipv6-name": "WAN-LAN-v6"},
		"intra-zone-filtering": map[string]any{"action": "drop"},
	}
	at(firewall, "zone", "WAN", "from")["GUEST"] = map[string]any{
		"firewall": map[string]any{"name": "ALLOW-ALL-v4", "ipv6-name": "ALLOW-ALL-v6"},
	}

	at(fake.Config, "protocols")["bfd"] = map[string]any{
		"profile": map[string]any{"fast": map[string]any{"interval": map[string]any{"transmit": "100", "receive": "100"}}},
	}
	routes := at(fake.Config, "protocols", "static", "route")
	at(routes, "10.20.0.0/16")["description"] = "Warehouse"
	at(routes, "10.20.0.0/16", "next-hop")["192.168.2.20"] = map[string]any{
		"interface": "bond0.20",
		"bfd":       map[string]any{"profile": "fast"},
	}
	routes["10.60.0.0/16"] = map[string]any{
		"description": "Recorder in the network of the cameras",
		"next-hop":    map[string]any{"192.168.60.5": map[string]any{"vrf": "cameras"}},
		"blackhole":   map[string]any{"distance": "250", "disable": set},
	}

	service := at(fake.Config, "service")

	database := at(fake.Config, "container", "name", "database")
	database["stop-timeout"] = "45"
	database["tmpfs"] = map[string]any{
		"run": map[string]any{"destination": "/var/run/postgresql", "size": "16", "chown": set},
	}
	at(fake.Config, "container", "name", "sensor")["allow-host-cgroups"] = set

	at(fake.Config, "pki")["openssh"] = map[string]any{
		"user-ca": map[string]any{"public": map[string]any{"type": "ssh-rsa", "key": "AAAAB3NzaC1yc2EAAAADAQABAAABmockkey"}},
	}
	at(service, "ssh")["trusted-user-ca"] = "user-ca"

	cameras := at(fake.Config, "vrf", "name", "cameras")
	cameras["description"] = "Cameras, without internet"
	cameras["ipv6"] = map[string]any{"disable-forwarding": set}

	at(fake.Config, "high-availability", "vrrp", "group", "GUESTS")["garp"] = map[string]any{"master-refresh": "60"}
	at(fake.Config, "high-availability")["virtual-server"] = map[string]any{
		"mail": map[string]any{
			"address": "192.168.1.254",
			"port":    "25",
			"real-server": map[string]any{
				"192.168.1.11": map[string]any{"port": "25", "connection-timeout": "3"},
				"192.168.1.12": map[string]any{"port": "25"},
			},
			"algorithm": "round-robin",
		},
	}

	policies := at(fake.Config, "qos", "policy")
	policies["network-emulator"] = map[string]any{
		"BAD-LINE": map[string]any{"description": "Satellite, for tests", "bandwidth": "2mbit", "delay": "300", "loss": "2"},
	}
	policies["random-detect"] = map[string]any{
		"BACKBONE": map[string]any{
			"bandwidth": "1gbit",
			"precedence": map[string]any{
				"0": map[string]any{"minimum-threshold": "10", "maximum-threshold": "30"},
				"5": map[string]any{"minimum-threshold": "25", "maximum-threshold": "30", "queue-limit": "60"},
			},
		},
	}
	policies["fair-queue"] = map[string]any{"SERVERS": map[string]any{"hash-interval": "10"}}
	policies["drop-tail"] = map[string]any{"PRINTERS": map[string]any{"queue-limit": "100"}}

	at(service, "ntp", "server")["ptbtime1.ptb.de"] = map[string]any{"nts": set, "minpoll": "8", "maxpoll": "12"}
	advert := at(service, "router-advert", "interface", "eth1")
	advert["captive-portal"] = "https://portal.example.com/api"
	advert["nat64prefix"] = map[string]any{"64:ff9b::/96": map[string]any{"valid-lifetime": "3600"}}
	advert["no-remove-on-exit"] = set
	snmp := at(service, "snmp")
	snmp["oid-enable"] = "ip-forward"
	snmp["mib"] = map[string]any{"interface": []any{"eth", "bond", "wg"}}
	snmp["script-extensions"] = map[string]any{
		"extension-name": map[string]any{"temperature": map[string]any{"script": "/config/user-data/temperature.sh"}},
	}
}
