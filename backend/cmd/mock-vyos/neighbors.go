package main

import (
	"fmt"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// seedNeighbors has devices with a DHCP lease, some that don't answer, and a
// container, whose interface isn't in the configuration.
func seedNeighbors(fake *testutil.FakeVyOS) {
	headers := []string{"Address", "Interface", "Link layer address", "State"}
	fake.ShowOutputs["arp"] = formatTabulateTable(headers, [][]string{
		{"192.168.1.50", "eth1", "52:54:00:11:22:33", "REACHABLE"},
		{"192.168.1.77", "eth1", "", "FAILED"},
		{"203.0.113.1", "eth0", "f0:9f:c2:99:00:01", "REACHABLE"},
		{"192.168.1.10", "eth1", "02:00:00:12:34:57", "PERMANENT"},
		{"172.20.0.2", "pod-web", "8e:3f:11:00:00:02", "STALE"},
		{"192.168.1.20", "eth1", "02:00:00:12:34:56", "DELAY"},
		{"192.168.2.20", "bond0", "", "INCOMPLETE"},
		{"192.168.50.100", "eth1.50", "52:54:00:50:00:00", "REACHABLE"},
	})
	fake.ShowOutputs["ipv6 neighbors"] = formatTabulateTable(headers, [][]string{
		{"fe80::5054:ff:fe11:2233", "eth1", "52:54:00:11:22:33", "STALE"},
		{"fd00:1234:5678::100", "eth1", "52:54:00:11:22:33", "REACHABLE"},
		{"fd00:1234:5678::10", "eth1", "02:00:00:12:34:57", "PROBE"},
		{"fd00:1234:5678::66", "eth1", "", "FAILED"},
	})
}

// seedDHCPv6Leases fits the networks in the configuration. The branch offices
// have a prefix each, and one of them is known by its DUID only.
func seedDHCPv6Leases(fake *testutil.FakeVyOS, elapsed func() time.Duration) {
	start := time.Now().UTC()
	now := func() time.Time { return start.Add(elapsed()) }
	table := func(rows ...[]string) string {
		return formatTabulateTable(
			[]string{"IPv6 address", "MAC address", "State", "Last communication", "Lease expiration", "Remaining", "Pool", "Hostname", "Type", "DUID"},
			rows,
		)
	}
	lease := func(address, mac, pool, hostname, kind, duid string, age time.Duration) []string {
		const valid = 2 * time.Hour
		begin := now().Add(-(age + elapsed()) % (valid / 2))
		end := begin.Add(valid)
		left := int(end.Sub(now()).Seconds())
		return []string{
			address, mac, "active", begin.Format(time.DateTime), end.Format(time.DateTime),
			fmt.Sprintf("%d:%02d:%02d", left/3600, left/60%60, left%60), pool, hostname, kind, duid,
		}
	}
	fake.ShowFuncs["dhcpv6 server leases"] = func() string {
		const (
			nas      = "00:01:00:01:2a:bc:de:f0:02:00:00:12:34:57"
			laptop   = "00:01:00:01:2b:11:22:33:52:54:00:11:22:33"
			hamburg  = "00:01:00:01:2c:44:55:66:f0:9f:c2:30:01:01"
			bremen   = "00:03:00:01:52:54:00:30:01:02"
			wildcard = "00:04:5a:1c:77:20:91:3e:4f:00:8d:21:6b:0c:55:e1:32:09"
		)
		return table(
			lease("fd00:1234:5678::10", "02:00:00:12:34:57", "LAN", "nas", "IA_NA", nas, 12*time.Minute),
			lease("fd00:1234:5678::100", "52:54:00:11:22:33", "LAN", "laptop-anna", "IA_NA", laptop, 31*time.Minute),
			lease("fd00:1234:5678::1a0", "d4:6e:0e:44:55:66", "LAN", "-", "IA_NA", wildcard, 44*time.Minute),
			lease("fd00:1234:5678:50::9c1", "52:54:00:50:00:00", "GUESTS", "guest-1", "IA_NA", "00:03:00:01:52:54:00:50:00:00", 3*time.Minute),
			lease("fd00:1234:5678:30::1000", "f0:9f:c2:30:01:01", "ROUTERS", "hamburg", "IA_NA", hamburg, 20*time.Minute),
			lease("fd00:1234:9000::/56", "f0:9f:c2:30:01:01", "ROUTERS", "hamburg", "IA_PD", hamburg, 20*time.Minute),
			lease("fd00:1234:9000:100::/56", "-", "ROUTERS", "-", "IA_PD", bremen, 55*time.Minute),
		)
	}
	fake.ShowFuncs["dhcpv6 server vrf cameras leases"] = func() string {
		return table(
			lease("fd00:1234:5678:60::12", "02:00:00:60:00:02", "CAMERAS", "garage", "IA_NA", garageDUID, 9*time.Minute),
			lease("fd00:1234:5678:60::100", "02:00:00:60:00:07", "CAMERAS", "garden-left", "IA_NA", "00:03:00:01:02:00:00:60:00:07", 38*time.Minute),
		)
	}
}
