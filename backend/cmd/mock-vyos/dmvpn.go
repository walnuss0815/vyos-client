package main

import (
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// seedDMVPN makes the router the hub of its own field sites, over IPsec, and a
// spoke in the network of a partner, which isn't encrypted and doesn't answer.
func seedDMVPN(fake *testutil.FakeVyOS) {
	set := map[string]any{}
	tunnels := fake.Config["interfaces"].(map[string]any)["tunnel"].(map[string]any)
	for name, options := range map[string][3]string{
		"tun10": {"Field sites (DMVPN)", "10.99.0.1/32", "990"},
		"tun11": {"Partner network (DMVPN)", "10.98.4.12/32", "4400"},
	} {
		tunnels[name] = map[string]any{
			"description":      options[0],
			"encapsulation":    "gre",
			"source-address":   "203.0.113.50",
			"address":          options[1],
			"enable-multicast": set,
			"parameters":       map[string]any{"ip": map[string]any{"key": options[2]}},
		}
		fake.ShowOutputs["bridge "+name+" detail"] = linkChanges(name, 1, time.Now().UTC().Add(-uptimeAtStart), 0, time.Time{})
	}

	fake.Config["protocols"].(map[string]any)["nhrp"] = map[string]any{"tunnel": map[string]any{
		"tun10": map[string]any{
			"network-id": "1", "authentication": "mock-pw", "holdtime": "300", "multicast": "dynamic", "redirect": set,
		},
		"tun11": map[string]any{
			"network-id": "2", "shortcut": set, "registration-no-unique": set,
			"nhs": map[string]any{"tunnel-ip": map[string]any{"10.98.0.1": map[string]any{"nbma": "198.51.100.77"}}},
		},
	}}

	ipsec := fake.Config["vpn"].(map[string]any)["ipsec"].(map[string]any)
	ipsec["esp-group"].(map[string]any)["ESP-DMVPN"] = map[string]any{
		"mode":     "transport",
		"proposal": map[string]any{"10": map[string]any{"encryption": "aes256gcm128", "hash": "sha256"}},
	}
	ipsec["profile"] = map[string]any{"field-sites": map[string]any{
		"ike-group":      "IKE-OFFICES",
		"esp-group":      "ESP-DMVPN",
		"authentication": map[string]any{"mode": "pre-shared-secret", "pre-shared-secret": "not a real secret"},
		"bind":           map[string]any{"tunnel": "tun10"},
	}}

	fake.ShowOutputs["ip nhrp cache"] = `Iface    Type     Protocol                 NBMA                     Claimed NBMA             Flags  Identity
tun10    local    10.99.0.1                203.0.113.50             203.0.113.50                    -
tun10    dynamic  10.99.0.11               198.51.100.31            198.51.100.31             T     198.51.100.31
tun10    dynamic  10.99.0.12               198.51.100.32            198.51.100.32             T     198.51.100.32
tun10    dynamic  10.99.0.14               192.0.2.140              192.0.2.140              UT     192.0.2.140
tun11    local    10.98.4.12               203.0.113.50             203.0.113.50                    -

`
}
