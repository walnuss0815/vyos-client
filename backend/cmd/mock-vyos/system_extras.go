package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

// seedSystemExtras adds what is on the pages below System > More, and the rare
// options of users and syslog.
func seedSystemExtras(fake *testutil.FakeVyOS) {
	system := at(fake.Config, "system")

	system["task-scheduler"] = map[string]any{"task": map[string]any{
		"nightly-backup": map[string]any{
			"crontab-spec": "30 3 * * *",
			"executable":   map[string]any{"path": "/config/scripts/backup.sh", "arguments": "--target nas"},
		},
		"update-blocklist": map[string]any{
			"interval":   "6h",
			"executable": map[string]any{"path": "/config/scripts/blocklist.sh"},
		},
	}}

	at(system, "config-management")["commit-archive"] = map[string]any{
		"location": map[string]any{
			"nas": map[string]any{"scp": map[string]any{
				"server": "192.168.1.10",
				"path":   "/backups/edge-router1",
				"authentication": map[string]any{
					"username": "router",
					"password": "mock-archive-password",
				},
			}},
			"team-git": map[string]any{"git": map[string]any{
				"transport":      "ssh",
				"server":         "git.example.com",
				"path":           "/network/routers.git",
				"authentication": map[string]any{"username": "git"},
			}},
		},
		"source-address": "192.168.1.1",
	}

	login := at(system, "login")
	login["timeout"] = "1800"
	login["banner"] = map[string]any{
		"pre-login": `Property of Example Ltd.\nUnauthorized access is prohibited.`,
	}
	login["operator-group"] = map[string]any{
		"default":  map[string]any{"command-policy": map[string]any{"allow": "*"}},
		"helpdesk": map[string]any{"command-policy": map[string]any{"allow": []any{"show interfaces", "show log", "* dhcp"}}},
	}
	login["radius"] = map[string]any{
		"server": map[string]any{
			"192.168.1.12": map[string]any{"key": "mock-radius-key", "priority": "10", "timeout": "3"},
			"192.168.1.13": map[string]any{"key": "mock-radius-key", "priority": "20", "disable": map[string]any{}},
		},
		"source-address": "192.168.1.1",
	}
	users := at(login, "user")
	at(users, "contractor")["operator"] = map[string]any{"group": "helpdesk"}
	// The same password as the one of admin.
	at(users, "backup", "authentication")["encrypted-password"] = at(users, "admin", "authentication")["encrypted-password"]
	at(users, "backup", "authentication")["otp"] = map[string]any{"key": "MOCKMOCKMOCKMOCKMOCKMOCKMOCKMOCK"}

	system["option"] = map[string]any{
		"keyboard-layout":           "de",
		"reboot-on-panic":           map[string]any{},
		"reboot-on-upgrade-failure": "5",
		"time-format":               "24-hour",
	}
	system["console"] = map[string]any{"device": map[string]any{
		"ttyS0": map[string]any{"speed": "115200", "kernel": map[string]any{}},
	}}
	system["sysctl"] = map[string]any{"parameter": map[string]any{
		"net.ipv4.tcp_mtu_probing": map[string]any{"value": "1"},
	}}

	syslog := at(system, "syslog")
	syslog["console"] = map[string]any{"facility": map[string]any{"kern": map[string]any{"level": "warning"}}}
	syslog["preserve-fqdn"] = map[string]any{}
	server := at(syslog, "remote", "192.168.1.10")
	server["port"] = "6514"
	server["tls"] = map[string]any{"auth-mode": "certvalid", "ca-certificate": "example-root"}
	server["format"] = map[string]any{"include-timezone": map[string]any{}}
}
