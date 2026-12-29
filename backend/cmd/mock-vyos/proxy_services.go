package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedProxyServices adds the web proxy with a URL filter, and stunnel.
func seedProxyServices(fake *testutil.FakeVyOS) {
	set := map[string]any{}
	service := at(fake.Config, "service")

	service["webproxy"] = map[string]any{
		"listen-address": map[string]any{
			"192.168.1.1": map[string]any{"disable-transparent": set},
			"192.168.2.1": set,
		},
		"domain-block":   ".ads.example.com",
		"ssl-safe-ports": "8443",
		"url-filtering": map[string]any{"squidguard": map[string]any{
			"local-block":    []any{"casino.example.com", "tracker.example.net"},
			"local-ok":       "good.example.net",
			"block-category": []any{"malware", "phishing"},
			"redirect-url":   "192.168.1.10/blocked.html",
			"log":            "all",
			"source-group": map[string]any{
				"kids":    map[string]any{"description": "Tablets of the children", "address": "192.168.1.20-192.168.1.29"},
				"kitchen": map[string]any{"address": []any{"192.168.1.40", "192.168.1.41"}},
			},
			"rule": map[string]any{
				"10": map[string]any{
					"source-group":   "kids",
					"local-block":    []any{"games.example.com", "video.example.com"},
					"block-category": []any{"adult", "gambling", "malware", "phishing"},
				},
				"20": map[string]any{"source-group": "kitchen", "local-ok": "recipes.example.com", "default-action": "block"},
			},
			"time-period": map[string]any{"school": map[string]any{
				"days": map[string]any{"weekdays": map[string]any{"time": "08:00-13:00"}},
			}},
		}},
	}
	listing := "########## DIRECTORY LISTING ##########\nPath:\t /config/url-filtering/squidguard/db\ntotal 192K\n"
	for _, category := range []string{"adult", "drogue", "gambling", "games", "local-block-default", "malware", "phishing", "publicite", "social_networks", "vpn"} {
		listing += "drwxr-xr-x 2 proxy  180 Dec 27 04:31 " + category + "/\n"
	}
	fake.ShowOutputs["file /config/url-filtering/squidguard/db"] = listing
	fake.ShowOutputs["file /var/log/squid"] = "########## DIRECTORY LISTING ##########\nPath:\t /var/log/squid\ntotal 8.0K\n" +
		"-rw-r----- 1 proxy 1.2K Dec 29 09:41 access.log\n-rw-r----- 1 proxy  204 Dec 29 09:41 blacklist.log\n"
	log := func(name, text string) {
		path := "/var/log/squid/" + name
		fake.ShowOutputs["file "+path] = "########## FILE INFO ##########\nPath:\t\t" + path + "\nType:\t\tASCII text\n" +
			"Owner:\t\tproxy:proxy\nPermissions:\t-rw-r-----\nModified:\tTue Dec 29 09:41:12 2026\n\n########## FILE DATA ##########\n" + text
	}
	log("access.log", "1798537272.223      4 192.168.1.23 TCP_TUNNEL/200 2128 CONNECT www.example.com:443 - HIER_DIRECT/203.0.113.80 -\n"+
		"1798537279.151      0 192.168.1.20 TCP_REDIRECT/302 217 CONNECT games.example.com:443 - HIER_NONE/- -\n")
	log("blacklist.log", "2026-12-29 09:41:19 [4492] Request(kids/local-block-10/-) games.example.com:443 192.168.1.20/192.168.1.20 - CONNECT REDIRECT\n")

	service["stunnel"] = map[string]any{
		"server": map[string]any{
			"old-camera": map[string]any{
				"listen":  map[string]any{"port": "8444"},
				"connect": map[string]any{"address": "192.168.1.60", "port": "80"},
				"ssl":     map[string]any{"certificate": "router"},
			},
			"backup": map[string]any{
				"listen":  map[string]any{"address": "192.168.1.1", "port": "8730"},
				"connect": map[string]any{"address": "192.168.1.10", "port": "873"},
				"psk": map[string]any{
					"branch": map[string]any{"id": "branch", "secret": "00112233445566778899aabbccddeeff"},
				},
			},
		},
		"client": map[string]any{"scanner-mail": map[string]any{
			"listen":   map[string]any{"address": "192.168.1.1", "port": "2525"},
			"connect":  map[string]any{"address": "smtp.example.com", "port": "587"},
			"protocol": "smtp",
			"options":  map[string]any{"username": "scanner@example.com", "password": "mock-password"},
		}},
	}
}
