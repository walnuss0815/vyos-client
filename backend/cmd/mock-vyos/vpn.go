package main

// vpnConfig returns example VPN servers. PPTP is left out, to show a server
// that is off.
func vpnConfig() map[string]any {
	const mockSecret = "not a real secret"
	on := map[string]any{}

	ipsec := map[string]any{
		"ike-group": map[string]any{
			"IKE-OFFICES": map[string]any{
				"key-exchange":        "ikev2",
				"lifetime":            "28800",
				"dead-peer-detection": map[string]any{"action": "restart", "interval": "30"},
				"proposal": map[string]any{
					"10": map[string]any{"encryption": "aes256gcm128", "hash": "sha256", "dh-group": "19"},
					"20": map[string]any{"encryption": "aes256", "hash": "sha256", "dh-group": "14"},
				},
			},
			"IKE-OLD": map[string]any{
				"key-exchange": "ikev1",
				"proposal":     map[string]any{"1": map[string]any{}},
			},
		},
		"esp-group": map[string]any{
			"ESP-OFFICES": map[string]any{
				"pfs": "dh-group19",
				"proposal": map[string]any{
					"10": map[string]any{"encryption": "aes256gcm128", "hash": "sha256"},
				},
			},
			"ESP-PHONES": map[string]any{
				"pfs":      "disable",
				"proposal": map[string]any{"10": map[string]any{"encryption": "aes256", "hash": "sha256"}},
			},
		},
		"authentication": map[string]any{
			"psk": map[string]any{
				"hamburg": map[string]any{"id": []any{"203.0.113.50", "198.51.100.10"}, "secret": mockSecret},
				"others":  map[string]any{"id": []any{"203.0.113.50", "198.51.100.20", "field-office"}, "secret": mockSecret},
			},
			"ppk": map[string]any{
				"offices": map[string]any{"id": "offices-2026", "secret": mockSecret},
			},
		},
		"site-to-site": map[string]any{
			"peer": map[string]any{
				"hamburg": map[string]any{
					"description":       "Branch office Hamburg",
					"remote-address":    "198.51.100.10",
					"local-address":     "203.0.113.50",
					"ike-group":         "IKE-OFFICES",
					"default-esp-group": "ESP-OFFICES",
					"authentication":    map[string]any{"mode": "pre-shared-secret"},
					"tunnel": map[string]any{
						"1": map[string]any{
							"local":  map[string]any{"prefix": "192.168.1.0/24"},
							"remote": map[string]any{"prefix": "10.10.0.0/24"},
						},
						"2": map[string]any{
							"local":    map[string]any{"prefix": "192.168.30.0/24", "port": "5060"},
							"remote":   map[string]any{"prefix": "10.10.30.0/24"},
							"protocol": "udp",
							"disable":  on,
						},
					},
				},
				"datacenter": map[string]any{
					"description":       "Servers, routed through vti0",
					"remote-address":    "dc.example.com",
					"local-address":     "203.0.113.50",
					"ike-group":         "IKE-OFFICES",
					"default-esp-group": "ESP-OFFICES",
					"childless":         "allow",
					"authentication": map[string]any{
						"mode":      "x509",
						"remote-id": "dc.example.com",
						"ppk":       map[string]any{"id": "offices-2026"},
						"x509": map[string]any{
							"certificate":    "openconnect",
							"ca-certificate": "example-root",
						},
					},
					"vti": map[string]any{"bind": "vti0"},
				},
				"warehouse": map[string]any{
					"description":       "Warehouse, office and scanners",
					"remote-address":    "198.51.100.20",
					"local-address":     "203.0.113.50",
					"connection-type":   "trap",
					"ike-group":         "IKE-OFFICES",
					"default-esp-group": "ESP-OFFICES",
					"authentication":    map[string]any{"mode": "pre-shared-secret"},
					"tunnel": map[string]any{
						"1": map[string]any{
							"local":  map[string]any{"prefix": "192.168.1.0/24"},
							"remote": map[string]any{"prefix": "10.40.0.0/24"},
						},
						"2": map[string]any{
							"local":  map[string]any{"prefix": "192.168.20.0/24"},
							"remote": map[string]any{"prefix": "10.41.0.0/24"},
						},
					},
				},
				"field-office": map[string]any{
					"description":       "Calls from changing addresses",
					"remote-address":    "any",
					"local-address":     "203.0.113.50",
					"connection-type":   "none",
					"ike-group":         "IKE-OFFICES",
					"default-esp-group": "ESP-OFFICES",
					"authentication":    map[string]any{"mode": "pre-shared-secret"},
					"tunnel": map[string]any{
						"1": map[string]any{
							"local":  map[string]any{"prefix": "192.168.1.0/24"},
							"remote": map[string]any{"prefix": "10.50.0.0/24"},
						},
					},
				},
				"old-supplier": map[string]any{
					"remote-address":  "192.0.2.77",
					"local-address":   "203.0.113.50",
					"ike-group":       "IKE-OLD",
					"connection-type": "none",
					"disable":         on,
					"authentication": map[string]any{
						"mode": "rsa",
						"rsa":  map[string]any{"local-key": "office", "remote-key": "branch"},
					},
					"tunnel": map[string]any{
						"1": map[string]any{
							"esp-group": "ESP-PHONES",
							"local":     map[string]any{"prefix": "192.168.20.0/24"},
							"remote":    map[string]any{"prefix": "10.77.0.0/16"},
						},
					},
				},
			},
		},
		"remote-access": map[string]any{
			"connection": map[string]any{
				"machines": map[string]any{
					"description":   "Sign in with their certificate",
					"local-address": "203.0.113.50",
					"ike-group":     "IKE-OFFICES",
					"esp-group":     "ESP-PHONES",
					"pool":          "guests",
					"authentication": map[string]any{
						"client-mode": "x509",
						"x509":        map[string]any{"certificate": "openconnect", "ca-certificate": "example-root"},
					},
				},
				"phones": map[string]any{
					"description":   "Phones of the staff",
					"local-address": "203.0.113.50",
					"ike-group":     "IKE-OFFICES",
					"esp-group":     "ESP-PHONES",
					"pool":          "staff",
					"unique":        "replace",
					"authentication": map[string]any{
						"local-id": "vpn.example.com",
						"x509":     map[string]any{"certificate": "openconnect", "ca-certificate": "example-root"},
						"local-users": map[string]any{
							"username": map[string]any{
								"alice": map[string]any{"password": mockSecret},
								"bob":   map[string]any{"password": mockSecret, "disable": on},
							},
						},
					},
				},
			},
			"pool": map[string]any{
				"staff": map[string]any{"prefix": "10.20.0.0/24", "name-server": "192.168.1.1"},
				"guests": map[string]any{
					"range": map[string]any{"start": "10.21.0.10", "stop": "10.21.0.99"},
				},
			},
			"radius": map[string]any{
				"nas-identifier": "edge-router1",
				"server":         map[string]any{"192.168.1.12": map[string]any{"key": mockSecret}},
			},
		},
	}

	users := map[string]any{
		"username": map[string]any{
			"alice": map[string]any{"password": mockSecret, "static-ip": "192.168.80.10"},
			"bob": map[string]any{
				"password":   mockSecret,
				"rate-limit": map[string]any{"upload": "20000", "download": "50000"},
			},
			"carol": map[string]any{"password": mockSecret, "disable": on},
		},
	}

	return map[string]any{
		"ipsec": ipsec,
		"l2tp": map[string]any{
			"remote-access": map[string]any{
				"description":     "Older laptops",
				"outside-address": "203.0.113.50",
				"gateway-address": "192.168.80.1",
				"default-pool":    "clients",
				"name-server":     "192.168.1.1",
				"client-ip-pool": map[string]any{
					"clients": map[string]any{"range": "192.168.80.10-192.168.80.99", "next-pool": "more"},
					"more":    map[string]any{"range": "192.168.81.0/24"},
				},
				"client-ipv6-pool": map[string]any{
					"clients6": map[string]any{
						"prefix": map[string]any{"2001:db8:80::/48": map[string]any{"mask": "64"}},
					},
				},
				"authentication": map[string]any{
					"protocols":   []any{"mschap-v2"},
					"local-users": users,
				},
				"ipsec-settings": map[string]any{
					"authentication": map[string]any{"mode": "pre-shared-secret", "pre-shared-secret": mockSecret},
				},
			},
		},
		"sstp": map[string]any{
			"port":            "8443",
			"gateway-address": "192.168.82.1",
			"default-pool":    "clients",
			"client-ip-pool":  map[string]any{"clients": map[string]any{"range": "192.168.82.0/24"}},
			"authentication": map[string]any{
				"mode":   "radius",
				"radius": map[string]any{"server": map[string]any{"192.168.1.12": map[string]any{"key": mockSecret}}},
			},
			"ssl": map[string]any{"certificate": "openconnect", "ca-certificate": "example-root"},
		},
		"openconnect": map[string]any{
			"authentication": map[string]any{
				"mode":  map[string]any{"local": "password-otp"},
				"group": []any{"staff[Staff]", "admins[Administrators]"},
				"local-users": map[string]any{
					"username": map[string]any{
						"alice": map[string]any{
							"password": mockSecret,
							"otp":      map[string]any{"key": "00000000000000000000"},
						},
						// Has no key for one-time codes, which VyOS rejects.
						"bob": map[string]any{"password": mockSecret},
					},
				},
			},
			"listen-ports": map[string]any{"tcp": "4443", "udp": "4443"},
			"ssl":          map[string]any{"certificate": "openconnect"},
			"network-settings": map[string]any{
				"client-ip-settings": map[string]any{"subnet": "192.168.83.0/24"},
				"name-server":        "192.168.1.1",
				"push-route":         []any{"192.168.1.0/24", "192.168.20.0/24"},
				"split-dns":          "example.com",
			},
		},
	}
}
