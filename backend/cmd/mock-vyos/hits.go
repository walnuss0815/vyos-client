package main

import (
	"strings"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// seedRuleHits populates the counters of the firewall and NAT rules. Like
// on a router, disabled rules are missing.
func seedRuleHits(fake *testutil.FakeVyOS) {
	var firewall strings.Builder
	firewall.WriteString("Rulesets Information\n")
	section := func(title string, headers []string, rows ...[]string) {
		firewall.WriteString("\n---------------------------------\n" + title + "\n\n" + formatTabulateTable(headers, rows) + "\n\n")
	}
	states := []string{"State", "Packets", "Bytes", "Conditions"}
	rules := []string{"Rule", "Action", "Protocol", "Packets", "Bytes", "Conditions"}

	section("ipv4 State Policy", states,
		[]string{"established", "1482033911", "1893482947162", "ct state established  accept"},
		[]string{"invalid", "20418", "1102572", "ct state invalid"},
		[]string{"related", "9120", "802560", "ct state related  accept"})
	section(`ipv4 Firewall "input filter"`, rules,
		[]string{"10", "accept", "all", "0", "0", "ct state { established, related }  accept"},
		[]string{"20", "accept", "tcp", "4251", "3005791", "tcp dport { 22, 443 } iifname @I_TRUSTED  accept"},
		[]string{"30", "accept", "icmp", "812", "68208", "icmp type echo-request limit rate 5/second  accept"},
		[]string{"40", "drop", "tcp", "96", "5760", "tcp dport 23 iifname \"eth0\" add @DA_SCANNERS { ip saddr timeout 1h }"},
		[]string{"default", "drop", "all", "183422", "12951004", ""})
	section(`ipv4 Firewall "prerouting raw"`, rules,
		[]string{"10", "drop", "all", "38", "2280", "ip saddr @N_BRANCH-OFFICES iifname \"eth0\""},
		[]string{"20", "notrack", "udp", "90311", "6321770", "udp dport 53  notrack"},
		[]string{"default", "accept", "all", "1491187209", "1904321077310", ""})
	section(`ipv4 Firewall "forward filter"`, rules,
		[]string{"5", "offload", "all", "412093", "49451160", "ct state { established, related }  flow add @VYOS_FLOWTABLE_FAST"},
		[]string{"10", "continue", "tcp", "88412", "5304720", "oifname \"eth0\" tcp flags & (syn | ack) == syn  tcp option maxseg size set 1360  continue"},
		[]string{"20", "drop", "all", "1204", "91504", "ether saddr @M_KIDS meta day { \"Monday\", \"Tuesday\" }  drop"},
		[]string{"30", "drop", "tcp", "731", "43860", "ct state new tcp dport 22 add @RECENT_FWD_filter_30"},
		[]string{"40", "continue", "udp", "4120", "824000", "ip dscp 46  continue"},
		[]string{"50", "accept", "all", "310", "24180", "meta ipsec 1  accept"},
		[]string{"default", "accept", "all", "9120447", "729635760", ""})
	section(`ipv4 Firewall "name WAN-LAN-v4"`, rules,
		[]string{"10", "accept", "tcp", "1204331", "72259860", "ip daddr @A_MOCK-SERVERS tcp dport 443  accept"},
		[]string{"20", "jump", "all", "310", "24180", "ip saddr @N_BRANCH-OFFICES  jump NAME_BRANCHES-v4"},
		[]string{"default", "drop", "all", "59027", "3541620", ""})
	section(`ipv4 Firewall "name BRANCHES-v4"`, rules,
		[]string{"10", "accept", "tcp_udp", "298", "23244", "meta l4proto { tcp, udp } th dport 53  accept"},
		[]string{"default", "return", "all", "12", "936", ""})
	section(`ipv4 Firewall "name LAN-LOCAL-v4"`, rules,
		[]string{"default", "accept", "all", "88213", "7057040", ""})
	section(`ipv4 Firewall "name ALLOW-ALL-v4"`, rules,
		[]string{"default", "accept", "all", "9120447", "729635760", ""})
	section("ipv6 State Policy", states,
		[]string{"established", "80221", "68187850", "ct state established  accept"})
	section(`ipv6 Firewall "name WAN-LAN-v6"`, rules,
		[]string{"10", "accept", "tcp", "0", "0", "ip6 daddr @A6_MOCK-SERVERS-6 tcp dport 443  accept"},
		[]string{"20", "accept", "ipv6-icmp", "77", "8008", "icmpv6 type echo-request  accept"},
		[]string{"default", "drop", "all", "2", "160", ""})
	section(`ipv6 Firewall "name ALLOW-ALL-v6"`, rules,
		[]string{"default", "accept", "all", "4410", "352800", ""})
	section(`ipv6 Firewall "prerouting raw"`, rules,
		[]string{"10", "drop", "all", "0", "0", "ip6 daddr 64:ff9b::c0a8:0/112"},
		[]string{"default", "accept", "all", "84710", "68541010", ""})
	section(`bridge Firewall "forward filter"`, rules,
		[]string{"10", "drop", "all", "310", "24800", "ether type 8021q vlan id 30 vlan type ip6"},
		[]string{"20", "jump", "all", "48201", "60251250", "iifname \"eth3\"  jump NAME_CAMERAS"},
		[]string{"30", "drop", "all", "7", "588", "ip daddr @A_MOCK-SERVERS ether saddr != @M_KIDS"},
		[]string{"default", "accept", "all", "920114", "805099750", ""})
	section(`bridge Firewall "name CAMERAS"`, rules,
		[]string{"10", "accept", "all", "120", "3360", "ether type arp  accept"},
		[]string{"20", "accept", "tcp", "48012", "60246912", "ip daddr 192.168.1.20 tcp dport 554  accept"},
		[]string{"default", "drop", "all", "69", "978", ""})
	fake.ShowOutputs["firewall"] = firewall.String()

	nat := []string{"Rule", "Packets", "Bytes", "Interface"}
	fake.ShowOutputs["nat source statistics"] = formatTabulateTable(nat, [][]string{
		{"10", "310", "24180", "eth0"},
		{"20", "9120447", "729635760", "eth0"},
		{"40", "18233", "3646600", "eth0"},
		{"50", "96", "5760", "eth0"},
	})
	fake.ShowOutputs["nat destination statistics"] = formatTabulateTable(nat, [][]string{
		{"10", "1204331", "72259860", "eth0"},
		{"20", "0", "0", "eth0"},
		{"30", "2204", "119016", "eth0"},
		{"40", "51877", "3631390", "TRUSTED"},
	})
}
