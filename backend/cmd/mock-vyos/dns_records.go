package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedDNSRecords adds own records of every type to DNS forwarding, and some of
// its rare options.
func seedDNSRecords(fake *testutil.FakeVyOS) {
	set := map[string]any{}
	forwarding := at(fake.Config, "service", "dns", "forwarding")

	forwarding["authoritative-domain"] = map[string]any{
		"home.example.com": map[string]any{"records": map[string]any{
			"a": map[string]any{
				"@":       map[string]any{"address": "192.168.1.1"},
				"any":     map[string]any{"address": "192.168.1.10"},
				"nas":     map[string]any{"address": []any{"192.168.1.10", "192.168.1.11"}, "ttl": "3600"},
				"printer": map[string]any{"address": "192.168.1.20"},
				"tv":      map[string]any{"address": "192.168.1.30", "disable": set},
			},
			"aaaa": map[string]any{
				"nas": map[string]any{"address": "fd00:1234:5678::10"},
			},
			"cname": map[string]any{
				"photos": map[string]any{"target": "nas.home.example.com"},
			},
			"mx": map[string]any{
				"@": map[string]any{"server": map[string]any{
					"mail.home.example.com":  map[string]any{},
					"mail2.home.example.com": map[string]any{"priority": "20"},
				}},
			},
			"txt": map[string]any{
				"@": map[string]any{"value": []any{"v=spf1 mx -all", "This network is looked after by the IT team, room 12"}},
				"default._domainkey": map[string]any{
					"value": "v=DKIM1; k=rsa; p=MockMockMockMockMockMockMockMockMockMockMockMock",
				},
			},
			"srv": map[string]any{
				"_sip._udp": map[string]any{"entry": map[string]any{
					"0": map[string]any{"hostname": "phone.home.example.com", "port": "5060"},
				}},
			},
			"naptr": map[string]any{
				"@": map[string]any{"rule": map[string]any{
					"10": map[string]any{"service": "SIP+D2U", "replacement": "_sip._udp.home.example.com", "lookup-srv": set},
				}},
			},
		}},
		"1.168.192.in-addr.arpa": map[string]any{"records": map[string]any{
			"ptr": map[string]any{
				"10": map[string]any{"target": "nas.home.example.com"},
				"20": map[string]any{"target": "printer.home.example.com"},
			},
		}},
		// Only this name, not all of example.com.
		"cloud.example.com": map[string]any{"records": map[string]any{
			"a": map[string]any{"@": map[string]any{"address": "192.168.1.10"}},
		}},
		"lab.example.com": map[string]any{
			"disable": set,
			"records": map[string]any{
				"a": map[string]any{"test1": map[string]any{"address": "192.168.50.11"}},
			},
		},
	}

	forwarding["serve-stale-extension"] = "120"
	forwarding["zone-cache"] = map[string]any{
		"example.net": map[string]any{
			"source":  map[string]any{"axfr": "192.0.2.53"},
			"options": map[string]any{"refresh": map[string]any{"interval": "3600"}},
		},
	}
}
