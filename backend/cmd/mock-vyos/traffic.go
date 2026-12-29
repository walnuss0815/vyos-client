package main

import (
	"strings"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// loadBalancingConfig returns two uplinks and a reverse proxy.
func loadBalancingConfig() map[string]any {
	return map[string]any{
		"wan": map[string]any{
			"flush-connections":  map[string]any{},
			"sticky-connections": map[string]any{"inbound": map[string]any{}},
			"interface-health": map[string]any{
				"eth0": map[string]any{
					"nexthop":       "dhcp",
					"failure-count": "3",
					"test": map[string]any{
						"0": map[string]any{"target": "192.0.2.53"},
						"1": map[string]any{"type": "ttl", "target": "198.51.100.53", "ttl-limit": "4", "resp-time": "2"},
						"2": map[string]any{"type": "user-defined", "test-script": "/config/scripts/check-uplink.sh"},
					},
				},
				"eth6": map[string]any{"nexthop": "198.51.100.1", "failure-count": "2", "success-count": "5"},
			},
			"rule": map[string]any{
				"10": map[string]any{
					"description":       "Internal networks",
					"inbound-interface": "eth1",
					"destination":       map[string]any{"address": "192.168.0.0/16"},
					"exclude":           map[string]any{},
				},
				"20": map[string]any{
					"description":       "Backups over LTE only in an emergency",
					"inbound-interface": "eth1",
					"protocol":          "tcp",
					"source":            map[string]any{"group": map[string]any{"address-group": "MOCK-SERVERS"}},
					"destination":       map[string]any{"port": "22,873"},
					"failover":          map[string]any{},
					"interface": map[string]any{
						"eth0": map[string]any{"weight": "10"},
						"eth6": map[string]any{},
					},
				},
				"100": map[string]any{
					"description":       "Everything else",
					"inbound-interface": "any",
					"interface": map[string]any{
						"eth0": map[string]any{"weight": "9"},
						"eth6": map[string]any{"weight": "1"},
					},
				},
			},
		},
		"haproxy": map[string]any{
			"global-parameters": map[string]any{
				"tls-version-min": "1.2",
				"logging":         map[string]any{"facility": map[string]any{"local0": map[string]any{"level": "notice"}}},
			},
			"service": map[string]any{
				"web": map[string]any{
					"description":            "Public websites",
					"port":                   "8443",
					"listen-address":         map[string]any{"192.0.2.10": map[string]any{}},
					"ssl":                    map[string]any{"certificate": "router"},
					"redirect-http-to-https": map[string]any{},
					"backend":                "webservers",
					"rule": map[string]any{
						"10": map[string]any{
							"domain-name": []any{"cloud.example.com", "files.example.com"},
							"set":         map[string]any{"backend": "cloud"},
						},
						"20": map[string]any{
							"url-path": map[string]any{"exact": "/old"},
							"set":      map[string]any{"redirect-location": "/new"},
						},
					},
					"http-response-headers": map[string]any{"X-Frame-Options": map[string]any{"value": "DENY"}},
					"http-compression": map[string]any{
						"algorithm": "gzip",
						"mime-type": []any{"text/html", "text/css"},
					},
				},
				"database": map[string]any{"port": "5432", "mode": "tcp", "backend": "postgres"},
			},
			"backend": map[string]any{
				"webservers": map[string]any{
					"description": "Two servers and a maintenance page",
					"balance":     "least-connection",
					"http-check": map[string]any{
						"method": "get",
						"uri":    "/health",
						"expect": map[string]any{"status": "200"},
					},
					"server": map[string]any{
						"web1":        map[string]any{"address": "192.168.1.10", "port": "8080", "check": map[string]any{}},
						"web2":        map[string]any{"address": "192.168.1.11", "port": "8080", "check": map[string]any{}},
						"maintenance": map[string]any{"address": "192.168.1.20", "port": "80", "backup": map[string]any{}},
					},
				},
				"cloud": map[string]any{
					"ssl":    map[string]any{"ca-certificate": "example-root"},
					"server": map[string]any{"cloud": map[string]any{"address": "192.168.20.5", "port": "443"}},
				},
				"postgres": map[string]any{
					"mode":         "tcp",
					"health-check": "pgsql",
					"server": map[string]any{
						"db1": map[string]any{"address": "192.168.20.21", "port": "5432", "check": map[string]any{"port": "5433"}},
						"db2": map[string]any{"address": "192.168.20.22", "port": "5432", "backup": map[string]any{}},
					},
				},
			},
		},
	}
}

// qosConfig returns a policy of each common type.
func qosConfig() map[string]any {
	return map[string]any{
		"interface": map[string]any{
			"eth0":    map[string]any{"egress": "WAN-OUT", "ingress": "WAN-IN"},
			"eth1.50": map[string]any{"egress": "GUESTS"},
		},
		"policy": map[string]any{
			"shaper": map[string]any{
				"WAN-OUT": map[string]any{
					"description": "Uplink, 40 Mbit",
					"bandwidth":   "38mbit",
					"class": map[string]any{
						"10": map[string]any{
							"description": "Phones",
							"bandwidth":   "10%",
							"ceiling":     "20%",
							"priority":    "1",
							"set-dscp":    "EF",
							"match-group": "VOICE",
						},
						"20": map[string]any{
							"description": "Video calls",
							"bandwidth":   "30%",
							"ceiling":     "100%",
							"priority":    "3",
							"match": map[string]any{
								"meetings":    map[string]any{"ip": map[string]any{"protocol": "udp", "destination": map[string]any{"port": "3478"}}},
								"meetings-v6": map[string]any{"ipv6": map[string]any{"protocol": "udp", "destination": map[string]any{"port": "3478"}}},
							},
						},
						"90": map[string]any{
							"description":       "Backups",
							"bandwidth":         "5%",
							"queue-type":        "random-detect",
							"maximum-threshold": "40",
							"minimum-threshold": "20",
							"match":             map[string]any{"nas": map[string]any{"ip": map[string]any{"source": map[string]any{"address": "192.168.1.10/32"}}}},
						},
					},
					"default": map[string]any{"bandwidth": "50%", "ceiling": "100%"},
				},
			},
			"shaper-hfsc": map[string]any{
				"BRANCH": map[string]any{
					"description": "Tunnel to the branch office",
					"bandwidth":   "20mbit",
					"class": map[string]any{
						"10": map[string]any{
							"description": "Phones",
							"linkshare":   map[string]any{"m2": "2mbit"},
							"realtime":    map[string]any{"m1": "4mbit", "d": "10", "m2": "2mbit"},
							"match-group": "VOICE",
						},
					},
					"default": map[string]any{"linkshare": map[string]any{"m2": "18mbit"}, "upperlimit": map[string]any{"m2": "19mbit"}},
				},
			},
			"limiter": map[string]any{
				"WAN-IN": map[string]any{
					"class": map[string]any{
						"10": map[string]any{
							"description": "New connections",
							"bandwidth":   "2mbit",
							"match": map[string]any{
								"syn": map[string]any{"ip": map[string]any{"protocol": "tcp", "tcp": map[string]any{"syn": map[string]any{}}}},
							},
						},
					},
					"default": map[string]any{"bandwidth": "240mbit", "burst": "300k"},
				},
			},
			"priority-queue": map[string]any{
				"LAB": map[string]any{
					"class": map[string]any{
						"1": map[string]any{"match": map[string]any{"arp": map[string]any{"ether": map[string]any{"protocol": "arp"}}}},
					},
				},
			},
			"cake": map[string]any{
				"GUESTS": map[string]any{
					"description":        "Fair for all guests",
					"bandwidth":          "50mbit",
					"flow-isolation":     "dual-dst-host",
					"flow-isolation-nat": map[string]any{},
				},
			},
			"rate-control": map[string]any{
				"CAMERAS": map[string]any{"bandwidth": "8mbit", "latency": "100"},
			},
		},
		"traffic-match-group": map[string]any{
			"VOICE": map[string]any{
				"description": "Phone calls",
				"match": map[string]any{
					"rtp": map[string]any{"ip": map[string]any{"dscp": "EF"}},
					"sip": map[string]any{"ip": map[string]any{"protocol": "udp", "destination": map[string]any{"port": "5060"}}},
				},
			},
			"OLD-PHONES": map[string]any{"match": map[string]any{"vlan": map[string]any{"vif": "30"}}},
		},
	}
}

// seedTrafficStatus populates the live state of load balancing and QoS.
func seedTrafficStatus(fake *testutil.FakeVyOS) {
	fake.ShowOutputs["wan-load-balance"] = "Interface: eth0\nStatus: active\nLast Status Change: 2026-12-03 08:12:31\n" +
		"Last Interface Success: 0:00:03.120000\nLast Interface Failure: N/A\nInterface Failures: 0\n\n" +
		"Interface: eth6\nStatus: failed\nLast Status Change: 2026-12-27 06:40:02\n" +
		"Last Interface Success: 2:15:00.500000\nLast Interface Failure: 0:00:04.810000\nInterface Failures: 2\n\n"
	fake.ShowOutputs["haproxy"] = formatTabulateTable(
		[]string{"Proxy name", "Role", "Status", "Req rate", "Resp time", "Last change"},
		[][]string{
			{"web", "FRONTEND", "OPEN", "12", "", ""},
			{"database", "FRONTEND", "OPEN", "0", "", ""},
			{"buildin_acme_certbot", "BACKEND", "UP", "", "0 ms", "23d5h"},
			{"webservers", "BACKEND", "UP", "", "23 ms", "23d5h"},
			{"cloud", "BACKEND", "UP", "", "41 ms", "23d5h"},
			{"postgres", "BACKEND", "UP", "", "0 ms", "23d5h"},
			{"webservers", "web1", "UP", "", "21 ms", "23d5h"},
			{"webservers", "web2", "DOWN", "", "0 ms", "2h15m"},
			{"webservers", "maintenance", "no check", "", "0 ms", "23d5h"},
			{"cloud", "cloud", "no check", "", "41 ms", "23d5h"},
			{"postgres", "db1", "UP", "", "0 ms", "23d5h"},
			{"postgres", "db2", "no check", "", "0 ms", "23d5h"},
		},
	)
	fake.ShowOutputs["qos cake interface eth1.50"] = cakeStatus
	fake.ShowOutputs["qos shaper interface eth0"] = strings.Repeat("-", 80) + "\nInterface: eth0\nPolicy Name: WAN-OUT\n\n" +
		formatTabulateTable(
			[]string{"Class", "Type", "Bandwidth", "Max. BW", "Bytes", "Pkts", "Drops", "Queued"},
			[][]string{
				{"root", "htb", "38.000 Mb", "38.000 Mb", "212.480 GB", "198231044", "0", "0"},
				{"10", "fq_codel", "3.800 Mb", "7.600 Mb", "4.112 GB", "21044112", "0", "0"},
				{"20", "fq_codel", "11.400 Mb", "38.000 Mb", "61.204 GB", "55120331", "1204", "0"},
				{"90", "red", "1.900 Mb", "1.900 Mb", "18.330 GB", "13220471", "88121", "12"},
				{"default", "fq_codel", "19.000 Mb", "38.000 Mb", "128.834 GB", "108846130", "40233", "3"},
			},
		)
}

const cakeStatus = `qdisc cake 1: root refcnt 2 bandwidth 50Mbit diffserv3 dual-dsthost nat nowash no-ack-filter split-gso rtt 100ms raw overhead 0
 Sent 84213377 bytes 96110 pkt (dropped 212, overlimits 140221 requeues 0)
 backlog 3028b 2p requeues 0
 memory used: 412Kb of 4Mb
 capacity estimate: 50Mbit
 min/max network layer size:           28 /    1500
 min/max overhead-adjusted size:       28 /    1500
 average network hdr offset:           14

                   Bulk  Best Effort        Voice
  thresh       3125Kbit       50Mbit    12500Kbit
  target            5ms          5ms          5ms
  interval        100ms        100ms        100ms
  pk_delay          0us       1.31ms         72us
  av_delay          0us        411us         18us
  sp_delay          0us         11us          4us
  backlog            0b        3028b           0b
  pkts                0        93871         2451
  bytes               0     83789006       745299
  way_inds            0           12            0
  way_miss            0          981           14
  way_cols            0            0            0
  drops               0          212            0
  marks               0            3            0
  ack_drop            0            0            0
  sp_flows            0            4            1
  bk_flows            0            1            0
  un_flows            0            0            0
  max_len             0         1514          590
  quantum           300         1514          381
`
