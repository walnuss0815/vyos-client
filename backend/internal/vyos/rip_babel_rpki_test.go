package vyos_test

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowRIPNeighbors(t *testing.T) {
	fake, c := newNeighborClient(t)
	ctx := context.Background()
	const before = `Routing Protocol is "rip"
  Sending updates every 30 seconds with +/-50%, next due in 13 seconds
  Default version control: send version 2, receive any version 
    Interface        Send  Recv   Key-chain
    veth81           2     1 2    veth81-rip
  Routing for Networks:
    198.18.81.0/24
  Routing Information Sources:
    Gateway          BadPackets BadRoutes  Distance Last Update
`
	const after = `  Distance: (default is 120)
    Address           Distance  List
    198.18.81.0/24         140  
`
	fake.ShowOutputs["ip rip status"] = before + after
	if got, err := c.ShowRIPNeighbors(ctx); err != nil || len(got) != 0 {
		t.Errorf("without neighbors: got %+v, %v", got, err)
	}
	fake.ShowOutputs["ip rip status"] = before +
		"    198.18.81.2              11         3       120    00:00:04\n    198.18.81.3   0         0       120    1d02h33m\n" + after
	want := []vyos.RIPNeighbor{
		{Address: "198.18.81.2", BadPackets: 11, BadRoutes: 3, LastHeard: "00:00:04"},
		{Address: "198.18.81.3", LastHeard: "1d02h33m"},
	}
	if got, err := c.ShowRIPNeighbors(ctx); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}

	fake.ShowOutputs["ipv6 ripng status"] = `Routing Protocol is "RIPng"
  Routing Information Sources:
    Gateway          BadPackets BadRoutes  Distance Last Update
    fe80::1cfd:48ff:fe8b:cd62 
                        0          2        120      00:00:06
    fe80::2 
                        1          0        120      00:00:07
`
	want = []vyos.RIPNeighbor{
		{Address: "fe80::1cfd:48ff:fe8b:cd62", BadRoutes: 2, LastHeard: "00:00:06"},
		{Address: "fe80::2", BadPackets: 1, LastHeard: "00:00:07"},
	}
	if got, err := c.ShowRIPngNeighbors(ctx); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("RIPng: got %+v, %v, want %+v", got, err, want)
	}

	fake.ShowOutputs["ipv6 ripng status"] = "% RIPng instance not found\n"
	if _, err := c.ShowRIPngNeighbors(ctx); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("not running: got %v", err)
	}
	fake.ShowOutputs["ipv6 ripng status"] = "ripngd is not running\n"
	if got, err := c.ShowRIPngNeighbors(ctx); err == nil || errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("unknown answer: got %+v, %v", got, err)
	}
}

func TestShowBabelNeighbors(t *testing.T) {
	fake, c := newNeighborClient(t)
	fake.ShowOutputs["babel neighbor"] = `Neighbour fe80::1 dev eth1 reach ff80 rxcost 256 txcost 264 rtt 12.345 rttcost 3.
Neighbour fe80::2 dev eth1 reach 8000 rxcost 256 txcost 65535 rtt 0.000 rttcost 0.
Neighbour fe80::3 dev eth2 reach 0000 rxcost 65535 txcost 96 rtt 0.000 rttcost 0.
Neighbour fe80::4 dev eth3 reach ffff rxcost 256 txcost 555 rtt 0.000 rttcost 0 (down).
`
	want := []vyos.BabelNeighbor{
		{Address: "fe80::1", Interface: "eth1", State: "connected", Cost: 264, RTT: 12.345},
		{Address: "fe80::2", Interface: "eth1", State: "oneWay", Cost: 65535},
		{Address: "fe80::3", Interface: "eth2", State: "lost", Cost: 96},
		{Address: "fe80::4", Interface: "eth3", State: "lost", Cost: 555},
	}
	if got, err := c.ShowBabelNeighbors(context.Background()); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}
	fake.ShowOutputs["babel neighbor"] = "\n"
	if got, err := c.ShowBabelNeighbors(context.Background()); err != nil || got == nil || len(got) != 0 {
		t.Errorf("without neighbors: got %+v, %v", got, err)
	}
	fake.ShowOutputs["babel neighbor"] = "babeld is not running\n"
	if got, err := c.ShowBabelNeighbors(context.Background()); err == nil {
		t.Errorf("unknown answer: got %+v, want an error", got)
	}
}

func TestShowRPKIConnections(t *testing.T) {
	fake, c := newNeighborClient(t)
	for answer, want := range map[string][]vyos.RPKIConnection{
		"\n":                                    {},
		"No connection to RPKI cache server.\n": {},
		"Connected to group 3\nrpki tcp cache rtr.example.net 324 pref 3\nrpki ssh cache 192.0.2.5 22 pref 5\n": {},
		"Connected to group 1\nrpki tcp cache 192.0.2.4 323 pref 5 (connected)\nrpki ssh cache 192.0.2.5 22 pref 7\n": {
			{Host: "192.0.2.4", Port: "323"},
		},
	} {
		fake.ShowOutputs["rpki cache-connection vrf red"] = answer
		if got, err := c.ShowRPKIConnections(context.Background(), "red"); err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%q: got %+v, %v, want %+v", answer, got, err, want)
		}
	}
	fake.ShowOutputs["rpki cache-connection"] = "bgpd is not running\n"
	if got, err := c.ShowRPKIConnections(context.Background(), ""); err == nil {
		t.Errorf("unknown answer: got %+v, want an error", got)
	}
}
