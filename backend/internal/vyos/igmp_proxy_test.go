package vyos_test

import (
	"context"
	"errors"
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
	} {
		fake.ShowOutputs["ip route 0.0.0.0/0"] = answer
		if got, err := c.ShowDefaultGateways(context.Background()); err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%q: got %v, %v, want %v", answer, got, err, want)
		}
	}
}
