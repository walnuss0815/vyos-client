package main

import (
	"fmt"
	"strconv"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// seedConnections fits the NAT rules and the leases. The phone system has the
// static rule. Quiet connections count down and start again.
func seedConnections(fake *testutil.FakeVyOS, elapsed func() time.Duration) {
	const wan = "203.0.113.50"
	fake.ShowFuncs["conntrack table ipv4"] = func() string {
		var rows [][]string
		add := func(protocol, state, source, destination, replySource, replyDestination string, sent, received [2]int, lifetime, quiet int) {
			rows = append(rows, []string{
				source, destination, strconv.Itoa(sent[0]), strconv.Itoa(sent[1]),
				replySource, replyDestination, strconv.Itoa(received[0]), strconv.Itoa(received[1]),
				protocol, state, countdown(elapsed(), lifetime, quiet), "0", "",
			})
		}
		// A connection to the internet from the LAN.
		out := func(protocol, state, source, port, destination string, sent, received [2]int, lifetime, quiet int) {
			add(protocol, state, source+":"+port, destination, destination, wan+":"+port, sent, received, lifetime, quiet)
		}
		const tcp, udp, established = 432000, 180, "ESTABLISHED"

		out("tcp", established, "192.168.1.50", "51544", "198.51.100.80:443", [2]int{48211, 3919482}, [2]int{120394, 168394021}, tcp, 2)
		out("tcp", established, "192.168.1.50", "51560", "198.51.100.80:443", [2]int{312, 41022}, [2]int{298, 377120}, tcp, 41)
		out("udp", "", "192.168.1.50", "60112", "192.0.2.53:443", [2]int{1822, 240112}, [2]int{4031, 5120334}, udp, 4)
		out("tcp", established, "192.168.1.20", "40022", "198.51.100.143:993", [2]int{91, 9120}, [2]int{88, 20110}, tcp, 12)
		out("tcp", "TIME_WAIT", "192.168.1.20", "33812", "198.51.100.80:80", [2]int{6, 612}, [2]int{5, 1840}, 120, 65)
		out("tcp", "SYN_SENT", "192.168.1.20", "33990", "192.0.2.250:8080", [2]int{3, 180}, [2]int{}, 120, 8)
		out("udp", "", "192.168.1.10", "123", "192.0.2.123:123", [2]int{4, 304}, [2]int{4, 304}, udp, 20)
		out("tcp", established, "192.168.1.100", "49822", "198.51.100.22:22", [2]int{20931, 1720450}, [2]int{31077, 9204410}, tcp, 7204)
		add("icmp", "", "192.168.1.100", "192.0.2.1", "192.0.2.1", wan, [2]int{12, 1008}, [2]int{12, 1008}, 30, 3)
		add("udp", "", "192.168.1.30:5060", "198.51.100.60:5060", "198.51.100.60:5060", "203.0.113.20:5060", [2]int{410, 188600}, [2]int{402, 180900}, udp, 15)

		add("tcp", established, "198.51.100.23:55120", wan+":443", "192.168.1.10:443", "198.51.100.23:55120", [2]int{820, 71034}, [2]int{1604, 2093110}, tcp, 0)
		add("tcp", established, "192.0.2.77:41002", wan+":443", "192.168.1.10:443", "192.0.2.77:41002", [2]int{44, 5120}, [2]int{61, 80214}, tcp, 26)
		add("tcp", established, "198.51.100.9:50222", wan+":2222", "192.168.1.11:22", "198.51.100.9:50222", [2]int{5012, 402110}, [2]int{4870, 611020}, tcp, 97)
		// The LAN opens the public address, so both ends are translated.
		add("tcp", established, "192.168.1.50:51610", wan+":443", "192.168.1.10:443", "192.168.1.1:51610", [2]int{70, 8210}, [2]int{92, 101220}, tcp, 5)

		// Without NAT: to this router, to a branch office, and to a server with
		// more connections than the Diagnostics show.
		add("tcp", established, "192.168.1.50:52011", "192.168.1.1:443", "192.168.1.1:443", "192.168.1.50:52011", [2]int{2210, 301220}, [2]int{2503, 1822031}, tcp, 1)
		add("icmp", "", "192.168.1.50", "10.20.0.1", "10.20.0.1", "192.168.1.50", [2]int{4, 336}, [2]int{4, 336}, 30, 6)
		for i := range 240 {
			client, server := fmt.Sprintf("192.168.1.%d:%d", 60+i%40, 40000+i*13), "192.168.20.10:443"
			add("tcp", established, client, server, server, client, [2]int{40 + i, 5000 + 90*i}, [2]int{50 + i, 60000 + 900*i}, tcp, i)
		}

		return formatTabulateTable([]string{
			"Original src", "Original dst", "Original packets", "Original bytes",
			"Reply src", "Reply dst", "Reply packets", "Reply bytes",
			"Protocol", "State", "Timeout", "Mark", "Zone",
		}, rows)
	}
}

// countdown is the seconds left of `lifetime` for a connection that was quiet
// for `quiet` seconds when the router started.
func countdown(elapsed time.Duration, lifetime, quiet int) string {
	return strconv.Itoa(lifetime - (quiet+int(elapsed.Seconds()))%lifetime)
}
