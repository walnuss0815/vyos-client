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

func uptimeOutput(elapsed time.Duration) string {
	t := elapsed.Seconds()
	return fmt.Sprintf("Uptime: 3w 2d 5h 12m 45s\n\n"+
		"Load averages:\n"+
		"1  minute:   %.1f%%\n"+
		"5  minutes:  %.1f%%\n"+
		"15 minutes:  %.1f%%", load1(t), load5.at(t), load15.at(t))
}

func memoryOutput(elapsed time.Duration) string {
	const total = 383 // hundredths of a GB, so free + used is exactly total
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
	down := 48923847162 + bytesPerMbit*downRate.integral(t)
	up := 12938471625 + bytesPerMbit*upRate.integral(t)

	interfaces := []map[string]any{
		{
			"ifname":    "lo",
			"mtu":       65536,
			"operstate": "UNKNOWN",
			"address":   "00:00:00:00:00:00",
			"flags":     []string{"LOOPBACK", "UP", "LOWER_UP"},
			"addr_info": []map[string]any{
				{"family": "inet", "local": "127.0.0.1", "prefixlen": 8, "scope": "host"},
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
				{"family": "inet", "local": "203.0.113.50", "prefixlen": 24, "scope": "global"},
			},
			"stats64": map[string]any{
				"rx": map[string]any{"bytes": int64(down)},
				"tx": map[string]any{"bytes": int64(up)},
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
	// The others are idle. eth5 has no configuration, and the configured
	// eth6 is missing.
	for _, i := range []struct {
		name, state, mac, alias, address string
		prefixLen, mtu                   int
	}{
		{"eth1.50", "UP", "52:54:00:dd:ee:ff", "Guests", "192.168.50.1", 24, 1500},
		{"eth1.60", "DOWN", "52:54:00:dd:ee:ff", "Cameras", "", 0, 1500},
		{"eth2", "UP", "52:54:00:11:00:02", "Switch, port 1", "", 0, 9000},
		{"eth3", "DOWN", "52:54:00:11:00:02", "Switch, port 2", "", 0, 9000},
		{"eth4", "UP", "52:54:00:11:00:04", "", "", 0, 1500},
		{"eth5", "DOWN", "52:54:00:11:00:05", "", "", 0, 1500},
		{"bond0", "UP", "52:54:00:11:00:02", "Uplink to the switch", "192.168.2.1", 24, 9000},
		{"bond0.20", "UP", "52:54:00:11:00:02", "Servers", "192.168.20.1", 24, 9000},
		{"bond0.30", "UP", "52:54:00:11:00:02", "Phones", "192.168.30.1", 24, 1500},
		{"br0", "UP", "52:54:00:11:00:04", "Lab", "192.168.3.1", 24, 1500},
		{"br0.70", "UP", "52:54:00:11:00:04", "Test devices", "192.168.70.1", 24, 1500},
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
				"rx": map[string]any{"bytes": 48213004},
				"tx": map[string]any{"bytes": 21840112},
			},
		})
	}
	return mustJSON(interfaces)
}
