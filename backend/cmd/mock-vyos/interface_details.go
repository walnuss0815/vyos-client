package main

import (
	"fmt"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// linkInfo has the details of bonds, bridges and their members. bond0 has a
// port without a cable, and one whose other end doesn't speak LACP. br0 has two
// cables to the same switch, so that one of them has to wait.
var linkInfo = map[string]struct {
	master string
	info   map[string]any
}{
	"bond0": {"", map[string]any{"info_kind": "bond", "info_data": map[string]any{"mode": "802.3ad"}}},
	"eth2":  {"bond0", bondPort("ACTIVE", "UP", 1, 63)},
	"eth3":  {"bond0", bondPort("BACKUP", "DOWN", 4, 0)},
	"eth8":  {"bond0", bondPort("BACKUP", "UP", 0, 0)},
	"br0": {"", map[string]any{"info_kind": "bridge", "info_data": map[string]any{
		"stp_state": 1, "bridge_id": "8000.52:54:00:11:00:04", "root_id": "1000.52:54:00:70:00:01",
	}}},
	"eth4": {"br0", bridgePort("forwarding")},
	"eth7": {"br0", bridgePort("blocking")},
	"eth9": {"br0", bridgePort("forwarding")},
}

func bondPort(state, link string, failures, partnerState int) map[string]any {
	return map[string]any{"info_slave_kind": "bond", "info_slave_data": map[string]any{
		"state": state, "mii_status": link, "link_failure_count": failures, "ad_partner_oper_port_state": partnerState,
	}}
}

func bridgePort(state string) map[string]any {
	return map[string]any{"info_slave_kind": "bridge", "info_slave_data": map[string]any{"state": state}}
}

const providerLease = 24 * time.Hour

// providerLeaseLeft is renewed after half of the time.
func providerLeaseLeft(elapsed time.Duration) time.Duration {
	return providerLease - (5*time.Hour+elapsed)%(providerLease/2)
}

// seedInterfaceDetails has a lease for eth0, but none for eth1.90, whose
// provider doesn't answer. eth4 has a bad cable.
func seedInterfaceDetails(fake *testutil.FakeVyOS, elapsed func() time.Duration) {
	start := time.Now().UTC()
	fake.ShowFuncs["dhcp client leases"] = func() string {
		const format = "Mon Jan 02 15:04:05 MST 2006"
		expiry := start.Add(elapsed() + providerLeaseLeft(elapsed()))
		return "Interface    eth0\n" +
			"IP address   203.0.113.50                 [Active]\n" +
			"Subnet Mask  255.255.255.0\n" +
			"Domain Name  provider.example\n" +
			"Router       203.0.113.1\n" +
			"Name Server  203.0.113.53 203.0.113.54\n" +
			"DHCP Server  203.0.113.2\n" +
			"Lease Time   86400\n" +
			"VRF          default\n" +
			"Last Update  " + expiry.Add(-providerLease).Format(format) + "\n" +
			"Expiry       " + expiry.Format(format) + "\n"
	}

	boot := start.Add(-uptimeAtStart)
	for _, name := range []string{
		"eth0", "eth1", "eth1.50", "eth1.90", "eth2", "eth5", "eth7", "eth8", "eth9", "bond0", "bond0.20", "bond0.30", "br0", "br0.70", "wg0", "wg1",
	} {
		fake.ShowOutputs["bridge "+name+" detail"] = linkChanges(name, 1, boot, 2, boot)
	}
	fake.ShowOutputs["bridge eth1.60 detail"] = linkChanges("eth1.60", 0, time.Time{}, 0, time.Time{})
	fake.ShowOutputs["bridge eth3 detail"] = linkChanges("eth3", 4, start.Add(-50*time.Hour), 5, start.Add(-49*time.Hour))
	fake.ShowOutputs["bridge eth4 detail"] = linkChanges("eth4", 87, start.Add(-3*time.Minute), 87, start.Add(-4*time.Minute))

	fake.ShowOutputs["bridge br0 fdb"] = formatTabulateTable([]string{"Interface", "Mac address", "State", "Flags"}, [][]string{
		{"eth4", "52:54:00:70:00:01", "", ""},
		{"eth4", "70:b3:d5:12:3a:bc", "", ""},
		{"eth4", "70:b3:d5:12:3a:bc", "", ""},
		{"eth4", "70:b3:d5:99:9a:bc", "", ""},
		{"eth4", "52:54:00:11:00:04", "permanent", ""},
		{"eth4", "33:33:00:00:00:01", "permanent", "self"},
		{"eth7", "52:54:00:11:00:07", "permanent", ""},
		{"br0", "52:54:00:11:00:04", "permanent", ""},
	})
}

// linkChanges is what `show bridge <interface> detail` begins with.
func linkChanges(name string, ups int, lastUp time.Time, downs int, lastDown time.Time) string {
	at := func(t time.Time) string {
		if t.IsZero() {
			return "(never)"
		}
		return t.Format("2006/01/02 15:04:05.00")
	}
	return fmt.Sprintf("Interface %s is up, line protocol is up\n"+
		"  Link ups:   %5d    last: %s\n  Link downs: %5d    last: %s\n  vrf: default\n",
		name, ups, at(lastUp), downs, at(lastDown))
}
