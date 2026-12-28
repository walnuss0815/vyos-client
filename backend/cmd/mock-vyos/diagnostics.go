package main

import (
	"fmt"
	"net/netip"
	"strings"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// unreachable is the network whose addresses don't answer.
var unreachable = netip.MustParsePrefix("192.0.2.0/24")

// seedDiagnostics answers like a router whose provider is three hops away. Names
// that end in .invalid can't be resolved. It takes about as long as VyOS.
func seedDiagnostics(fake *testutil.FakeVyOS) {
	fake.Ping = func(host string, count int) (string, string) {
		address := resolve(host)
		if address == "" {
			return "ping: Unknown host: " + host + "\n", ""
		}
		var b strings.Builder
		fmt.Fprintf(&b, "PING %s (%s) 56(84) bytes of data.\n", host, address)
		time.Sleep(time.Duration(count-1) * time.Second)
		if isUnreachable(address) {
			time.Sleep(10 * time.Second)
			fmt.Fprintf(&b, "\n--- %s ping statistics ---\n%d packets transmitted, 0 received, 100%% packet loss, time %dms\n\n", host, count, (count-1)*1019)
			return b.String(), ""
		}
		for i := range count {
			fmt.Fprintf(&b, "64 bytes from %s: icmp_seq=%d ttl=57 time=%.1f ms\n", address, i+1, 11.2+float64(i*7%5)/10)
		}
		fmt.Fprintf(&b, "\n--- %s ping statistics ---\n%d packets transmitted, %d received, 0%% packet loss, time %dms\n"+
			"rtt min/avg/max/mdev = 11.200/11.400/11.600/0.163 ms\n", host, count, count, (count-1)*1002)
		return b.String(), ""
	}

	fake.Traceroute = func(host string) (string, string) {
		address := resolve(host)
		if address == "" {
			return "", "Unknown host: " + host + "\n"
		}
		time.Sleep(6 * time.Second)
		hops := []string{
			hop(1, "203.0.113.1", 1.204),
			hop(2, "???", 0),
			hop(3, "core1.fra.example.net", 9.871),
		}
		if isUnreachable(address) {
			hops = append(hops, hop(4, "???", 0))
		} else {
			hops = append(hops, hop(4, host, 11.392))
		}
		return fmt.Sprintf("{'report': {'mtr': {'src': 'edge-router1', 'dst': '%s', 'tos': 0, 'tests': 1, 'psize': '64', 'bitpattern': '0x00'}, 'hubs': [%s]}}\n",
			host, strings.Join(hops, ", ")), ""
	}

	headers := []string{
		"Original src", "Original dst", "Original packets", "Original bytes", "Reply src", "Reply dst",
		"Reply packets", "Reply bytes", "Protocol", "State", "Timeout", "Mark", "Zone",
	}
	connection := func(src, dst, replySrc, replyDst, protocol, state, timeout string) []string {
		return []string{src, dst, "0", "0", replySrc, replyDst, "0", "0", protocol, state, timeout, "0", ""}
	}
	rows := [][]string{
		// Through source NAT, through destination NAT, and within the LAN.
		connection("192.168.1.50:51514", "198.51.100.7:443", "198.51.100.7:443", "203.0.113.50:51514", "tcp", "ESTABLISHED", "431984"),
		connection("192.168.1.50:40112", "198.51.100.53:53", "198.51.100.53:53", "203.0.113.50:40112", "udp", "", "27"),
		connection("192.168.1.50", "198.51.100.7", "198.51.100.7", "203.0.113.50", "icmp", "", "12"),
		connection("198.51.100.99:60211", "203.0.113.50:443", "192.168.1.10:443", "198.51.100.99:60211", "tcp", "ESTABLISHED", "431871"),
		connection("192.168.1.50:49822", "192.168.1.1:443", "192.168.1.1:443", "192.168.1.50:49822", "tcp", "TIME_WAIT", "64"),
	}
	// A server with more connections than the page shows.
	for i := range 240 {
		client, server := fmt.Sprintf("192.168.1.%d:%d", 60+i%40, 40000+i*13), "192.168.20.10:443"
		rows = append(rows, connection(client, server, server, client, "tcp", "ESTABLISHED", fmt.Sprint(431000+i)))
	}
	fake.ShowOutputs["conntrack table ipv4"] = formatTabulateTable(headers, rows)
	fake.ShowOutputs["conntrack table ipv6"] = formatTabulateTable(headers, [][]string{
		connection("fd00:1234:5678::50:39410", "2001:db8:53::1:443", "2001:db8:53::1:443", "fd00:1234:5678::50:39410", "tcp", "ESTABLISHED", "431990"),
		connection("fd00:1234:5678::50", "2001:db8:53::1", "2001:db8:53::1", "fd00:1234:5678::50", "icmpv6", "", "29"),
	})

	fake.ShowOutputs["system processes extensive"] = `top - 13:20:04 up 23 days,  5:12,  1 user,  load average: 0.23, 0.31, 0.15
Tasks: 148 total,   1 running, 147 sleeping,   0 stopped,   0 zombie
%Cpu(s):  0.0 us,  0.0 sy,  0.0 ni,100.0 id,  0.0 wa,  0.0 hi,  0.0 si,  0.0 st 
MiB Mem :   7823.4 total,   5163.1 free,   2660.3 used,    411.4 buff/cache     
MiB Swap:      0.0 total,      0.0 free,      0.0 used.   5022.1 avail Mem 

    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND
      1 root      20   0  168188  12808   9368 S   0.0   0.2   0:04.42 systemd
      2 root      20   0       0      0      0 S   0.0   0.0   0:00.00 kthreadd
    362 root      20   0  199436 173572  24264 S   0.0   2.2   0:06.63 python3
    363 root      20   0  440496 187252  24836 S   0.0   2.3   0:08.28 python3
   1311 frr       15  -5 1579608  18016   5312 S   0.0   0.2   1:12.06 zebra
   1319 frr       15  -5  184044  15220   4604 S   0.0   0.2   2:40.31 bgpd
   2830 root      20   0  248412  85764  24528 S   0.0   1.1   0:02.29 vyos-ht+
   2842 www-data  20   0   21332   7316   5548 S   0.0   0.1   0:00.02 nginx
   4410 root      20   0    2.4g   1.2g  61200 S   0.0  15.7  93:11.50 suricata
`
}

func hop(number int, host string, ms float64) string {
	loss := 0.0
	if host == "???" {
		loss = 100
	}
	return fmt.Sprintf("{'count': %d, 'host': '%s', 'Loss%%': %.1f, 'Snt': 1, 'Last': %[4]g, 'Avg': %[4]g, 'Best': %[4]g, 'Wrst': %[4]g, 'StDev': 0.0}", number, host, loss, ms)
}

// resolve returns the address of host, or nothing if there is none.
func resolve(host string) string {
	if _, err := netip.ParseAddr(host); err == nil {
		return host
	}
	if strings.HasSuffix(host, ".invalid") {
		return ""
	}
	return "198.51.100.7"
}

func isUnreachable(address string) bool {
	parsed, err := netip.ParseAddr(address)
	return err == nil && unreachable.Contains(parsed)
}
