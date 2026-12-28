package main

import "github.com/walnuss0815/vyos-client/backend/internal/testutil"

const ntpSourcesLegend = `
  .-- Source mode  '^' = server, '=' = peer, '#' = local clock.
 / .- Source state '*' = current best, '+' = combined, '-' = not combined,
| /             'x' = may be in error, '~' = too variable, '?' = unusable.
||                                                 .- xxxx [ yyyy ] +/- zzzz
||      Reachability register (octal) -.           |  xxxx = adjusted offset,
||      Log2(Polling interval) --.      |          |  yyyy = measured offset,
||                                \     |          |  zzzz = estimated error.
||                                 |    |           \
MS Name/IP address         Stratum Poll Reach LastRx Last sample               
===============================================================================
`

// seedServiceStatus fits the services in the configuration. The servers of
// the NTP pool have names of their own, and one dynamic DNS entry fails.
func seedServiceStatus(fake *testutil.FakeVyOS) {
	fake.ShowOutputs["ntp system"] = `Reference ID    : CB007119 (time-a.frankfurt.pool.example.net)
Stratum         : 3
Ref time (UTC)  : Mon Dec 28 09:41:12 2026
System time     : 0.000420906 seconds slow of NTP time
Last offset     : -0.000493080 seconds
RMS offset      : 0.000493080 seconds
Frequency       : 7.215 ppm slow
Residual freq   : -0.000 ppm
Skew            : 0.261 ppm
Root delay      : 0.021528207 seconds
Root dispersion : 0.004063052 seconds
Update interval : 64.5 seconds
Leap status     : Normal
`
	fake.ShowOutputs["ntp sources"] = ntpSourcesLegend +
		"^* time-a.frankfurt.pool.ex>     2   6   377    52   +952us[ +458us] +/-   12ms\n" +
		"^+ ptbtime1.ptb.de               1   6   377    50  -1997us[-2487us] +/-   15ms\n" +
		"^? 192.168.1.10                  4   6   377    51   +804us[ +705us] +/-   47ms\n" +
		"^- ntp3.example.org              3   6   377    49    +35ms[  +35ms] +/-  174ms\n" +
		"^x 203.0.113.77                  2   6   377    49  +4812ms[+4812ms] +/-   31ms\n"

	fake.ShowOutputs["dns dynamic status"] = formatTabulateTable(
		[]string{"Hostname", "IPv4 address", "IPv4 status", "IPv6 address", "IPv6 status", "Last update"},
		[][]string{
			{"office.example.com", "203.0.113.10", "good", "", "noconnect", "2026-12-24 03:12:45"},
			{"router.example.org", "", "badauth", "", "noconnect", "1970-01-01 01:00:00"},
			{"vpn.example.com", "203.0.113.10", "good", "", "noconnect", "2026-12-24 03:12:44"},
		},
	)
	fake.ShowOutputs["dns forwarding statistics"] = formatTabulateTable(
		[]string{"Cache entries", "Max cache entries", "Cache size"},
		[][]string{{"4183", "20000", "1216.32 kbytes"}},
	)
	fake.ShowOutputs["lldp neighbors"] = "Capability Codes: R - Router, B - Bridge, W - Wlan r - Repeater, S - Station\n" +
		"                  D - Docsis, T - Telephone, O - Other\n\n" + formatTabulateTable(
		[]string{"Device", "Local Port", "Protocol", "Capability", "Platform", "Remote Port"},
		[][]string{
			{"core-switch1", "eth1", "LLDP", "BR", "ExampleOS 12.4 on a 48 port switch, r", "GigabitEthernet1/0/24"},
			{"ap-floor1", "eth1", "LLDP", "BW", "Linux 6.6.119", "eth0"},
			{"SEP020000123460", "eth1", "CDP", "T", "", "Port 1"},
		},
	)
	fake.ShowOutputs["system updates"] = "Current version: 2026.11.28-0014-rolling\n\n" +
		"Update available: 2026.12.24-0014-rolling\n" +
		"Update URL: https://updates.example.com/vyos-2026.12.24-0014-rolling-generic-amd64.iso\n"
}
