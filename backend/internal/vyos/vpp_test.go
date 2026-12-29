package vyos_test

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const vppTable = `Codes: S - State, L - Link, u - Up, D - Down, A - Admin Down
Kernel      Dataplane        Type      IP Address       MAC                  MTU  S/L
----------  ---------------  --------  ---------------  -----------------  -----  -----
            BondEthernet0    bond                       02:fe:7e:11:96:73   1500  u/D
            BondEthernet0.5  bond      192.0.7.1/24     00:00:00:00:00:00   1500  A/D
            eth1             dpdk      192.0.2.1/24     52:54:00:12:34:57   1500  u/u
                                       192.0.2.2/24
            gre1             GRE                        d0:0b:ee:d0:00:00   1476  u/u
            ipip1            IPIP                       00:00:00:00:00:00   1476  u/u
            local0           local                      00:00:00:00:00:00      0  A/D
            loop1            Loopback  192.0.4.1/24     02:ab:c2:23:27:c0   9000  u/u
            vxlan_tunnel1    VXLAN                      02:fe:3d:32:63:bf   1450  u/u
eth1        tap4096          virtio                     02:fe:a1:f6:17:7d   1500  u/u
vppbond0    tap4098          virtio                     02:fe:7d:2c:7f:79   1500  u/u
`

const vppOldTable = `Kernel    Dataplane    Type    IP Address    MAC                  MTU  State
--------  -----------  ------  ------------  -----------------  -----  -------
          eth1         dpdk    192.0.2.1/24  52:54:00:12:34:57   1500  up
          eth2         dpdk                  52:54:00:12:34:58   1500  down
eth1      tap4096      virtio                02:fe:5a:1e:d7:5d   1500  up
`

func TestShowVPPStatus(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)

	all := []vyos.VPPInterface{
		{Name: "vppbond0"}, {Name: "vppbond0.5"}, {Name: "eth1", Up: true}, {Name: "vppgre1", Up: true},
		{Name: "vppipip1", Up: true}, {Name: "vpplo1", Up: true}, {Name: "vppvxlan1", Up: true},
	}
	for name, test := range map[string]struct {
		output string
		want   vyos.VPPStatus
	}{
		"interfaces":    {vppTable, vyos.VPPStatus{Interfaces: all}},
		"until 2026.11": {vppOldTable, vyos.VPPStatus{Interfaces: []vyos.VPPInterface{{Name: "eth1", Up: true}, {Name: "eth2"}}}},
		"partly loaded": {
			"Failed to load at boot:\n  eth2: failed to create LCP pair\n\n" + vppOldTable,
			vyos.VPPStatus{
				Problem:    "Failed to load at boot:\n  eth2: failed to create LCP pair",
				Interfaces: []vyos.VPPInterface{{Name: "eth1", Up: true}, {Name: "eth2"}},
			},
		},
		"failed at boot": {
			"VPP configuration failed to load at boot: Not enough free memory to start VPP!\n",
			vyos.VPPStatus{Problem: "VPP configuration failed to load at boot: Not enough free memory to start VPP!", Interfaces: []vyos.VPPInterface{}},
		},
	} {
		fake.ShowOutputs["interfaces vpp"] = test.output
		got, err := c.ShowVPPStatus(context.Background())
		if err != nil || !reflect.DeepEqual(*got, test.want) {
			t.Errorf("%s: got %+v, %v, want %+v", name, got, err, test.want)
		}
	}

	fake.ShowOutputs["interfaces vpp"] = "VPP interfaces not configured\n"
	if _, err := c.ShowVPPStatus(context.Background()); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("not configured: got %v", err)
	}
	fake.ShowOutputs["interfaces vpp"] = "something new\n"
	if got, err := c.ShowVPPStatus(context.Background()); err == nil {
		t.Errorf("unknown answer: got %+v, want an error", got)
	}

	// VyOS answers with an error while VPP is down.
	fake.ShowErrors["interfaces vpp"] = "VPP is not running: unknown reason\n"
	got, err := c.ShowVPPStatus(context.Background())
	if err != nil || got.Problem != "VPP is not running: unknown reason" {
		t.Errorf("not running: got %+v, %v", got, err)
	}
	fake.ShowErrors["interfaces vpp"] = "\n  Invalid command: show interfaces [vpp]\n"
	if got, err := c.ShowVPPStatus(context.Background()); err == nil {
		t.Errorf("a VyOS without the command: got %+v, want an error", got)
	}
}
