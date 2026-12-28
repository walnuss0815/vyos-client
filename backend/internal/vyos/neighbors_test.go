package vyos_test

import (
	"context"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowNeighbors(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["arp"] = `Address     Interface    Link layer address    State
----------  -----------  --------------------  ----------------
192.0.2.99  eth1                               FAILED
192.0.2.77  eth1                               INCOMPLETE
192.0.2.2   pod-web      52:54:00:00:02:01     STALE, PERMANENT

`
	fake.ShowOutputs["ipv6 neighbors"] = `Address                 Interface    Link layer address    State
----------------------  -----------  --------------------  ---------
2001:db8::150           eth1                               FAILED
fe80::5054:ff:fe00:201  eth1         52:54:00:00:02:01     REACHABLE
`
	for family, want := range map[string][]vyos.Neighbor{
		"ipv4": {
			{Address: "192.0.2.99", Interface: "eth1", State: "FAILED"},
			{Address: "192.0.2.77", Interface: "eth1", State: "INCOMPLETE"},
			{Address: "192.0.2.2", Interface: "pod-web", MACAddress: "52:54:00:00:02:01", State: "STALE, PERMANENT"},
		},
		"ipv6": {
			{Address: "2001:db8::150", Interface: "eth1", State: "FAILED"},
			{Address: "fe80::5054:ff:fe00:201", Interface: "eth1", MACAddress: "52:54:00:00:02:01", State: "REACHABLE"},
		},
	} {
		got, err := c.ShowNeighbors(context.Background(), family)
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%s = %+v, %v, want %+v", family, got, err, want)
		}
	}
}

func TestShowNeighbors_NoneOrUnknown(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["arp"] = `Address    Interface    Link layer address    State
---------  -----------  --------------------  -------
`
	got, err := c.ShowNeighbors(context.Background(), "ipv4")
	if err != nil || got == nil || len(got) != 0 {
		t.Errorf("an empty table = %+v, %v, want an empty list", got, err)
	}
	for _, text := range []string{"", "something new", "Neighbor    Port\n----------  ----\n192.0.2.2   eth1\n"} {
		fake.ShowOutputs["arp"] = text
		if got, err := c.ShowNeighbors(context.Background(), "ipv4"); err == nil {
			t.Errorf("%q = %+v, want an error", text, got)
		}
	}
}
