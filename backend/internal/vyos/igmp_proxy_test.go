package vyos_test

import (
	"context"
	"errors"
	"net/netip"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowIGMPProxy(t *testing.T) {
	fake, c := newNeighborClient(t)
	show := func(answer string) (*vyos.IGMPProxyStatus, error) {
		fake.ShowOutputs["ip multicast interface"] = answer
		return c.ShowIGMPProxy(context.Background())
	}

	if _, err := show("IGMP proxy is not configured.\n"); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("not configured: %v", err)
	}
	if got, err := show("IGMP proxy is not running.\n"); err != nil || got.Running {
		t.Errorf("not running: %+v, %v", got, err)
	}
	if got, err := show("something else\n"); err == nil {
		t.Errorf("unknown answer: %+v", got)
	}

	fake.ShowOutputs["ip multicast group"] = `Interface    Family    Address
-----------  --------  ----------
eth0         inet      239.1.1.1
eth0         inet      224.0.0.1
eth1         inet      224.0.0.22
`
	got, err := show(`Interface      PktsIn    PktsOut  BytesIn    BytesOut    Local
-----------  --------  ---------  ---------  ----------  -----------
eth0                7          0  998.00 B   0 B         192.0.2.2
eth1                0          7  0 B        998.00 B    198.51.100.1
`)
	want := &vyos.IGMPProxyStatus{
		Running: true,
		Interfaces: []vyos.IGMPProxyInterface{
			{Name: "eth0", PacketsIn: 7, BytesIn: "998.00 B", BytesOut: "0 B"},
			{Name: "eth1", PacketsOut: 7, BytesIn: "0 B", BytesOut: "998.00 B"},
		},
		Groups: []vyos.MulticastGroup{{Interface: "eth0", Address: "239.1.1.1"}},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}
}

func TestShowDefaultGateways(t *testing.T) {
	fake, c := newNeighborClient(t)
	for answer, want := range map[string][]string{
		"% Network not in table\n": {},
		`Routing entry for 0.0.0.0/0
  Known via "static", distance 210, metric 0, tag 210, best
  Last update 00:05:40 ago
  * 192.0.2.1, via eth0, weight 1

Routing entry for 0.0.0.0/0
  Known via "ospf", distance 220, metric 0
  Last update 00:05:40 ago
    198.51.100.1, via eth1, weight 1
    192.0.2.1, via eth0, weight 1
`: {"192.0.2.1", "198.51.100.1"},
		"Routing entry for 0.0.0.0/0\n  * directly connected, pppoe0, weight 1\n": {},
		// A recursive route: only the resolved gateway is a neighbor.
		"Routing entry for 0.0.0.0/0\n    203.0.113.9 (recursive), weight 1\n  *   192.0.2.1, via eth0, weight 1\n": {"192.0.2.1"},
	} {
		fake.ShowOutputs["ip route 0.0.0.0/0"] = answer
		if got, err := c.ShowDefaultGateways(context.Background()); err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%q: got %v, %v, want %v", answer, got, err, want)
		}
	}
}

func TestShowRouteTo(t *testing.T) {
	fake, c := newNeighborClient(t)
	fake.ShowOutputs["ip route 10.20.0.7"] = "Routing entry for 10.20.0.0/16\n  Known via \"static\", distance 1, metric 0, best\n  * 192.0.2.9, via eth1, weight 1\n"
	fake.ShowOutputs["ip route 10.30.0.7"] = "% Network not in table\n"
	fake.ShowOutputs["ipv6 route 2001:db8::7"] = "Routing entry for 2001:db8::/32\n  * fe80::1, via eth1, weight 1\n"
	for address, want := range map[string]vyos.RouteTo{
		"10.20.0.7":       {Network: "10.20.0.0/16", Gateways: []string{"192.0.2.9"}, Interface: "eth1"},
		"10.30.0.7":       {Gateways: []string{}},
		"2001:db8::7%eth": {Network: "2001:db8::/32", Gateways: []string{}, Interface: "eth1"},
	} {
		got, err := c.ShowRouteTo(context.Background(), netip.MustParseAddr(address))
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%s: got %+v, %v, want %+v", address, got, err, want)
		}
	}
}

// The forms of FRR 10.2 to the current version (zebra_vty.c,
// show_nexthop_detail_helper), and what the interface of the route is then.
func TestShowRouteToInterface(t *testing.T) {
	const head = "Routing entry for 192.0.2.0/24\n  Known via \"connected\", distance 0, metric 0, best\n  Last update 00:05:40 ago\n"
	fake, c := newNeighborClient(t)
	for name, tc := range map[string]struct{ text, want string }{
		"connected":                {head + "  * directly connected, eth1, weight 1\n", "eth1"},
		"a gateway":                {head + "  * 192.0.2.9, via eth1, weight 1\n", "eth1"},
		"a VLAN":                   {head + "  * directly connected, eth1.20, weight 1\n", "eth1.20"},
		"a tunnel":                 {head + "  * 192.0.2.9, via wg0 onlink, src 10.0.0.1, weight 1\n", "wg0"},
		"labels and a mtu":         {head + "  * 192.0.2.9, via eth1, mtu 1400, label 16, weight 1\n", "eth1"},
		"two paths, one way":       {head + "  * 192.0.2.9, via eth1, weight 1\n  * 192.0.2.10, via eth1, weight 1\n", "eth1"},
		"two ways":                 {head + "  * 192.0.2.9, via eth1, weight 1\n  * 192.0.2.10, via eth2, weight 1\n", ""},
		"recursive":                {head + "    203.0.113.9 (recursive), weight 1\n  *   192.0.2.1, via eth0, weight 1\n", "eth0"},
		"not in use":               {head + "    192.0.2.9, via eth1 inactive, weight 1\n", ""},
		"another VRF":              {head + "  * 192.0.2.9, via eth1(vrf red), weight 1\n", ""},
		"a blackhole":              {head + "  * unreachable (blackhole)\n", ""},
		"a name FRR lacks":         {head + "  * directly connected, unknown, weight 1\n", ""},
		"a form not known":         {head + "  * via eth1, weight 1\n", ""},
		"an address of the router": {"Routing entry for 192.0.2.7/32\n  Known via \"local\", distance 0, metric 0, best\n  * directly connected, eth1, weight 1\n", ""},
		"none":                     {"% Network not in table\n", ""},
	} {
		fake.ShowOutputs["ip route 192.0.2.7"] = tc.text
		got, err := c.ShowRouteTo(context.Background(), netip.MustParseAddr("192.0.2.7"))
		if err != nil || got.Interface != tc.want {
			t.Errorf("%s: interface %q, %v, want %q", name, got.Interface, err, tc.want)
		}
	}

	const head6 = "Routing entry for 2001:db8::/64\n  Known via \"connected\", distance 0, metric 0, best\n"
	for name, tc := range map[string]struct{ text, want string }{
		"connected":   {head6 + "  * directly connected, eth1, weight 1\n", "eth1"},
		"a gateway":   {head6 + "  * fe80::1, via eth1, weight 1\n", "eth1"},
		"two ways":    {head6 + "  * fe80::1, via eth1, weight 1\n  * fe80::2, via eth2, weight 1\n", ""},
		"another VRF": {head6 + "  * fe80::1, via eth1(vrf red), weight 1\n", ""},
	} {
		fake.ShowOutputs["ipv6 route 2001:db8::7"] = tc.text
		got, err := c.ShowRouteTo(context.Background(), netip.MustParseAddr("2001:db8::7"))
		if err != nil || got.Interface != tc.want {
			t.Errorf("IPv6 %s: interface %q, %v, want %q", name, got.Interface, err, tc.want)
		}
	}
}
