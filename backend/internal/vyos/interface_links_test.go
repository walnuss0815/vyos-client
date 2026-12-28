package vyos_test

import (
	"context"
	"encoding/json"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// Shortened answers of `ip`. The members of bond0 have all states of a partner,
// and bond1 is one without LACP.
const linkInfoFixture = `[
  {"ifname":"lo","linkinfo":null},
  {"ifname":"bond0","linkinfo":{"info_kind":"bond","info_data":{"mode":"802.3ad","miimon":100,"ad_info":{"aggregator":1,"num_ports":1,"partner_mac":"02:00:00:00:07:04"}}}},
  {"ifname":"eth1","master":"bond0","linkinfo":{"info_slave_kind":"bond","info_slave_data":{"state":"ACTIVE","mii_status":"UP","link_failure_count":3,"ad_aggregator_id":1,"ad_partner_oper_port_state":63,"ad_partner_oper_port_state_str":["active","short_timeout","aggregating","in_sync","collecting","distributing"]}}},
  {"ifname":"eth2","master":"bond0","linkinfo":{"info_slave_kind":"bond","info_slave_data":{"state":"BACKUP","mii_status":"UP","link_failure_count":0,"ad_aggregator_id":2,"ad_partner_oper_port_state":0,"ad_partner_oper_port_state_str":[]}}},
  {"ifname":"eth3","master":"bond0","linkinfo":{"info_slave_kind":"bond","info_slave_data":{"state":"BACKUP","mii_status":"GOING_BACK","link_failure_count":0,"ad_partner_oper_port_state":7}}},
  {"ifname":"bond1","master":"br0","linkinfo":{"info_kind":"bond","info_data":{"mode":"active-backup"},"info_slave_kind":"bridge","info_slave_data":{"state":"blocking","priority":32}}},
  {"ifname":"eth4","master":"bond1","linkinfo":{"info_slave_kind":"bond","info_slave_data":{"state":"BACKUP","mii_status":"DOWN","link_failure_count":1}}},
  {"ifname":"br0","linkinfo":{"info_kind":"bridge","info_data":{"stp_state":1,"bridge_id":"8000.02:00:00:00:00:01","root_id":"8000.02:00:00:00:00:01"}}},
  {"ifname":"br1","linkinfo":{"info_kind":"bridge","info_data":{"stp_state":1,"bridge_id":"8000.02:00:00:00:00:02","root_id":"1000.02:00:00:00:00:01"}}},
  {"ifname":"red","linkinfo":{"info_kind":"vrf","info_data":{"table":100}}},
  {"ifname":"eth5","master":"red","linkinfo":{"info_slave_kind":"vrf","info_slave_data":{"table":100}}},
  {"ifname":"br2","linkinfo":{"info_kind":"bridge","info_data":["new"],"info_slave_kind":"bond","info_slave_data":{"state":1}}}
]`

func TestShowInterfaces_BondsAndBridges(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	fake.ShowOutputs["interfaces kernel json"] = linkInfoFixture
	got, err := newTestClient(t, fake).ShowInterfaces(context.Background())
	if err != nil {
		t.Fatalf("ShowInterfaces: %v", err)
	}
	want := map[string]vyos.Interface{
		"lo":    {},
		"bond0": {Bond: &vyos.Bond{Mode: "802.3ad"}},
		"eth1":  {BondPort: &vyos.BondPort{Bond: "bond0", State: "active", Link: "up", Partner: "ready", Failures: 3}},
		"eth2":  {BondPort: &vyos.BondPort{Bond: "bond0", State: "backup", Link: "up", Partner: "none"}},
		"eth3":  {BondPort: &vyos.BondPort{Bond: "bond0", State: "backup", Link: "going_back", Partner: "negotiating"}},
		"bond1": {Bond: &vyos.Bond{Mode: "active-backup"}, BridgePort: &vyos.BridgePort{Bridge: "br0", State: "blocking"}},
		"eth4":  {BondPort: &vyos.BondPort{Bond: "bond1", State: "backup", Link: "down", Failures: 1}},
		"br0":   {Bridge: &vyos.Bridge{STP: true, Root: true}},
		"br1":   {Bridge: &vyos.Bridge{STP: true}},
		"red":   {},
		"eth5":  {},
		"br2":   {},
	}
	if len(got) != len(want) {
		t.Fatalf("got %d interfaces, want %d", len(got), len(want))
	}
	for _, iface := range got {
		links := vyos.Interface{Bond: iface.Bond, BondPort: iface.BondPort, Bridge: iface.Bridge, BridgePort: iface.BridgePort}
		if !reflect.DeepEqual(links, want[iface.Name]) {
			b, _ := json.Marshal(links)
			t.Errorf("%s = %s", iface.Name, b)
		}
	}
}

func TestShowInterfaces_AddressesWithATimeLimit(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	fake.ShowOutputs["interfaces kernel json"] = `[{"ifname":"eth0","addr_info":[
		{"local":"198.51.100.20","dynamic":true,"valid_life_time":86242,"preferred_life_time":86242},
		{"local":"2001:db8::20","dynamic":true,"valid_life_time":4294967295},
		{"local":"192.0.2.1","valid_life_time":4294967295}]}]`
	got, err := newTestClient(t, fake).ShowInterfaces(context.Background())
	if err != nil {
		t.Fatalf("ShowInterfaces: %v", err)
	}
	for i, want := range []int64{86242, 0, 0} {
		if address := got[0].Addresses[i]; address.ValidSeconds != want {
			t.Errorf("%s: ValidSeconds = %d, want %d", address.Address, address.ValidSeconds, want)
		}
	}
}

func TestShowLinkChanges(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	for name, tt := range map[string]struct {
		text string
		want vyos.LinkChanges
	}{
		"rolling": {
			"Interface eth3 is up, line protocol is up\n" +
				"  Link ups:       6    last: 2026/12/27 23:28:26.69\n" +
				"  Link downs:    12    last: 2026/12/27 23:28:21.73\n" +
				"  Total Carrier Changes: 4\n  vrf: default\n",
			vyos.LinkChanges{Ups: 6, Downs: 12, LastChange: "2026-12-27 23:28:26", UpSince: "2026-12-27 23:28:26"},
		},
		"stream": {
			"Interface eth3 is up, line protocol is up\n" +
				"  Link ups:       1    last: 2026/12/27 23:38:42.07\n" +
				"  Link downs:     0    last: (never)\n  vrf: default\n",
			vyos.LinkChanges{Ups: 1, LastChange: "2026-12-27 23:38:42", UpSince: "2026-12-27 23:38:42"},
		},
		// 2025.11 can lose track of a PPPoE connection.
		"down": {
			"  Link ups:       1    last: 2026/12/27 23:38:42.07\n  Link downs:     1    last: 2026/12/27 23:40:00.01\n",
			vyos.LinkChanges{Ups: 1, Downs: 1, LastChange: "2026-12-27 23:40:00"},
		},
		"never": {
			"  Link ups:       0    last: (never)\n  Link downs:     0    last: (never)\n",
			vyos.LinkChanges{},
		},
	} {
		fake.ShowOutputs["bridge eth3 detail"] = tt.text
		if got, err := c.ShowLinkChanges(context.Background(), "eth3"); err != nil || got != tt.want {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, tt.want)
		}
	}
	for _, text := range []string{"", "% Can't find interface eth3\n", "Traceback (most recent call last):\n"} {
		fake.ShowOutputs["bridge eth3 detail"] = text
		if got, err := c.ShowLinkChanges(context.Background(), "eth3"); err == nil {
			t.Errorf("%q = %+v, want an error", text, got)
		}
	}
}

func TestIsInterfaceName(t *testing.T) {
	for _, name := range []string{"eth0", "eth0.100.200", "pppoe0", "veth-good", "a23456789012345"} {
		if !vyos.IsInterfaceName(name) {
			t.Errorf("%q isn't a name", name)
		}
	}
	for _, name := range []string{"", "eth0 json", "eth0\n", `eth0"`, "$(id)", "eth0;id", "-c", "a234567890123456"} {
		if vyos.IsInterfaceName(name) {
			t.Errorf("%q is a name", name)
		}
	}
}

func TestShowDHCPClientLeases(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["dhcp client leases"] = `Interface    eth1.7
IP address   198.51.100.20                 [Active]
Subnet Mask  255.255.255.0
Domain Name
Router       198.51.100.1
Name Server  198.51.100.53 198.51.100.54
DHCP Server  198.51.100.2
Lease Time   86400
VRF          default
Last Update  Sun Dec 27 23:29:00 CET 2026
Expiry       Tue Dec 29 00:29:00 CET 2026

Interface    eth0
IP address   192.0.2.15                     [Inactive]
Name Server

`
	got, err := c.ShowDHCPClientLeases(context.Background())
	want := []vyos.DHCPClientLease{
		{
			Interface: "eth1.7", Address: "198.51.100.20", Active: true, Routers: []string{"198.51.100.1"},
			NameServers: []string{"198.51.100.53", "198.51.100.54"}, Server: "198.51.100.2",
			Expiry: "Tue Dec 29 00:29:00 CET 2026",
		},
		{Interface: "eth0", Address: "192.0.2.15", Routers: []string{}, NameServers: []string{}},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}

	fake.ShowOutputs["dhcp client leases"] = "\n"
	if got, err := c.ShowDHCPClientLeases(context.Background()); err != nil || got == nil || len(got) != 0 {
		t.Errorf("no leases = %+v, %v, want an empty list", got, err)
	}
	fake.ShowOutputs["dhcp client leases"] = "Traceback (most recent call last):\n"
	if got, err := c.ShowDHCPClientLeases(context.Background()); err == nil {
		t.Errorf("unknown text = %+v, want an error", got)
	}
}

func TestShowBridgeMACs(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["bridge br1 fdb"] = `Interface    Mac address        State      Flags
-----------  -----------------  ---------  -------
eth1         52:54:00:00:02:01
eth1         52:54:00:00:02:01
eth1         52:54:00:00:07:01  permanent
eth1         33:33:00:00:00:01  permanent  self
eth2         52:54:00:00:02:02  stale
br1          52:54:00:00:02:03
br1          52:54:00:00:07:01  permanent
`
	got, err := c.ShowBridgeMACs(context.Background(), "br1")
	want := []vyos.BridgeMAC{
		{MACAddress: "52:54:00:00:02:01", Port: "eth1", Bridge: "br1"},
		{MACAddress: "52:54:00:00:02:02", Port: "eth2", Bridge: "br1"},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}
	for _, text := range []string{"", "bridge br1 does not exist in the system"} {
		fake.ShowOutputs["bridge br1 fdb"] = text
		if got, err := c.ShowBridgeMACs(context.Background(), "br1"); err == nil {
			t.Errorf("%q = %+v, want an error", text, got)
		}
	}
}
