package main

import (
	"fmt"
	"strings"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// seedVPNStatus fits the servers and peers in vpnConfig: hamburg is
// connected, warehouse only in part because it waits for traffic, datacenter is
// down, and field-office hasn't called.
func seedVPNStatus(fake *testutil.FakeVyOS) {
	fake.ShowOutputs["vpn ipsec connections"] = "PPK Codes: none - Not Configured, opt - PPK is Optional, req - PPK is required, " +
		"no - PPK not negotiated, yes - PPK negotiated\n" + formatTabulateTable(
		[]string{"Connection", "State", "Type", "Remote address", "Local TS", "Remote TS", "Local id", "Remote id", "Proposal", "PPK"},
		[][]string{
			{"hamburg", "up", "IKEv2", "198.51.100.10", "-", "-", "", "198.51.100.10", "AES_GCM_16/256/None/ECP_256", "none/no"},
			{"hamburg-tunnel-1", "up", "IPsec", "198.51.100.10", "192.168.1.0/24", "10.10.0.0/24", "", "198.51.100.10", "AES_GCM_16/256/None/ECP_256", "-"},
			{"datacenter", "down", "IKEv2", "dc.example.com", "-", "-", "", "dc.example.com", "-", "opt/no"},
			{"datacenter-vti", "down", "IPsec", "dc.example.com", "0.0.0.0/0", "0.0.0.0/0", "", "dc.example.com", "-", "-"},
			{"", "", "", "", "::/0", "::/0", "", "", "", ""},
			{"warehouse", "up", "IKEv2", "198.51.100.20", "-", "-", "", "198.51.100.20", "AES_GCM_16/256/None/ECP_256", "none/no"},
			{"warehouse-tunnel-1", "up", "IPsec", "198.51.100.20", "192.168.1.0/24", "10.40.0.0/24", "", "198.51.100.20", "AES_GCM_16/256/None/ECP_256", "-"},
			{"warehouse-tunnel-2", "down", "IPsec", "198.51.100.20", "192.168.20.0/24", "10.41.0.0/24", "", "198.51.100.20", "-", "-"},
			{"field-office", "down", "IKEv2", "%any", "-", "-", "", "", "-", "none/no"},
			{"field-office-tunnel-1", "", "IPsec", "%any", "192.168.1.0/24", "10.50.0.0/24", "", "", "-", "-"},
			{"ra-phones", "up", "IKEv2", "%any", "-", "-", "vpn.example.com", "", "AES_CBC/256/HMAC_SHA2_256_128/MODP_2048", "none/no"},
			{"phones-client", "up", "IPsec", "%any", "0.0.0.0/0", "dynamic", "vpn.example.com", "", "AES_CBC/256/HMAC_SHA2_256_128/None", "-"},
			{"l2tp_remote_access", "down", "IKEv1/2", "%any", "-", "-", "", "", "-", "none/no"},
			{"l2tp_remote_access_esp", "", "IPsec", "%any", "dynamic[0/l2f]", "dynamic", "", "", "-", "-"},
		},
	) + "\n"
	fake.ShowOutputs["vpn ipsec sa"] = formatTabulateTable(
		[]string{"Connection", "State", "Uptime", "Bytes In/Out", "Packets In/Out", "Remote address", "Remote ID", "Proposal"},
		[][]string{
			{"hamburg-tunnel-1", "up", "41m17s", "312M/1G", "402K/1M", "198.51.100.10", "198.51.100.10", "AES_GCM_16_256/ECP_256"},
			{"phones-client", "up", "12m8s", "4M/61M", "18K/52K", "192.0.2.61", "192.0.2.61", "AES_CBC_256/HMAC_SHA2_256_128"},
			{"warehouse-tunnel-1", "up", "3m52s", "845K/2M", "3K/5K", "198.51.100.20", "198.51.100.20", "AES_GCM_16_256/ECP_256"},
		},
	) + "\n"

	fake.ShowOutputs["vpn ipsec remote-access summary"] = formatTabulateTable(
		[]string{"Connection ID", "Username", "Protocol", "State", "Uptime", "Tunnel IP", "Remote Host", "Remote ID", "IKE Proposal", "IPSec Proposal"},
		[][]string{{"7", "alice", "IKEv2", "UP", "2h12m8s", "10.20.0.1", "192.0.2.61", "192.0.2.61", "AES_CBC-256/MODP_2048", "ESP:AES_CBC-256/HMAC_SHA2_256_128"}},
	) + "\n"
	fake.ShowOutputs["openconnect-server sessions"] = "No active openconnect sessions\n"
	fake.ShowOutputs["l2tp-server sessions"] = accelSessions(
		[]string{"l2tp0", "alice", "192.168.80.10", "2001:db8:80::1/64", "", "192.0.2.61", "", "active", "03:12:44", "18.4 MiB", "203.7 MiB"},
		[]string{"l2tp1", "bob", "192.168.80.11", "", "", "192.0.2.84", "20000/50000", "active", "1.02:41:09", "1.1 GiB", "6.3 GiB"},
	)
	fake.ShowOutputs["pptp-server sessions"] = accelSessions()
	fake.ShowOutputs["sstp-server sessions"] = accelSessions(
		[]string{"sstp0", "dora", "192.168.82.1", "", "", "192.0.2.17", "", "active", "00:07:31", "227.0 KiB", "1.9 MiB"},
	)
}

// accelSessions prints sessions as VyOS does for the PPPoE, L2TP, PPTP and SSTP
// servers.
func accelSessions(sessions ...[]string) string {
	return accelTable(
		[]string{"ifname", "username", "ip", "ip6", "ip6-dp", "calling-sid", "rate-limit", "state", "uptime", "rx-bytes", "tx-bytes"},
		sessions...,
	)
}

// accelTable prints a table like accel-ppp, which runs these servers.
func accelTable(headers []string, sessions ...[]string) string {
	widths := make([]int, len(headers))
	for _, row := range append([][]string{headers}, sessions...) {
		for i, value := range row {
			widths[i] = max(widths[i], len(value))
		}
	}
	line := func(row []string) string {
		cells := make([]string, len(row))
		for i, value := range row {
			cells[i] = fmt.Sprintf(" %-*s ", widths[i], value)
		}
		return strings.Join(cells, "|") + "\n"
	}
	dashes := make([]string, len(headers))
	for i, width := range widths {
		dashes[i] = strings.Repeat("-", width+2)
	}
	out := line(headers) + strings.Join(dashes, "+") + "\n"
	for _, session := range sessions {
		out += line(session)
	}
	return out
}
