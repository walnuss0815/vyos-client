package main

import (
	"fmt"
	"math"
	"time"
)

// signal is a value moving around base. Its waves have unrelated
// periods, so the sum doesn't visibly repeat.
type signal struct {
	base  float64
	waves []wave
}

type wave struct {
	amplitude float64
	period    float64 // seconds
}

func (s signal) at(t float64) float64 {
	v := s.base
	for _, w := range s.waves {
		v += w.amplitude * math.Sin(2*math.Pi*t/w.period)
	}
	return v
}

// integral is the exact area under at from 0 to t, so counters built
// from it give the intended rate whatever the poll interval.
func (s signal) integral(t float64) float64 {
	v := s.base * t
	for _, w := range s.waves {
		v += w.amplitude * w.period / (2 * math.Pi) * (1 - math.Cos(2*math.Pi*t/w.period))
	}
	return v
}

// The amplitudes of each signal add up to its distance from base to
// either end of its range.
var (
	// Mbit/s: 40 to 250 down, 10 to 40 up.
	downRate = signal{145, []wave{{38, 171}, {27, 67}, {18, 29}, {13, 13.7}, {9, 7.9}}}
	upRate   = signal{25, []wave{{5, 139}, {4, 53}, {3, 23}, {3, 9.1}}}

	// Percent.
	load1Base  = signal{14, []wave{{2, 83}, {2, 19}}}
	load5      = signal{20, []wave{{4, 610}}}
	load15     = signal{19, []wave{{2, 1900}}}
	memoryUsed = signal{34, []wave{{2, 211}, {1, 47}}}
)

// load1 adds short peaks to load1Base, 10 to 45% overall.
func load1(t float64) float64 {
	peak := func(height, interval float64) float64 {
		return height * math.Pow(math.Sin(math.Pi*t/interval), 12)
	}
	return load1Base.at(t) + peak(15, 97) + peak(12, 151)
}

// uptimeAtStart is how long the router has been up when the demo starts.
const uptimeAtStart = (((23*24+5)*60+12)*60 + 45) * time.Second

func uptimeOutput(elapsed time.Duration) string {
	t := elapsed.Seconds()
	up := int((elapsed + uptimeAtStart).Seconds())
	return fmt.Sprintf("Uptime: %dw %dd %dh %dm %ds\n\n"+
		"Load averages:\n"+
		"1  minute:   %.1f%%\n"+
		"5  minutes:  %.1f%%\n"+
		"15 minutes:  %.1f%%", up/604800, up/86400%7, up/3600%24, up/60%60, up%60, load1(t), load5.at(t), load15.at(t))
}

func memoryOutput(elapsed time.Duration) string {
	const total = 764 // hundredths of a GB, so free + used is exactly total
	used := int(math.Round(total * memoryUsed.at(elapsed.Seconds()) / 100))
	gb := func(hundredths int) float64 { return float64(hundredths) / 100 }
	return fmt.Sprintf("Total: %.2f GB\nFree:  %.2f GB\nUsed:  %.2f GB", gb(total), gb(total-used), gb(used))
}

// interfacesOutput mirrors the eth0 (WAN) traffic on eth1 (LAN). The
// counters start well above zero, like on a router that has been up
// for a while.
func interfacesOutput(elapsed time.Duration) string {
	const (
		bytesPerMbit = 1e6 / 8
		lanFactor    = 1.02 // eth1 also carries some traffic for the router itself
	)
	t := elapsed.Seconds()
	down := 1893482947162 + bytesPerMbit*downRate.integral(t)
	up := 228148663091 + bytesPerMbit*upRate.integral(t)

	interfaces := []map[string]any{
		{
			"ifname":    "lo",
			"mtu":       65536,
			"operstate": "UNKNOWN",
			"address":   "00:00:00:00:00:00",
			"flags":     []string{"LOOPBACK", "UP", "LOWER_UP"},
			"addr_info": []map[string]any{
				{"family": "inet", "local": "127.0.0.1", "prefixlen": 8, "scope": "host"},
				{"family": "inet", "local": "10.255.255.254", "prefixlen": 32, "scope": "global"},
				{"family": "inet6", "local": "::1", "prefixlen": 128, "scope": "host"},
			},
		},
		{
			"ifname":    "eth0",
			"mtu":       1500,
			"operstate": "UP",
			"address":   "52:54:00:aa:bb:cc",
			"ifalias":   "WAN",
			"flags":     []string{"BROADCAST", "MULTICAST", "UP", "LOWER_UP"},
			"addr_info": []map[string]any{
				{
					"family": "inet", "local": "203.0.113.50", "prefixlen": 24, "scope": "global",
					"dynamic": true, "valid_life_time": int(providerLeaseLeft(elapsed).Seconds()),
				},
			},
			"stats64": map[string]any{
				"rx": map[string]any{"bytes": int64(down), "errors": 0, "dropped": 340 + int64(t/45)},
				"tx": map[string]any{"bytes": int64(up), "errors": 0, "dropped": 0},
			},
		},
		{
			"ifname":    "eth1",
			"mtu":       1500,
			"operstate": "UP",
			"address":   "52:54:00:dd:ee:ff",
			"ifalias":   "LAN",
			"flags":     []string{"BROADCAST", "MULTICAST", "UP", "LOWER_UP"},
			"addr_info": []map[string]any{
				{"family": "inet", "local": "192.168.1.1", "prefixlen": 24, "scope": "global"},
				{"family": "inet6", "local": "fd00:1234:5678::1", "prefixlen": 64, "scope": "global"},
			},
			"stats64": map[string]any{
				"rx": map[string]any{"bytes": int64(up * lanFactor)},
				"tx": map[string]any{"bytes": int64(down * lanFactor)},
			},
		},
	}
	// The others have a share of the traffic above. eth5 has no
	// configuration, and the configured eth6 is missing.
	for _, i := range []struct {
		name, state, mac, alias, address string
		prefixLen, mtu                   int
		rx, tx                           float64 // bytes before the start
		share                            float64
		errors                           int64
	}{
		{"eth1.50", "UP", "52:54:00:dd:ee:ff", "Guests", "192.168.50.1", 24, 1500, 21.4e9, 187.2e9, 0.12, 0},
		{"eth1.60", "DOWN", "52:54:00:dd:ee:ff", "Cameras", "", 0, 1500, 0, 0, 0, 0},
		{"eth1.90", "UP", "52:54:00:dd:ee:ff", "Second provider", "", 0, 1500, 0, 1.4e6, 0, 0},
		{"eth2", "UP", "52:54:00:11:00:02", "Switch, port 1", "", 0, 9000, 612.8e9, 594.1e9, 0.31, 0},
		{"eth3", "DOWN", "52:54:00:11:00:02", "Switch, port 2", "", 0, 9000, 0, 0, 0, 0},
		// A bad cable.
		{"eth4", "UP", "52:54:00:11:00:04", "", "", 0, 1500, 3.2e9, 9.7e9, 0.01, 12 + int64(t/90)},
		{"eth5", "DOWN", "52:54:00:11:00:05", "", "", 0, 1500, 0, 0, 0, 0},
		{"eth7", "UP", "52:54:00:11:00:07", "Lab, second cable", "", 0, 1500, 4.1e6, 0, 0, 0},
		{"eth8", "UP", "52:54:00:11:00:02", "Switch, port 3", "", 0, 9000, 0, 2.2e6, 0, 0},
		{"eth9", "UP", "52:54:00:11:00:09", "Lab, test bench", "", 0, 1500, 2.2e6, 9.1e6, 0, 0},
		{"eth10", "UP", "52:54:00:10:00:0a", "Internet exchange", "198.51.100.129", 25, 9000, 1.4e9, 1.1e9, 0, 0},
		{"eth11", "UP", "52:54:00:10:00:0b", "Customers", "", 0, 9000, 2.2e9, 1.9e9, 0, 0},
		{"eth11.200", "UP", "52:54:00:10:00:0b", "Customers with NAT", "100.64.0.1", 16, 9000, 0.4e9, 0.3e9, 0, 0},
		{"eth11.201", "UP", "52:54:00:10:00:0b", "Servers with own addresses", "198.51.100.1", 26, 9000, 1.7e9, 1.5e9, 0, 0},
		{"bond0", "UP", "52:54:00:11:00:02", "Uplink to the switch", "192.168.2.1", 24, 9000, 612.8e9, 594.1e9, 0.31, 0},
		{"bond0.20", "UP", "52:54:00:11:00:02", "Servers", "192.168.20.1", 24, 9000, 583.5e9, 566.4e9, 0.28, 0},
		{"bond0.30", "UP", "52:54:00:11:00:02", "Phones", "192.168.30.1", 24, 1500, 18.9e9, 19.3e9, 0.02, 0},
		{"br0", "UP", "52:54:00:11:00:04", "Lab", "192.168.3.1", 24, 1500, 3.1e9, 9.5e9, 0.01, 0},
		{"br0.70", "UP", "52:54:00:11:00:04", "Test devices", "192.168.70.1", 24, 1500, 1.2e9, 4.4e9, 0.005, 0},
		{"vppgre0", "UNKNOWN", "", "Backup data center", "10.60.255.1", 30, 1476, 0, 96e3, 0, 0},
		{"vppvxlan0", "UNKNOWN", "02:fe:3d:32:63:bf", "Customer network in both data centers", "", 0, 1450, 0, 12e3, 0, 0},
		{"vpplo0", "UNKNOWN", "02:ab:c2:23:27:c0", "Router in the customer network", "10.42.0.1", 24, 9000, 88e3, 64e3, 0, 0},
		{"wg0", "UNKNOWN", "", "Branch office Cologne", "10.30.255.1", 30, 1420, 18.2e9, 7.1e9, 0.01, 0},
		{"wg1", "UNKNOWN", "", "Phones and laptops", "10.10.0.1", 24, 1420, 392e6, 5.2e9, 0.005, 0},
	} {
		flags := []string{"BROADCAST", "MULTICAST"}
		if i.name != "eth1.60" {
			flags = append(flags, "UP")
		}
		addresses := []map[string]any{}
		if i.address != "" {
			addresses = append(addresses, map[string]any{
				"family": "inet", "local": i.address, "prefixlen": i.prefixLen, "scope": "global",
			})
		}
		interfaces = append(interfaces, map[string]any{
			"ifname":    i.name,
			"mtu":       i.mtu,
			"operstate": i.state,
			"address":   i.mac,
			"ifalias":   i.alias,
			"flags":     flags,
			"addr_info": addresses,
			"stats64": map[string]any{
				"rx": map[string]any{"bytes": int64(i.rx + i.share*bytesPerMbit*upRate.integral(t)), "errors": i.errors, "dropped": 0},
				"tx": map[string]any{"bytes": int64(i.tx + i.share*bytesPerMbit*downRate.integral(t)), "errors": 0, "dropped": 0},
			},
		})
	}
	for _, iface := range interfaces {
		if link, ok := linkInfo[iface["ifname"].(string)]; ok {
			iface["master"], iface["linkinfo"] = link.master, link.info
		}
	}
	interfaces = append(interfaces, virtualInterfacesOutput(elapsed)...)
	interfaces = append(interfaces, rareInterfacesOutput()...)
	interfaces = append(interfaces, wirelessOutput(elapsed)...)
	return mustJSON(addInternetAccess(interfaces, elapsed))
}
