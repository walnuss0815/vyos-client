package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedMonitoringServices adds Telegraf, the Blackbox exporter, a TWAMP server,
// Suricata and a config sync to the partner of the VRRP groups.
func seedMonitoringServices(fake *testutil.FakeVyOS) {
	set := map[string]any{}
	service := at(fake.Config, "service")

	at(service, "monitoring", "prometheus")["blackbox-exporter"] = map[string]any{
		"listen-address": "192.168.1.1",
		"modules": map[string]any{
			"icmp": map[string]any{"name": map[string]any{
				"ping": map[string]any{"ip-protocol-fallback": set, "timeout": "3"},
			}},
			"dns": map[string]any{"name": map[string]any{
				"dns-example": map[string]any{"query-name": "example.com", "query-type": "A", "preferred-ip-protocol": "ipv4"},
			}},
		},
	}
	at(service, "monitoring")["telegraf"] = map[string]any{
		"influxdb": map[string]any{
			"url":            "https://influx.example.com",
			"bucket":         "routers",
			"authentication": map[string]any{"organization": "example", "token": "mock-token"},
			"tls":            map[string]any{"ca-certificate": "internal-ca"},
		},
		"loki": map[string]any{
			"url":            "http://192.168.1.10",
			"authentication": map[string]any{"username": "router", "password": "mock-password"},
		},
		"prometheus": map[string]any{"input": map[string]any{
			"switch": map[string]any{"url": "http://192.168.1.2:9100/metrics", "username": "router", "password": "mock-password"},
		}},
		"global-tag": map[string]any{"site": map[string]any{"value": "head office"}},
		"agent":      map[string]any{"interval": "30s"},
	}
	service["sla"] = map[string]any{"twamp-server": set}

	service["suricata"] = map[string]any{
		"interface": []any{"eth1", "bond0"},
		"address-group": map[string]any{
			"home-net":       map[string]any{"address": "192.168.0.0/16"},
			"external-net":   map[string]any{"group": "!home-net"},
			"dns-servers":    map[string]any{"group": "home-net"},
			"http-servers":   map[string]any{"group": "home-net"},
			"smtp-servers":   map[string]any{"group": "home-net"},
			"sql-servers":    map[string]any{"group": "home-net"},
			"telnet-servers": map[string]any{"group": "home-net"},
		},
		"port-group": map[string]any{
			"http-ports":      map[string]any{"port": "80"},
			"shellcode-ports": map[string]any{"port": "!80"},
			"oracle-ports":    map[string]any{"port": "1521"},
			"ssh-ports":       map[string]any{"port": "22"},
			"geneve-ports":    map[string]any{"port": "6081"},
			"teredo-ports":    map[string]any{"port": "3544"},
			"vxlan-ports":     map[string]any{"port": "4789"},
		},
	}
	fake.ShowOutputs["file /var/lib/suricata/rules"] = "########## DIRECTORY LISTING ##########\nPath:\t /var/lib/suricata/rules\ntotal 45M\n" +
		"-rw-r--r-- 1 root 3.2K Dec 29 04:30 classification.config\n-rw-r--r-- 1 root  45M Dec 29 04:30 suricata.rules\n"
	fake.ShowOutputs["file /var/log/suricata"] = "########## DIRECTORY LISTING ##########\nPath:\t /var/log/suricata\ntotal 4.0K\n" +
		"-rw-r--r-- 1 root 1.0K Dec 29 09:41 eve.json\n"
	fake.ShowOutputs["file /var/log/suricata/eve.json"] = "########## FILE INFO ##########\nPath:\t\t/var/log/suricata/eve.json\nType:\t\tJSON data\n" +
		"Owner:\t\troot:root\nPermissions:\t-rw-r--r--\nModified:\tTue Dec 29 09:41:12 2026\n\n########## FILE DATA ##########\n" +
		`{"timestamp":"2026-12-29T09:41:12.141837+0000","in_iface":"eth1","event_type":"alert","src_ip":"203.0.113.50","src_port":80,"dest_ip":"192.168.1.23","dest_port":54138,"proto":"TCP","alert":{"action":"allowed","signature_id":2100498,"signature":"GPL ATTACK_RESPONSE id check returned root","category":"Potentially Bad Traffic","severity":2}}` + "\n"

	service["config-sync"] = map[string]any{
		"mode":      "load",
		"secondary": map[string]any{"address": "192.168.1.3", "key": "mock-api-key", "timeout": "10"},
		"section": map[string]any{
			"firewall": set,
			"nat":      set,
			"policy":   set,
			"system":   map[string]any{"conntrack": set, "static-host-mapping": set},
		},
	}
}
