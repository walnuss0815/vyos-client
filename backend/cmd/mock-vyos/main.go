// Command mock-vyos runs backend/internal/testutil's fake VyOS REST
// server as a standalone, real HTTP process rather than an in-test
// httptest.Server, so it can be used as a docker-compose dependency for
// local testing of vyos-client without a real router.
//
// It is NOT a faithful VyOS emulator - it exists purely to let
// vyos-client's own HTTP surface (login, config read/write, commit/save)
// be exercised end-to-end locally. It is not part of the production
// image (see deploy/mock-vyos.Dockerfile, separate from deploy/Dockerfile).
package main

import (
	"encoding/json"
	"fmt"
	"log"
	"maps"
	"net/http"
	"os"
	"slices"
	"strings"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func main() {
	addr := os.Getenv("LISTEN_ADDR")
	if addr == "" {
		addr = ":8443"
	}
	key := os.Getenv("VYOS_API_KEY")
	if key == "" {
		key = "dev-key"
	}

	fake, handler := testutil.NewHandler(key)
	start := time.Now()
	seed(fake, key, func() time.Duration { return time.Since(start) })

	log.Printf("mock-vyos listening on %s (accepting API key %q)", addr, key)
	if err := http.ListenAndServe(addr, handler); err != nil { //nolint:gosec // plain HTTP is fine: dev-only, loopback/compose-network scoped.
		log.Fatal(err)
	}
}

// seed pre-populates a small, plausible-looking configuration so the
// Config Tree page has something to show on first run, instead of an
// empty tree. elapsed is the time since the mock started, which the
// moving values are computed from.
func seed(fake *testutil.FakeVyOS, apiKey string, elapsed func() time.Duration) {
	// Keep GET /info consistent with the seeded `system host-name`
	// below, rather than NewHandler's generic "vyos-test" default.
	fake.Info["hostname"] = "edge-router1"
	fake.Info["version"] = "2026.11.28-0014-rolling"
	// Most real routers don't have a login banner configured at all -
	// clear NewHandler's generic "Welcome to VyOS (fake)" default
	// rather than showing boilerplate that gives away it's a fake.
	fake.Info["banner"] = ""

	fake.Config["system"] = map[string]any{
		"host-name":     "edge-router1",
		"domain-name":   "example.com",
		"domain-search": []any{"example.com", "lan.example.com"},
		"name-server":   []any{"192.0.2.53", "2001:db8::53", "eth0"},
		"time-zone":     "Europe/Berlin",
		"static-host-mapping": map[string]any{
			"host-name": map[string]any{
				"fileserver": map[string]any{
					"inet":  []any{"192.168.1.10", "fd00:1234:5678::10"},
					"alias": []any{"files", "nas"},
				},
				"printer": map[string]any{"inet": "192.168.1.20"},
			},
		},
		"config-management": map[string]any{"commit-revisions": "100"},
		"update-check":      map[string]any{"url": "https://updates.example.com/version.json"},
		"syslog": map[string]any{
			"local": map[string]any{
				"facility": map[string]any{
					"all":    map[string]any{"level": "info"},
					"local7": map[string]any{"level": "debug"},
				},
			},
			"remote": map[string]any{
				"192.168.1.10": map[string]any{
					"facility": map[string]any{
						"all":  map[string]any{"level": "warning"},
						"auth": map[string]any{"level": "info"},
					},
					"protocol": "tcp",
					"port":     "1514",
				},
				"logs.example.com": map[string]any{
					"facility": map[string]any{"kern": map[string]any{}},
				},
			},
		},
		"login": map[string]any{
			"user": map[string]any{
				// A genuine sha512_crypt hash for the password
				// "admin" (generated independently via `mkpasswd -m
				// sha-512`, not by this project's own hashing code -
				// see backend/internal/auth's own test fixtures for
				// the same rationale). This is deliberately a REAL,
				// working hash, not a placeholder: with
				// AUTH_MODE=vyos-users being the default, this is
				// what makes `docker compose up` continue to work
				// out of the box with the documented admin/admin
				// login (see docs/development.md) - not just a
				// masking-demo value in the Config Tree page.
				"admin": map[string]any{
					"full-name": "Administrator",
					"authentication": map[string]any{
						"public-keys": map[string]any{
							"admin@laptop": map[string]any{
								"type": "ssh-ed25519",
								"key":  "AAAAC3NzaC1lZDI1NTE5AAAAIMockMockMockMockMockMockMockMockMockMockMoc",
							},
						},
						"encrypted-password": "$6$mockvyossalt1$7Pv0dKg5yqCXAQGl1UbioYLPKBjHs5lvGtkCgUtJBD47TkAbRACy.84.bI5qZBBbwmoJrBUR98Q8f6MC5az0N1",
					},
				},
				"backup": map[string]any{
					"full-name": "Nightly backup",
					"authentication": map[string]any{
						"public-keys": map[string]any{
							"backup@fileserver": map[string]any{
								"type":    "ssh-rsa",
								"key":     "AAAAB3NzaC1yc2EAAAADAQABAAABAQMockMockMockMockMockMockMockMockMock",
								"options": "from=&quot;192.168.1.10&quot;",
							},
						},
					},
				},
				"contractor": map[string]any{
					"full-name":      "External support",
					"disable":        map[string]any{},
					"authentication": map[string]any{"encrypted-password": "!"},
				},
			},
		},
	}
	fake.Config["interfaces"] = map[string]any{
		"ethernet": map[string]any{
			"eth0": map[string]any{
				"address":        []any{"dhcp"},
				"description":    "WAN",
				"dhcp-options":   map[string]any{"client-id": "customer-0815"},
				"dhcpv6-options": prefixDelegationConfig(),
				"ipv6":           map[string]any{"address": map[string]any{"autoconf": map[string]any{}}},
				"vif":            map[string]any{"7": map[string]any{"description": "DSL modem"}},
			},
			"eth1": map[string]any{
				"address":     []any{"192.168.1.1/24", "fd00:1234:5678::1/64"},
				"description": "LAN",
				"vif": map[string]any{
					"50": map[string]any{
						"address":     "192.168.50.1/24",
						"description": "Guests",
					},
					"60": map[string]any{
						"address":     "192.168.60.1/24",
						"description": "Cameras",
						"vrf":         "cameras",
						"disable":     map[string]any{},
					},
					"90": map[string]any{"address": "dhcp", "description": "Second provider"},
				},
			},
			"eth2": map[string]any{"description": "Switch, port 1"},
			"eth3": map[string]any{"description": "Switch, port 2"},
			"eth6": map[string]any{
				"address":     "198.51.100.2/30",
				"description": "Old LTE modem",
				"mtu":         "1400",
			},
			"eth4": map[string]any{
				"speed":   "1000",
				"duplex":  "full",
				"offload": map[string]any{"gro": map[string]any{}, "gso": map[string]any{}, "sg": map[string]any{}, "tso": map[string]any{}},
			},
			"eth7": map[string]any{"description": "Lab, second cable"},
			"eth8": map[string]any{"description": "Switch, port 3"},
			"eth9": map[string]any{"description": "Lab, test bench"},
		},
		"bonding": map[string]any{
			"bond0": map[string]any{
				"description": "Uplink to the switch",
				"address":     "192.168.2.1/24",
				"member":      map[string]any{"interface": []any{"eth2", "eth3", "eth8"}},
				"hash-policy": "layer3+4",
				"lacp-rate":   "fast",
				"mtu":         "9000",
				"vif": map[string]any{
					"20": map[string]any{"address": "192.168.20.1/24", "description": "Servers", "mtu": "9000"},
					"30": map[string]any{"address": []any{"192.168.30.1/24", "fd00:1234:5678:30::1/64"}, "description": "Phones"},
				},
			},
		},
		"bridge": map[string]any{
			"br0": map[string]any{
				"description": "Lab",
				"address":     "192.168.3.1/24",
				"enable-vlan": map[string]any{},
				"stp":         map[string]any{},
				"igmp":        map[string]any{"snooping": map[string]any{}},
				"member": map[string]any{
					"interface": map[string]any{
						"eth4": map[string]any{"priority": "10", "cost": "50", "native-vlan": "1", "allowed-vlan": []any{"70", "100-120"}},
						"eth7": map[string]any{"native-vlan": "1", "allowed-vlan": []any{"70", "100-120"}},
						"eth9": map[string]any{"native-vlan": "70", "isolated": map[string]any{}, "bpdu-guard": map[string]any{}},
					},
				},
				"vif": map[string]any{
					"70": map[string]any{"address": "192.168.70.1/24", "description": "Test devices"},
				},
			},
		},
		"vti": map[string]any{
			"vti0": map[string]any{"address": "10.255.0.1/30", "description": "Datacenter"},
		},
		"pppoe":     pppoeConfig(),
		"wireguard": wireGuardConfig(),
	}
	fake.Config["vrf"] = map[string]any{
		"name": map[string]any{"cameras": map[string]any{"table": "160"}},
	}
	fake.Config["service"] = map[string]any{
		"https": map[string]any{
			"api": map[string]any{
				"rest": map[string]any{},
				"keys": map[string]any{
					"id": map[string]any{
						"vyos-client": map[string]any{
							"key": apiKey,
						},
					},
				},
			},
		},
		"ntp": map[string]any{
			"server": map[string]any{
				"0.pool.ntp.org": map[string]any{
					"pool":   map[string]any{},
					"prefer": map[string]any{},
				},
				"ptbtime1.ptb.de": map[string]any{"nts": map[string]any{}},
				"192.168.1.10":    map[string]any{"noselect": map[string]any{}},
			},
			"allow-client":   map[string]any{"address": []any{"192.168.0.0/16", "fd00:1234:5678::/48"}},
			"listen-address": []any{"192.168.1.1", "fd00:1234:5678::1"},
		},
		"ssh": map[string]any{
			"port":                            "22",
			"listen-address":                  []any{"192.168.1.1"},
			"disable-password-authentication": map[string]any{},
			"dynamic-protection":              map[string]any{"threshold": "20", "allow-from": "192.168.1.0/24"},
		},
		"dhcp-relay": map[string]any{
			"listen-interface":   "eth1.60",
			"upstream-interface": "eth1",
			"server":             "192.168.1.10",
			"disable":            map[string]any{},
		},
		"dhcpv6-server": map[string]any{
			"global-parameters": map[string]any{"name-server": "fd00:1234:5678::1"},
			"shared-network-name": map[string]any{
				"LAN": map[string]any{
					"description": "Office",
					"option":      map[string]any{"domain-search": "lan.example.com"},
					"subnet": map[string]any{
						"fd00:1234:5678::/64": map[string]any{
							"subnet-id": "1",
							"range":     map[string]any{"1": map[string]any{"start": "fd00:1234:5678::100", "stop": "fd00:1234:5678::1ff"}},
							"static-mapping": map[string]any{
								"printer": map[string]any{"mac": "02:00:00:12:34:56", "ipv6-address": "fd00:1234:5678::20"},
								"nas": map[string]any{
									"duid":         "00:01:00:01:2a:bc:de:f0:02:00:00:12:34:57",
									"ipv6-address": "fd00:1234:5678::10",
								},
							},
						},
					},
				},
				"GUESTS": map[string]any{
					"subnet": map[string]any{
						"fd00:1234:5678:50::/64": map[string]any{
							"subnet-id": "3",
							"range":     map[string]any{"1": map[string]any{"prefix": "fd00:1234:5678:50::/64"}},
						},
					},
				},
				"ROUTERS": map[string]any{
					"description": "Prefixes for the branch offices",
					"subnet": map[string]any{
						"fd00:1234:5678:30::/64": map[string]any{
							"subnet-id": "2",
							"range":     map[string]any{"1": map[string]any{"prefix": "fd00:1234:5678:30::1000/116"}},
							"prefix-delegation": map[string]any{
								"prefix": map[string]any{"fd00:1234:9000::": map[string]any{"prefix-length": "48", "delegated-length": "56"}},
							},
						},
					},
				},
			},
		},
		"router-advert": map[string]any{
			"interface": map[string]any{
				"eth1": map[string]any{
					"prefix": map[string]any{
						"fd00:1234:5678::/64": map[string]any{},
						"2001:db8:1::/64":     map[string]any{"valid-lifetime": "infinity", "preferred-lifetime": "7200"},
					},
					"name-server":       "fd00:1234:5678::1",
					"dnssl":             "lan.example.com",
					"other-config-flag": map[string]any{},
				},
				"bond0.30": map[string]any{
					"prefix": map[string]any{
						"fd00:1234:5678:30::/64": map[string]any{"no-autonomous-flag": map[string]any{}},
					},
					"route":          map[string]any{"fd00:1234::/32": map[string]any{"route-preference": "high"}},
					"managed-flag":   map[string]any{},
					"no-send-advert": map[string]any{},
				},
			},
		},
		"dns": map[string]any{
			"forwarding": map[string]any{
				"listen-address": []any{"192.168.1.1", "fd00:1234:5678::1"},
				"allow-from":     []any{"192.168.0.0/16", "fd00:1234:5678::/48"},
				"name-server": map[string]any{
					"192.0.2.53":   map[string]any{},
					"2001:db8::53": map[string]any{"port": "5353"},
				},
				"cache-size": "20000",
				"domain": map[string]any{
					"corp.example.com": map[string]any{
						"name-server": map[string]any{
							"10.20.0.53": map[string]any{},
							"10.20.1.53": map[string]any{},
						},
						"addnta": map[string]any{},
					},
					"example.org": map[string]any{
						"name-server":       map[string]any{"192.168.1.10": map[string]any{"port": "5300"}},
						"recursion-desired": map[string]any{},
					},
				},
			},
			"dynamic": map[string]any{
				"name": map[string]any{
					"home": map[string]any{
						"description": "VPN of the office",
						"protocol":    "cloudflare",
						"address":     map[string]any{"interface": "eth0"},
						"host-name":   []any{"vpn.example.com", "office.example.com"},
						"zone":        "example.com",
						"password":    "mock-token",
					},
					"own-dns": map[string]any{
						"protocol":  "nsupdate",
						"address":   map[string]any{"web": map[string]any{"url": "https://ip.example.net"}},
						"host-name": "router.example.org",
						"server":    "ns1.example.org",
						"zone":      "example.org",
						"key":       "/config/auth/example-org.key",
					},
				},
			},
		},
		"snmp": map[string]any{
			"contact":        "noc@example.com",
			"location":       "Rack 3",
			"listen-address": map[string]any{"192.168.1.1": map[string]any{}},
			"community": map[string]any{
				"mock-monitoring": map[string]any{"client": "192.168.1.10"},
				"mock-legacy":     map[string]any{"authorization": "rw", "network": "192.168.20.0/24"},
			},
			"trap-target": map[string]any{"192.168.1.10": map[string]any{"community": "mock-traps"}},
			"v3": map[string]any{
				"engineid": "80001f88800123456789abcdef",
				"view": map[string]any{
					"everything": map[string]any{
						"oid": map[string]any{"1": map[string]any{}},
					},
					"interfaces": map[string]any{
						"oid": map[string]any{
							"1.3.6.1.2.1.2":  map[string]any{},
							"1.3.6.1.2.1.31": map[string]any{"exclude": "1.3.6.1.2.1.31.1.4"},
						},
					},
				},
				"group": map[string]any{
					"monitoring": map[string]any{"view": "everything", "seclevel": "priv"},
					"billing":    map[string]any{"view": "interfaces", "seclevel": "auth"},
				},
				"user": map[string]any{
					"zabbix": map[string]any{
						"group":   "monitoring",
						"auth":    map[string]any{"type": "sha", "encrypted-password": "0123456789abcdef"},
						"privacy": map[string]any{"type": "aes", "encrypted-password": "0123456789abcdef"},
					},
				},
				"trap-target": map[string]any{
					"192.168.1.11": map[string]any{
						"user":    "zabbix",
						"type":    "trap",
						"auth":    map[string]any{"type": "sha", "plaintext-password": "mock-password"},
						"privacy": map[string]any{"type": "aes", "plaintext-password": "mock-password"},
					},
				},
			},
		},
		"broadcast-relay": map[string]any{
			"id": map[string]any{
				"1": map[string]any{
					"description": "Wake-on-LAN",
					"port":        "9",
					"interface":   []any{"eth1", "eth1.50", "bond0.20"},
				},
				"2": map[string]any{
					"description": "Games",
					"port":        "6112",
					"interface":   []any{"eth1", "bond0"},
					"address":     "192.168.1.1",
					"disable":     map[string]any{},
				},
			},
		},
		"lldp": map[string]any{
			"interface": map[string]any{
				"eth1": map[string]any{
					"location": map[string]any{
						"coordinate-based": map[string]any{"latitude": "52.516274N", "longitude": "13.377704E"},
					},
				},
				"bond0": map[string]any{"mode": "tx"},
				"eth0":  map[string]any{"mode": "disable"},
			},
			"legacy-protocols":   map[string]any{"cdp": map[string]any{}},
			"management-address": "192.168.1.1",
		},
		"ndp-proxy": map[string]any{
			"interface": map[string]any{
				"eth0": map[string]any{
					"prefix": map[string]any{
						"2001:db8:1::/64": map[string]any{"mode": "interface", "interface": "eth1"},
						"2001:db8:2::/64": map[string]any{"mode": "auto"},
					},
				},
			},
		},
		"event-handler": map[string]any{
			"event": map[string]any{
				"link-down": map[string]any{
					"filter": map[string]any{"pattern": "eth0: .* link down", "syslog-identifier": "kernel"},
					"script": map[string]any{
						"path":      "/config/scripts/notify.sh",
						"arguments": "--urgent",
						"environment": map[string]any{
							"CHANNEL":   map[string]any{"value": "network"},
							"API_TOKEN": map[string]any{"value": "mock-token"},
						},
					},
				},
				"ssh-login": map[string]any{
					"filter": map[string]any{"pattern": "Accepted publickey for", "syslog-identifier": "sshd"},
					"script": map[string]any{"path": "/config/scripts/log-login.sh"},
				},
			},
		},
		"monitoring": map[string]any{
			"prometheus": map[string]any{
				"node-exporter": map[string]any{
					"listen-address": "192.168.1.1",
					"collectors":     map[string]any{"textfile": map[string]any{}},
				},
				"frr-exporter": map[string]any{
					"listen-address": "192.168.1.1",
					"collector": map[string]any{
						"bgp":             map[string]any{"peer-group": map[string]any{}},
						"detailed-routes": map[string]any{},
					},
				},
			},
			"zabbix-agent": map[string]any{
				"server":        "192.168.1.10",
				"server-active": map[string]any{"192.168.1.10": map[string]any{"port": "10051"}},
				"host-name":     "edge-router1",
				"authentication": map[string]any{
					"mode": "pre-shared-secret",
					"psk":  map[string]any{"id": "edge-router1", "secret": "0123456789abcdef0123456789abcdef"},
				},
			},
		},
		"dhcp-server": map[string]any{
			"shared-network-name": map[string]any{
				"LAN": map[string]any{
					"authoritative": map[string]any{},
					"option": map[string]any{
						"name-server":   []any{"192.168.1.1", "192.0.2.53"},
						"domain-name":   "lan.example.com",
						"domain-search": []any{"lan.example.com", "example.com"},
						"ntp-server":    "192.168.1.1",
					},
					"subnet": map[string]any{
						"192.168.1.0/24": map[string]any{
							"subnet-id": "1",
							"lease":     "43200",
							"option":    map[string]any{"default-router": "192.168.1.1"},
							"exclude":   "192.168.1.60",
							"range": map[string]any{
								"0": map[string]any{"start": "192.168.1.50", "stop": "192.168.1.150"},
								"1": map[string]any{"start": "192.168.1.200", "stop": "192.168.1.250"},
							},
							"static-mapping": map[string]any{
								"printer":  map[string]any{"mac": "02:00:00:12:34:56", "ip-address": "192.168.1.20"},
								"nas":      map[string]any{"mac": "02:00:00:12:34:57", "ip-address": "192.168.1.10"},
								"tv":       map[string]any{"mac": "02:00:00:12:34:58"},
								"doorbell": map[string]any{"duid": "00:01:00:01:2a:bc:de:f0:02:00:00:12:34:59", "ip-address": "192.168.1.21"},
							},
						},
					},
				},
				"GUESTS": map[string]any{
					"subnet": map[string]any{
						"192.168.50.0/24": map[string]any{
							"subnet-id": "2",
							"lease":     "3600",
							"option":    map[string]any{"default-router": "192.168.50.1", "name-server": "192.0.2.53"},
							"range":     map[string]any{"0": map[string]any{"start": "192.168.50.100", "stop": "192.168.50.149"}},
						},
					},
				},
				"PHONES": map[string]any{
					"subnet": map[string]any{
						"192.168.30.0/24": map[string]any{
							"subnet-id": "3",
							"option":    map[string]any{"default-router": "192.168.30.1"},
							"range":     map[string]any{"0": map[string]any{"start": "192.168.30.100", "stop": "192.168.30.109"}},
						},
					},
				},
				"LAB": map[string]any{
					"disable": map[string]any{},
					"subnet": map[string]any{
						"192.168.70.0/24": map[string]any{
							"subnet-id":      "4",
							"static-mapping": map[string]any{"testbed": map[string]any{"mac": "02:00:00:12:34:60", "ip-address": "192.168.70.10"}},
						},
					},
				},
			},
		},
		"mdns": map[string]any{
			"repeater": map[string]any{
				"interface":     []any{"eth1", "eth1.50"},
				"ip-version":    "ipv4",
				"allow-service": []any{"_ipp._tcp", "_airplay._tcp"},
			},
		},
		"conntrack-sync": map[string]any{
			"accept-protocol":    []any{"tcp", "udp", "icmp"},
			"expect-sync":        "ftp",
			"failover-mechanism": map[string]any{"vrrp": map[string]any{"sync-group": "GATEWAY"}},
			"interface":          map[string]any{"eth1": map[string]any{"peer": "192.168.1.3"}},
			"ignore-address":     []any{"192.168.1.2", "192.168.1.3"},
		},
		"console-server": map[string]any{
			"device": map[string]any{
				"ttyS1": map[string]any{
					"description": "Core switch",
					"alias":       "core-switch",
					"speed":       "9600",
					"ssh":         map[string]any{"port": "2201"},
				},
				"usb0b1.2p1.0": map[string]any{
					"description": "Backup firewall",
					"speed":       "115200",
				},
			},
		},
		"tftp-server": map[string]any{
			"directory": "/config/tftp",
			"listen-address": map[string]any{
				"192.168.1.1":  map[string]any{},
				"192.168.50.1": map[string]any{},
			},
		},
	}
	fake.Config["high-availability"] = map[string]any{
		"vrrp": map[string]any{
			"group": map[string]any{
				"LAN": map[string]any{
					"description":    "Gateway of the LAN",
					"interface":      "eth1",
					"vrid":           "10",
					"priority":       "200",
					"address":        map[string]any{"192.168.1.254/24": map[string]any{}},
					"authentication": map[string]any{"type": "plaintext-password", "password": "mockpass"},
				},
				"GUESTS": map[string]any{
					"description": "Gateway of the guests",
					"interface":   "eth1.50",
					"vrid":        "50",
					"priority":    "200",
					"address":     map[string]any{"192.168.50.254/24": map[string]any{}},
				},
				"LAN-V6": map[string]any{
					"interface":        "eth1",
					"vrid":             "16",
					"address":          map[string]any{"fe80::1/64": map[string]any{}},
					"excluded-address": map[string]any{"fd00:1234:5678::fe/64": map[string]any{}},
					"disable":          map[string]any{},
				},
			},
			"sync-group": map[string]any{
				"GATEWAY": map[string]any{
					"member":       []any{"LAN", "GUESTS"},
					"health-check": map[string]any{"ping": "203.0.113.1", "interval": "10"},
				},
			},
		},
	}
	fake.Config["policy"] = map[string]any{
		"prefix-list": map[string]any{
			"OWN-NETWORKS": map[string]any{
				"description": "Announced to the provider",
				"rule": map[string]any{
					"10": map[string]any{"action": "permit", "prefix": "203.0.113.0/24"},
					"20": map[string]any{"action": "permit", "prefix": "198.51.100.0/24", "le": "26", "description": "Also in parts"},
				},
			},
			"BOGONS": map[string]any{
				"description": "Never valid on the internet",
				"rule": map[string]any{
					"10": map[string]any{"action": "deny", "prefix": "10.0.0.0/8", "le": "32"},
					"20": map[string]any{"action": "deny", "prefix": "192.168.0.0/16", "le": "32"},
					"30": map[string]any{"action": "permit", "prefix": "0.0.0.0/0", "ge": "8", "le": "24"},
				},
			},
		},
		"prefix-list6": map[string]any{
			"OWN-NETWORKS-V6": map[string]any{
				"rule": map[string]any{
					"10": map[string]any{"action": "permit", "prefix": "2001:db8::/32", "ge": "48", "le": "64"},
				},
			},
		},
		"as-path-list": map[string]any{
			"PROVIDER": map[string]any{
				"description": "Routes from the provider itself",
				"rule": map[string]any{
					"10": map[string]any{"action": "permit", "regex": "^64501$"},
					"20": map[string]any{"action": "permit", "regex": "^64501_[0-9]+$", "description": "And its customers"},
				},
			},
		},
		"community-list": map[string]any{
			"BACKUP-PATH": map[string]any{
				"rule": map[string]any{
					"10": map[string]any{"action": "permit", "regex": "64500:80"},
				},
			},
		},
		"large-community-list": map[string]any{
			"CUSTOMERS": map[string]any{
				"rule": map[string]any{
					"10": map[string]any{"action": "permit", "regex": "64500:1:.*"},
				},
			},
		},
		"route-map": map[string]any{
			"PROVIDER-IN": map[string]any{
				"description": "What we accept from the provider",
				"rule": map[string]any{
					"10": map[string]any{
						"action": "permit",
						"match":  map[string]any{"community": map[string]any{"community-list": "BACKUP-PATH"}},
						"set":    map[string]any{"local-preference": "80", "community": map[string]any{"add": []any{"64500:80", "no-export"}}},
					},
					"20": map[string]any{
						"action":      "permit",
						"description": "Everything valid",
						"match":       map[string]any{"ip": map[string]any{"address": map[string]any{"prefix-list": "BOGONS"}}},
						"set":         map[string]any{"local-preference": "100"},
					},
				},
			},
			"PROVIDER-OUT": map[string]any{
				"description": "What we announce",
				"rule": map[string]any{
					"10": map[string]any{
						"action": "permit",
						"match":  map[string]any{"ip": map[string]any{"address": map[string]any{"prefix-list": "OWN-NETWORKS"}}},
						"set":    map[string]any{"as-path": map[string]any{"prepend": "64500 64500"}, "ip-next-hop": "203.0.113.50"},
					},
					"100": map[string]any{"action": "deny"},
				},
			},
		},
		"local-route": map[string]any{
			"rule": map[string]any{
				"10": map[string]any{
					"destination": map[string]any{"address": []any{"10.20.0.0/16", "10.30.0.0/16"}},
					"set":         map[string]any{"table": "main"},
				},
				"20": map[string]any{
					"source":   map[string]any{"address": "192.168.50.0/24"},
					"protocol": "tcp",
					"set":      map[string]any{"table": "100"},
				},
				"30": map[string]any{
					"fwmark":            "7",
					"inbound-interface": "eth1",
					"set":               map[string]any{"table": "100"},
				},
			},
		},
		"local-route6": map[string]any{
			"rule": map[string]any{
				"10": map[string]any{
					"source": map[string]any{"address": "fd00:1234:5678::/64"},
					"set":    map[string]any{"table": "100"},
				},
			},
		},
	}
	fake.Config["pki"] = pkiConfig(time.Now())
	fake.Config["vpn"] = vpnConfig()
	fake.Config["load-balancing"] = loadBalancingConfig()
	fake.Config["qos"] = qosConfig()
	fake.Config["protocols"] = map[string]any{
		"static": map[string]any{
			"route": map[string]any{
				"0.0.0.0/0": map[string]any{
					"next-hop": map[string]any{
						"203.0.113.1":  map[string]any{},
						"198.51.100.1": map[string]any{"distance": "10"},
					},
				},
				"10.20.0.0/16": map[string]any{
					"next-hop":  map[string]any{"192.168.2.20": map[string]any{}, "192.168.2.21": map[string]any{"disable": map[string]any{}}},
					"blackhole": map[string]any{"distance": "250"},
				},
				"10.30.0.0/16": map[string]any{"interface": map[string]any{"wg0": map[string]any{}}},
				"100.64.0.0/10": map[string]any{
					"reject": map[string]any{"tag": "64"},
				},
				"192.0.2.53/32": map[string]any{"dhcp-interface": "eth0"},
			},
			"route6": map[string]any{
				"fd00:1234:9999::/48": map[string]any{
					"next-hop": map[string]any{"fd00:1234:5678::20": map[string]any{}},
				},
				"2001:db8::/32": map[string]any{"blackhole": map[string]any{}},
			},
		},
		"bgp": map[string]any{
			"system-as":  "64500",
			"parameters": map[string]any{"router-id": "203.0.113.50"},
			"neighbor": map[string]any{
				"203.0.113.1": map[string]any{
					"remote-as":   "64501",
					"description": "Provider",
					"password":    "mock-bgp-password",
					"address-family": map[string]any{
						"ipv4-unicast": map[string]any{
							"route-map":            map[string]any{"import": "PROVIDER-IN", "export": "PROVIDER-OUT"},
							"soft-reconfiguration": map[string]any{"inbound": map[string]any{}},
							"maximum-prefix":       "1000000",
						},
					},
				},
				"192.168.2.20": map[string]any{"peer-group": "BRANCHES", "description": "Branch office Hamburg"},
				"192.168.2.21": map[string]any{"peer-group": "BRANCHES", "description": "Branch office Munich", "shutdown": map[string]any{}},
				"eth4": map[string]any{
					"interface":      map[string]any{"v6only": map[string]any{"remote-as": "external"}},
					"description":    "Lab switch",
					"address-family": map[string]any{"ipv6-unicast": map[string]any{}},
				},
			},
			"listen": map[string]any{"range": map[string]any{"192.168.30.0/24": map[string]any{"peer-group": "BRANCHES"}}},
			"peer-group": map[string]any{
				"BRANCHES": map[string]any{
					"remote-as":     "64510",
					"update-source": "bond0",
					"address-family": map[string]any{
						"ipv4-unicast": map[string]any{"nexthop-self": map[string]any{}},
						"ipv6-unicast": map[string]any{},
					},
				},
			},
			"address-family": map[string]any{
				"ipv4-unicast": map[string]any{
					"network":      map[string]any{"203.0.113.0/24": map[string]any{}, "198.51.100.0/24": map[string]any{}},
					"redistribute": map[string]any{"connected": map[string]any{}, "static": map[string]any{"metric": "100"}},
				},
				"ipv6-unicast": map[string]any{
					"network": map[string]any{"2001:db8::/32": map[string]any{}},
				},
			},
		},
		"ospf": map[string]any{
			"parameters": map[string]any{"router-id": "192.168.2.1"},
			"auto-cost":  map[string]any{"reference-bandwidth": "10000"},
			"area": map[string]any{
				"0": map[string]any{"network": []any{"192.168.2.0/24", "192.168.20.0/24"}, "authentication": "md5"},
				"10": map[string]any{
					"network":   "192.168.3.0/24",
					"area-type": map[string]any{"stub": map[string]any{"no-summary": map[string]any{}}},
					"range":     map[string]any{"192.168.0.0/18": map[string]any{"cost": "20"}},
				},
			},
			"interface": map[string]any{
				"bond0": map[string]any{
					"cost": "10",
					"authentication": map[string]any{
						"md5": map[string]any{
							"key-id": map[string]any{
								"1": map[string]any{"md5-key": "mock-old-key"},
								"2": map[string]any{"md5-key": "mock-new-key"},
							},
						},
					},
				},
				"bond0.20": map[string]any{"passive": map[string]any{}},
				"br0":      map[string]any{"network": "point-to-point", "hello-interval": "5", "dead-interval": "20"},
			},
			"redistribute":        map[string]any{"static": map[string]any{"metric": "50", "metric-type": "1"}},
			"default-information": map[string]any{"originate": map[string]any{"always": map[string]any{}}},
		},
		"ospfv3": map[string]any{
			"area": map[string]any{
				"0": map[string]any{"range": map[string]any{"fd00:1234:5678::/48": map[string]any{}}},
			},
			"interface": map[string]any{
				"bond0.30": map[string]any{"area": "0"},
				"eth1":     map[string]any{"area": "0", "passive": map[string]any{}},
			},
			"redistribute": map[string]any{"connected": map[string]any{}},
		},
	}
	fake.Config["container"] = map[string]any{
		"name": map[string]any{
			"vyos-client": map[string]any{
				"image":               "ghcr.io/walnuss0815/vyos-client:1.0.0",
				"description":         "This web interface",
				"allow-host-networks": map[string]any{},
				"environment": map[string]any{
					"VYOS_API_URL":   map[string]any{"value": "https://127.0.0.1:8443"},
					"VYOS_API_KEY":   map[string]any{"value": "mock-api-key"},
					"SESSION_SECRET": map[string]any{"value": "mock-session-secret"},
				},
			},
			"web": map[string]any{
				"image":       "docker.io/library/nginx:1.27",
				"description": "Status page",
				"restart":     "always",
				"memory":      "256",
				"network":     map[string]any{"SERVICES": map[string]any{"address": "172.20.0.10"}},
				"port": map[string]any{
					"http":  map[string]any{"source": "8080", "destination": "80"},
					"https": map[string]any{"source": "8443", "destination": "443", "listen-address": []any{"192.168.1.1"}},
				},
				"volume": map[string]any{
					"config": map[string]any{"source": "/config/web/nginx.conf", "destination": "/etc/nginx/nginx.conf", "mode": "ro"},
					"cache":  map[string]any{"source": "/var/cache/web", "destination": "/var/cache/nginx"},
				},
				"environment":  map[string]any{"TZ": map[string]any{"value": "Europe/Berlin"}},
				"label":        map[string]any{"com.example.team": map[string]any{"value": "network"}},
				"health-check": map[string]any{"command": "curl -f http://localhost", "interval": "30", "retry": "3"},
			},
			"database": map[string]any{
				"image":       "docker.io/library/postgres:16",
				"disable":     map[string]any{},
				"network":     map[string]any{"SERVICES": map[string]any{}},
				"volume":      map[string]any{"data": map[string]any{"source": "/config/postgres", "destination": "/var/lib/postgresql/data"}},
				"environment": map[string]any{"POSTGRES_PASSWORD": map[string]any{"value": "mock-database-password"}},
			},
			"sensor": map[string]any{
				"image":      "docker.io/example/sensor:2.4.1",
				"privileged": map[string]any{},
				"capability": []any{"net-admin", "net-raw"},
				"network":    map[string]any{"IOT": map[string]any{}},
				"device":     map[string]any{"usb": map[string]any{"source": "/dev/ttyUSB0", "destination": "/dev/ttyUSB0"}},
			},
			"metrics": map[string]any{
				"image":        "docker.io/example/metrics:3.1",
				"description":  "Graphs of the network",
				"network":      map[string]any{"SERVICES": map[string]any{}},
				"port":         map[string]any{"http": map[string]any{"source": "3000", "destination": "3000"}},
				"health-check": map[string]any{"command": "curl -f http://localhost:3000/health", "interval": "30", "retry": "3"},
			},
		},
		"network": map[string]any{
			"SERVICES": map[string]any{
				"description": "Services on the router",
				"prefix":      []any{"172.20.0.0/24", "fd00:20::/64"},
				"gateway":     "172.20.0.1",
			},
			"IOT": map[string]any{
				"description": "Directly in the LAN",
				"prefix":      "192.168.1.0/24",
				"type":        map[string]any{"macvlan": map[string]any{"mode": "bridge", "parent": "eth1"}},
			},
		},
		"registry": map[string]any{
			"docker.io": map[string]any{
				"mirror": map[string]any{"host-name": "mirror.example.com", "port": "5000"},
			},
			"registry.example.com": map[string]any{
				"authentication": map[string]any{"username": "edge-router1", "password": "mock-registry-password"},
			},
			"test.example.com": map[string]any{
				"insecure": map[string]any{},
				"disable":  map[string]any{},
			},
		},
	}
	fake.Config["firewall"] = map[string]any{
		"zone": map[string]any{
			"LAN": map[string]any{
				"description":    "Main LAN",
				"member":         map[string]any{"interface": "eth1"},
				"default-action": "drop",
				"from": map[string]any{
					"WAN":   map[string]any{"firewall": map[string]any{"name": "WAN-LAN-v4", "ipv6-name": "WAN-LAN-v6"}},
					"LOCAL": map[string]any{"firewall": map[string]any{"name": "ALLOW-ALL-v4", "ipv6-name": "ALLOW-ALL-v6"}},
				},
			},
			"WAN": map[string]any{
				"member":         map[string]any{"interface": "eth0"},
				"default-action": "drop",
				"default-log":    map[string]any{},
				"from": map[string]any{
					"LAN":   map[string]any{"firewall": map[string]any{"name": "ALLOW-ALL-v4", "ipv6-name": "ALLOW-ALL-v6"}},
					"LOCAL": map[string]any{"firewall": map[string]any{"name": "ALLOW-ALL-v4"}},
				},
			},
			"LOCAL": map[string]any{
				"description":    "The router itself",
				"local-zone":     map[string]any{},
				"default-action": "drop",
				"from": map[string]any{
					"LAN": map[string]any{"firewall": map[string]any{"name": "LAN-LOCAL-v4"}},
				},
			},
		},
		"group": map[string]any{
			"address-group": map[string]any{
				"MOCK-SERVERS": map[string]any{
					"address":     []any{"192.168.1.10", "192.168.1.11"},
					"description": "Example servers",
				},
			},
			"network-group": map[string]any{
				"BRANCH-OFFICES": map[string]any{
					"network":     []any{"10.20.0.0/16", "10.30.0.0/16"},
					"description": "Reached over the VPN",
				},
			},
			"port-group": map[string]any{
				"WEB-PORTS": map[string]any{
					"port": []any{"80", "443"},
				},
			},
			"ipv6-address-group": map[string]any{
				"MOCK-SERVERS-6": map[string]any{
					"address":     []any{"fd00:1234:5678::10", "fd00:1234:5678::11"},
					"description": "Example servers",
				},
			},
			"interface-group": map[string]any{
				"TRUSTED": map[string]any{"interface": []any{"eth1", "eth1.50"}},
			},
			"mac-group": map[string]any{
				"PRINTERS": map[string]any{"mac-address": "52:54:00:12:34:56"},
			},
			"domain-group": map[string]any{
				"UPDATES": map[string]any{"address": []any{"deb.example.com", "updates.example.com"}},
			},
			"dynamic-group": map[string]any{
				"address-group":      map[string]any{"SCANNERS": map[string]any{"description": "Blocked for an hour"}},
				"ipv6-address-group": map[string]any{"SCANNERS-6": map[string]any{}},
			},
		},
		"ipv4": map[string]any{
			"input": map[string]any{
				"filter": map[string]any{
					"default-action": "drop",
					"rule": map[string]any{
						"10": map[string]any{
							"action":      "accept",
							"description": "Allow established/related",
							"state":       []any{"established", "related"},
						},
						"20": map[string]any{
							"action":            "accept",
							"description":       "Management from the LAN",
							"protocol":          "tcp",
							"inbound-interface": map[string]any{"group": "TRUSTED"},
							"destination":       map[string]any{"port": "22,443"},
						},
						"30": map[string]any{
							"action":      "accept",
							"description": "Ping, but not too often",
							"protocol":    "icmp",
							"icmp":        map[string]any{"type-name": "echo-request"},
							"limit":       map[string]any{"rate": "5/second"},
						},
						"40": map[string]any{
							"action":            "drop",
							"description":       "Remember port scanners",
							"protocol":          "tcp",
							"inbound-interface": map[string]any{"name": "eth0"},
							"destination":       map[string]any{"port": "23"},
							"add-address-to-group": map[string]any{
								"source-address": map[string]any{"address-group": "SCANNERS", "timeout": "1h"},
							},
						},
					},
				},
			},
			"name": map[string]any{
				"WAN-LAN-v4": map[string]any{
					"default-action": "drop",
					"description":    "WAN to LAN",
					"rule": map[string]any{
						"10": map[string]any{
							"action":      "accept",
							"protocol":    "tcp",
							"description": "Allow web to servers",
							"destination": map[string]any{
								"port":  "443",
								"group": map[string]any{"address-group": "MOCK-SERVERS"},
							},
						},
						"20": map[string]any{
							"action":      "jump",
							"jump-target": "BRANCHES-v4",
							"description": "Branch offices",
							"source":      map[string]any{"group": map[string]any{"network-group": "BRANCH-OFFICES"}},
						},
						"30": map[string]any{
							"action":      "drop",
							"description": "Known attackers",
							"source":      map[string]any{"address": "198.51.100.0/24"},
							"log":         map[string]any{},
							"disable":     map[string]any{},
						},
					},
				},
				"BRANCHES-v4": map[string]any{
					"default-action": "return",
					"description":    "What the branch offices may use",
					"rule": map[string]any{
						"10": map[string]any{"action": "accept", "protocol": "tcp_udp", "destination": map[string]any{"port": "53"}},
					},
				},
				"LAN-LOCAL-v4": map[string]any{
					"default-action": "accept",
				},
				"ALLOW-ALL-v4": map[string]any{
					"default-action": "accept",
				},
			},
		},
		"ipv6": map[string]any{
			"name": map[string]any{
				"WAN-LAN-v6": map[string]any{
					"default-action": "drop",
					"description":    "WAN to LAN",
					"rule": map[string]any{
						"10": map[string]any{
							"action":      "accept",
							"protocol":    "tcp",
							"description": "Allow web to servers",
							"destination": map[string]any{
								"port":  "443",
								"group": map[string]any{"address-group": "MOCK-SERVERS-6"},
							},
						},
						"20": map[string]any{
							"action":   "accept",
							"protocol": "ipv6-icmp",
							"icmpv6":   map[string]any{"type-name": "echo-request"},
						},
					},
				},
				"ALLOW-ALL-v6": map[string]any{
					"default-action": "accept",
				},
			},
		},
		"global-options": map[string]any{
			"all-ping":    "enable",
			"syn-cookies": "enable",
			"state-policy": map[string]any{
				"established": map[string]any{"action": "accept"},
				"related":     map[string]any{"action": "accept"},
				"invalid":     map[string]any{"action": "drop"},
			},
		},
	}
	fake.Config["nat"] = map[string]any{
		"source": map[string]any{
			"rule": map[string]any{
				"10": map[string]any{
					"description":        "No NAT to branch offices",
					"outbound-interface": map[string]any{"name": "eth0"},
					"source":             map[string]any{"address": "192.168.1.0/24"},
					"destination":        map[string]any{"group": map[string]any{"network-group": "BRANCH-OFFICES"}},
					"exclude":            map[string]any{},
				},
				"20": map[string]any{
					"description":        "LAN to WAN",
					"outbound-interface": map[string]any{"name": "eth0"},
					"source":             map[string]any{"address": "192.168.1.0/24"},
					"translation":        map[string]any{"address": "masquerade"},
				},
				"30": map[string]any{
					"description":        "Guests to WAN",
					"outbound-interface": map[string]any{"name": "eth0"},
					"source":             map[string]any{"address": "192.168.50.0/24"},
					"translation":        map[string]any{"address": "masquerade"},
					"disable":            map[string]any{},
				},
			},
		},
		"destination": map[string]any{
			"rule": map[string]any{
				"10": map[string]any{
					"description":       "Web server",
					"inbound-interface": map[string]any{"name": "eth0"},
					"protocol":          "tcp",
					"destination":       map[string]any{"group": map[string]any{"port-group": "WEB-PORTS"}},
					"translation":       map[string]any{"address": "192.168.1.10"},
				},
				"20": map[string]any{
					"description":       "SSH to the backup server",
					"inbound-interface": map[string]any{"name": "eth0"},
					"protocol":          "tcp",
					"source":            map[string]any{"address": "198.51.100.0/24"},
					"destination":       map[string]any{"port": "2222"},
					"translation":       map[string]any{"address": "192.168.1.11", "port": "22"},
				},
			},
		},
		"static": map[string]any{
			"rule": map[string]any{
				"10": map[string]any{
					"description":       "Phone system",
					"inbound-interface": "eth0",
					"destination":       map[string]any{"address": "203.0.113.20"},
					"translation":       map[string]any{"address": "192.168.1.30"},
				},
			},
		},
	}

	seedFirewallRules(fake)
	seedDNSRecords(fake)
	seedPolicyRoutes(fake)
	seedRoutePolicies(fake)
	seedPageOptions(fake)
	seedFirewallGroups(fake)
	seedFirewallChains(fake)
	seedIPv6NAT(fake)
	seedNATOptions(fake)
	seedShowOutputs(fake, elapsed)
	seedTrafficStatus(fake)
	seedVPNStatus(fake)
	seedRuleHits(fake)
	seedBGP(fake)
	seedRoutingNeighbors(fake)
	seedFailoverRoutes(fake)
	seedOSPF(fake)
	seedBGPFamilies(fake)
	seedNeighbors(fake)
	seedVendors(fake)
	seedRareProtocols(fake)
	seedPIM(fake)
	seedRIPBabelRPKI(fake)
	seedISIS(fake)
	seedMPLS(fake)
	seedConnections(fake, elapsed)
	seedInterfaceDetails(fake, elapsed)
	seedEthernetCards(fake)
	seedWireGuard(fake, elapsed)
	seedInternetAccess(fake)
	seedTunnels(fake)
	seedDMVPN(fake)
	seedRareInterfaces(fake)
	seedOpenVPN(fake, elapsed)
	seedClientFiles(fake)
	seedWireless(fake, elapsed)
	seedDHCPv6Leases(fake, elapsed)
	seedDHCPExtras(fake)
	seedServiceStatus(fake)
	seedHardware(fake, elapsed)
	seedDiagnostics(fake)
	seedSystemExtras(fake)
	seedSystemNetwork(fake)
	seedMonitoringServices(fake)
	seedVPP(fake)
	seedProxyServices(fake)
	seedProviderServices(fake)
	// A commit with Safe apply that fails: the router undoes it nevertheless.
	fake.TimerSurvivesFailure = true
	fake.Verify = map[string]func(any) string{"container": missingImage}
	// Last, because it needs the whole configuration.
	seedRevisions(fake)
}

// missingImage is the check of VyOS that a container has an image.
func missingImage(container any) string {
	node, _ := container.(map[string]any)
	names, _ := node["name"].(map[string]any)
	for name, settings := range names {
		if settings, _ := settings.(map[string]any); settings["image"] == nil {
			return fmt.Sprintf("Container image for %q is mandatory!", name)
		}
	}
	return ""
}

// seedShowOutputs populates the operational-mode ("show ...") data the
// Dashboard/Interfaces/Routes pages read - vyos.ShowInterfaces and
// vyos.ShowRoutes decode this from JSON *text* (matching real VyOS's
// output shape for these commands, see their own doc comments), not
// pre-built Go values, so it's marshaled here rather than assigned
// directly. Loosely mirrors the eth0 (WAN)/eth1 (LAN) interfaces
// already seeded in fake.Config above, so the Dashboard/Interfaces
// page shows something consistent with the Config Tree page.
func seedShowOutputs(fake *testutil.FakeVyOS, elapsed func() time.Duration) {
	fake.ShowFuncs["interfaces kernel json"] = func() string { return interfacesOutput(elapsed()) }
	fake.ShowFuncs["system uptime"] = func() string { return uptimeOutput(elapsed()) }
	fake.ShowFuncs["system memory"] = func() string { return memoryOutput(elapsed()) }

	fake.ShowFuncs["configuration commands"] = func() string {
		return strings.Join(setCommands("set", fake.Config), "\n") + "\n"
	}
	seedLogs(fake, elapsed)
	seedFiles(fake)

	setShowOutputJSON(fake, "ip route json", []map[string]any{
		{
			"prefix": "0.0.0.0/0", "protocol": "kernel", "selected": true, "distance": 0, "metric": 1,
			"uptime":   "3d02h15m",
			"nexthops": []map[string]any{{"ip": "203.0.113.1", "interface_name": "eth0", "active": true}},
		},
		{
			"prefix": "0.0.0.0/0", "protocol": "static", "selected": false, "distance": 1, "metric": 0,
			"uptime":   "3d02h15m",
			"nexthops": []map[string]any{{"ip": "203.0.113.1", "interface_name": "eth0", "active": true}},
		},
		{
			"prefix": "0.0.0.0/0", "protocol": "bgp", "selected": false, "distance": 20, "metric": 0,
			"uptime":   "1d04h11m",
			"nexthops": []map[string]any{{"ip": "203.0.113.1", "interface_name": "eth0", "active": true}},
		},
		{
			"prefix": "10.20.0.0/16", "protocol": "static", "selected": true, "distance": 1, "metric": 0,
			"uptime":   "3d02h15m",
			"nexthops": []map[string]any{{"ip": "192.168.2.20", "interface_name": "bond0", "active": true}},
		},
		{
			"prefix": "10.21.0.0/16", "protocol": "bgp", "selected": true, "distance": 20, "metric": 0,
			"uptime":   "04:12:33",
			"nexthops": []map[string]any{{"ip": "192.168.2.20", "interface_name": "bond0", "active": true}},
		},
		{
			"prefix": "10.100.0.0/24", "protocol": "ospf", "selected": true, "distance": 110, "metric": 20,
			"uptime":   "1d02h34m",
			"nexthops": []map[string]any{{"ip": "192.168.2.20", "interface_name": "bond0", "active": true}, {"ip": "192.168.2.21", "interface_name": "bond0", "active": true}},
		},
		{
			"prefix": "100.64.0.0/10", "protocol": "static", "selected": true, "distance": 1, "metric": 0,
			"uptime":   "3w2d05h",
			"nexthops": []map[string]any{},
		},
		{
			"prefix": "192.168.1.0/24", "protocol": "connected", "selected": true, "distance": 0, "metric": 0,
			"uptime":   "3w2d05h",
			"nexthops": []map[string]any{{"interface_name": "eth1", "active": true, "directly_connected": true}},
		},
		{
			"prefix": "192.168.2.0/24", "protocol": "connected", "selected": true, "distance": 0, "metric": 0,
			"uptime":   "3w2d05h",
			"nexthops": []map[string]any{{"interface_name": "bond0", "active": true, "directly_connected": true}},
		},
	})

	setShowOutputJSON(fake, "ipv6 route json", []map[string]any{
		{
			"prefix": "fd00:1234:5678::/64", "protocol": "connected", "selected": true, "distance": 0, "metric": 0,
			"uptime":   "3w2d05h",
			"nexthops": []map[string]any{{"interface_name": "eth1", "active": true, "directly_connected": true}},
		},
		{
			"prefix": "fd00:1234:9999::/48", "protocol": "static", "selected": true, "distance": 1, "metric": 0,
			"uptime":   "3d02h15m",
			"nexthops": []map[string]any{{"ip": "fd00:1234:5678::20", "interface_name": "eth1", "active": true}},
		},
		{
			"prefix": "fd00:1234:aaaa::/64", "protocol": "ospf6", "selected": true, "distance": 110, "metric": 10,
			"uptime":   "00:43:10",
			"nexthops": []map[string]any{{"ip": "fe80::5054:ff:fe11:2233", "interface_name": "bond0.30", "active": true}},
		},
	})

	// `show dhcp server leases` has no JSON output mode at all (see
	// vyos.ShowDHCPLeases's doc comment) - formatTabulateTable produces
	// the same tabulate "simple" text shape vyos.ShowDHCPLeases parses,
	// matching the subnets seeded in fake.Config above.
	start := time.Now().UTC()
	for command, leases := range map[string]func(time.Time, time.Duration) [][]string{
		"dhcp server leases":             dhcpLeases,
		"dhcp server vrf cameras leases": cameraLeases,
	} {
		fake.ShowFuncs[command] = func() string {
			return formatTabulateTable(
				[]string{"IP Address", "MAC address", "State", "Lease start", "Lease expiration", "Remaining", "Pool", "Hostname", "Origin"},
				leases(start, elapsed()),
			)
		}
	}

	setShowOutputJSON(fake, "container image json", []map[string]any{
		{"Id": strings.Repeat("a1b2c3d4", 8), "Names": []string{"ghcr.io/walnuss0815/vyos-client:1.0.0"}, "Size": 17825792, "Containers": 1, "Created": 1764547200},
		{"Id": strings.Repeat("b2c3d4e5", 8), "Names": []string{"docker.io/library/nginx:1.27"}, "Size": 192937984, "Containers": 1, "Created": 1764633600},
		{"Id": strings.Repeat("c3d4e5f6", 8), "Names": []string{"docker.io/library/nginx:1.25"}, "Size": 188743680, "Containers": 0, "Created": 1733097600},
		{"Id": strings.Repeat("d4e5f6a7", 8), "Names": []string{"docker.io/library/postgres:16"}, "Size": 453427200, "Containers": 0, "Created": 1762041600},
		{"Id": strings.Repeat("f6a7b8c9", 8), "Names": []string{"docker.io/example/metrics:3.1"}, "Size": 398458880, "Containers": 1, "Created": 1763251200},
		{"Id": strings.Repeat("e5f6a7b8", 8), "Size": 96468992, "Containers": 0, "Created": 1730419200},
	})

	// "database" is disabled, and "sensor" should run but has stopped.
	setShowOutputJSON(fake, "container json", []map[string]any{
		{"names": []string{"vyos-client"}, "state": "running", "status": "Up 3 weeks", "exit_code": 0, "restarts": 0},
		{"names": []string{"web"}, "state": "running", "status": "Up 3 days (healthy)", "exit_code": 0, "restarts": 0},
		{"names": []string{"metrics"}, "state": "running", "status": "Up About an hour (healthy)", "exit_code": 0, "restarts": 2},
	})

	fake.ShowOutputs["system image"] = formatTabulateTable(
		[]string{"Name", "Default boot", "Running"},
		[][]string{
			{"2026.11.28-0014-rolling", "Yes", "Yes"},
			{"2026.09.14-0021-rolling", "", ""},
			{"2025.11", "", ""},
		},
	)
	fake.ShowOutputs["vrrp"] = formatTabulateTable(
		[]string{"Name", "Interface", "VRID", "State", "Priority", "Last Transition"},
		[][]string{
			{"LAN", "eth1", "10", "MASTER", "200", "3w2d5h"},
			{"GUESTS", "eth1.50", "50", "MASTER", "200", "3w2d5h"},
			{"LAN-V6", "eth1", "16", "DISABLED", "", ""},
		},
	)
	fake.ShowOutputs["conntrack-sync status"] = "\nsync-interface        : eth1\n" +
		"failover-mechanism    : vrrp [sync-group GATEWAY]\n" +
		"last state transition : MASTER at Thu Dec 03 08:12:31 AM UTC 2026\n\n" +
		"ExpectationSync       : ftp\n"

	// `show system cpu|storage` have no JSON output mode reachable
	// through the REST API either (see vyos.ShowUptime's doc comment) -
	// these are the plain-text shapes vyos.Client's corresponding Show*
	// parsers expect, not JSON.
	fake.ShowOutputs["system cpu"] = "CPU Vendor:        GenuineIntel\n" +
		"Model:             Intel(R) N100\n" +
		"Sockets:           1\n" +
		"Cores per socket:  4\n" +
		"Threads per core:  1\n"
	fake.ShowOutputs["system storage"] = "Filesystem: /dev/nvme0n1p3\nSize:       117G\nUsed:       14G (13%)\nAvailable:  98G (87%)"
}

// dhcpLeases has some devices in the LAN, two of them with a static mapping,
// and enough others to make the networks for guests and phones quite full.
// The devices renew their leases after half of the time.
func dhcpLeases(start time.Time, elapsed time.Duration) [][]string {
	lease := leaseAt(start, elapsed)
	const day = 24 * time.Hour
	leases := [][]string{
		lease("192.168.1.10", "02:00:00:12:34:57", day, 165*time.Minute, "LAN", "nas"),
		lease("192.168.1.20", "02:00:00:12:34:56", day, 515*time.Minute, "LAN", "printer"),
		lease("192.168.1.50", "52:54:00:11:22:33", day, 45*time.Minute, "LAN", "laptop-anna"),
		lease("192.168.1.51", "d4:6e:0e:44:55:66", day, 640*time.Minute, "LAN", "-"),
		lease("192.168.1.52", "3c:22:fb:77:88:99", day, 212*time.Minute, "LAN", "workstation-3.lan.example.com"),
	}
	for i := range 38 {
		leases = append(leases, lease(fmt.Sprintf("192.168.50.%d", 100+i), fmt.Sprintf("52:54:00:50:00:%02x", i),
			time.Hour, time.Duration(i*47)*time.Second, "GUESTS", fmt.Sprintf("guest-%d", i+1)))
	}
	for i := range 9 {
		leases = append(leases, lease(fmt.Sprintf("192.168.30.%d", 100+i), fmt.Sprintf("52:54:00:30:00:%02x", i),
			day, time.Duration(i*71)*time.Minute, "PHONES", fmt.Sprintf("phone-%d", 201+i)))
	}
	return leases
}

// cameraLeases are those of the DHCP server in the VRF of the cameras.
func cameraLeases(start time.Time, elapsed time.Duration) [][]string {
	lease := leaseAt(start, elapsed)
	const day = 24 * time.Hour
	return [][]string{
		lease("192.168.60.12", "02:00:00:60:00:02", day, 95*time.Minute, "CAMERAS", "garage"),
		lease("192.168.60.100", "02:00:00:60:00:07", day, 230*time.Minute, "CAMERAS", "garden-left"),
		lease("192.168.60.101", "02:00:00:60:00:08", day, 410*time.Minute, "CAMERAS", "garden-right"),
	}
}

// leaseAt returns the function that makes the row of a lease.
func leaseAt(start time.Time, elapsed time.Duration) func(address, mac string, valid, age time.Duration, pool, hostname string) []string {
	now := start.Add(elapsed)
	return func(address, mac string, valid, age time.Duration, pool, hostname string) []string {
		begin := now.Add(-(age + elapsed) % (valid / 2))
		end := begin.Add(valid)
		left := int(end.Sub(now).Seconds())
		return []string{
			address, mac, "active", begin.Format(time.DateTime), end.Format(time.DateTime),
			fmt.Sprintf("%d:%02d:%02d", left/3600, left/60%60, left%60), pool, hostname, "local",
		}
	}
}

// setCommands lists the commands that create the configuration below prefix.
func setCommands(prefix string, node any) []string {
	switch node := node.(type) {
	case map[string]any:
		if len(node) == 0 {
			return []string{prefix}
		}
		var commands []string
		for _, name := range slices.Sorted(maps.Keys(node)) {
			commands = append(commands, setCommands(prefix+" "+name, node[name])...)
		}
		return commands
	case []any:
		var commands []string
		for _, value := range node {
			commands = append(commands, setCommands(prefix, value)...)
		}
		return commands
	default:
		return []string{fmt.Sprintf("%s '%v'", prefix, node)}
	}
}

// seedLogs fills the logs. The system log gets a new line every three
// seconds, to try out the automatic refresh of the Logs page.
func seedLogs(fake *testutil.FakeVyOS, elapsed func() time.Duration) {
	start := time.Now()
	messages := []string{
		"systemd[1]: Started session of user admin.",
		"kernel: [ipv4-INP-filter-default-D]IN=eth0 OUT= SRC=198.51.100.23 DST=203.0.113.50 PROTO=TCP DPT=23",
		"sshd[2144]: Accepted publickey for backup from 192.168.1.10 port 51522 ssh2",
		"kea-dhcp4[1822]: DHCP4_LEASE_ALLOC lease 192.168.1.50 has been allocated for 3600 seconds",
		"Keepalived_vrrp[1633]: (LAN) Entering MASTER STATE",
	}
	const history = 700
	line := func(i int) string {
		at := start.Add(time.Duration(i-history) * 3 * time.Second)
		return at.Format("Jan 02 15:04:05") + " " + messages[i%len(messages)]
	}
	for _, count := range []int{100, 500, 1000, 2000} {
		fake.ShowFuncs[fmt.Sprintf("log tail %d", count)] = func() string {
			// VyOS returns the newest line first.
			newest := history + int(elapsed()/(3*time.Second))
			var b strings.Builder
			for i := newest; i >= 0 && i > newest-count; i-- {
				b.WriteString(line(i) + "\n")
			}
			return b.String()
		}
	}
	fake.ShowOutputs["log ssh"] = line(2) + "\n" + line(7) + "\n"
	fake.ShowOutputs["log firewall"] = line(1) + "\n" + line(6) + "\n" + line(11) + "\n"
	fake.ShowOutputs["container log web"] = "192.168.1.50 - - \"GET / HTTP/1.1\" 200 615\n" +
		"192.168.1.51 - - \"GET /status HTTP/1.1\" 404 153\n"
	// "sensor" has stopped, but its log stays in the journal.
	fake.ShowOutputs["container log sensor"] = "Dec 31 08:12:40 vyos systemd[1]: Started VyOS Container sensor.\n" +
		"Dec 31 08:12:41 vyos sensor[2210]: no device at /dev/ttyUSB0\n" +
		"Dec 31 08:12:41 vyos systemd[1]: vyos-container-sensor.service: Main process exited, code=exited, status=1/FAILURE\n"
}

func seedFiles(fake *testutil.FakeVyOS) {
	directory := func(path string, entries ...string) {
		fake.ShowOutputs["file "+path] = "########## DIRECTORY LISTING ##########\nPath:\t " + path + "\ntotal 24\n" +
			strings.Join(entries, "\n") + "\n"
	}
	file := func(path, kind, content string) {
		fake.ShowOutputs["file "+path] = "########## FILE INFO ##########\nPath:\t\t" + path + "\nType:\t\t" + kind +
			"\nOwner:\t\troot:vyattacfg\nPermissions:\t-rw-r--r--\nModified:\tTue Dec 15 09:12:44 2026\n\n" +
			"########## FILE DATA ##########\n" + content
	}

	// Without this list, the app shows all options.
	fake.ShowOutputs["file "+vyos.OptionsFile] = "File or directory " + vyos.OptionsFile + " not found.\n"

	directory("/config",
		"drwxrwxr-x 2 root 4.0K Dec 15 09:12 archive/",
		"drwxrwxr-x 2 root 4.0K Dec 01 18:30 empty/",
		"drwxrwxr-x 2 root 4.0K Dec 15 09:12 scripts/",
		"-rwxrwxr-x 1 root  14K Dec 15 09:12 config.boot*",
		"-rw-r--r-- 1 root  512 Dec 01 18:30 random-seed",
		"lrwxrwxrwx 1 root  812 Dec 15 09:12 first-boot.sh -> scripts/vyos-postconfig-bootup.script*")
	directory("/config/empty")
	directory("/config/scripts",
		"-rwxr-xr-x 1 root 812 Dec 15 09:12 vyos-postconfig-bootup.script*",
		"-rwxr-xr-x 1 root 230 Nov 20 07:45 vyos-preconfig-bootup.script*")
	script := "#!/bin/sh\n# This script is executed at boot time after VyOS configuration is fully applied.\n" +
		"# Any modifications required to work around unfixed bugs can be placed here.\n\n/config/scripts/notify.sh booted\n"
	file("/config/scripts/vyos-postconfig-bootup.script", "POSIX shell script, ASCII text executable", script)
	file("/config/scripts/vyos-preconfig-bootup.script", "POSIX shell script, ASCII text executable",
		"#!/bin/sh\n# This script is executed at boot time before VyOS configuration is applied.\n")
	file("/config/first-boot.sh", "POSIX shell script, ASCII text executable", script)
	file("/config/random-seed", "data",
		"00000000  8f 3a 51 c0 77 1e d4 09  b2 66 fa 10 4d 93 e8 2b  |.:Q.w....f..M..+|\n"+
			"00000010  c1 5d 08 9e 34 af 72 e6  1b 80 d7 4c 25 f9 6a 03  |.]..4.r....L%.j.|\n")
	directory("/var/log",
		"drwxr-xr-x 2 root 4.0K Dec 27 00:00 nginx/",
		"drwxr-xr-x 2 proxy 4.0K Dec 29 09:41 squid/",
		"drwxr-xr-x 2 root 4.0K Dec 29 04:30 suricata/",
		"-rw-r----- 1 root 1.2M Dec 27 16:02 messages",
		"-rw-r----- 1 root 3.1M Dec 27 00:00 vyos-router.log")
	directory("/var/log/nginx", "-rw-r----- 1 www-data 48K Dec 27 16:01 access.log")
	file("/var/log/nginx/access.log", "ASCII text",
		strings.Repeat("192.168.1.10 - - [27/Dec/2026:16:01:07 +0000] \"POST /retrieve HTTP/1.1\" 200 412\n", 200))
	file("/var/log/vyos-router.log", "ASCII text", strings.Repeat("Dec 27 00:00:03 vyos-router[812]: Mounting VyOS Config...done.\n", 300))
	file("/var/log/messages", "ASCII text", strings.Repeat("Dec 27 16:02:11 systemd[1]: Started session of user admin.\n", 40000))
}

func setShowOutputJSON(fake *testutil.FakeVyOS, path string, v any) {
	fake.ShowOutputs[path] = mustJSON(v)
}

func mustJSON(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		// v is always a literal known to be marshalable; a failure
		// here would mean a programming error in this package.
		panic(err)
	}
	return string(b)
}

// formatTabulateTable produces the same tabulate "simple"-style text
// (header row, dash-separator row sized to each column's widest value,
// left-aligned data rows with a 2-space minimum gap) that
// vyos.parseTabulateTable expects to parse - the inverse operation,
// used only to build realistic seed data here.
func formatTabulateTable(headers []string, rows [][]string) string {
	widths := make([]int, len(headers))
	for i, h := range headers {
		widths[i] = len(h)
	}
	for _, row := range rows {
		for i, v := range row {
			if i < len(widths) && len(v) > widths[i] {
				widths[i] = len(v)
			}
		}
	}

	var b strings.Builder
	writeRow := func(cells []string) {
		for i, c := range cells {
			b.WriteString(c)
			if i < len(cells)-1 {
				b.WriteString(strings.Repeat(" ", widths[i]-len(c)+2))
			}
		}
		b.WriteString("\n")
	}
	writeRow(headers)
	dashes := make([]string, len(headers))
	for i, w := range widths {
		dashes[i] = strings.Repeat("-", w)
	}
	writeRow(dashes)
	for _, row := range rows {
		writeRow(row)
	}
	return strings.TrimRight(b.String(), "\n")
}
