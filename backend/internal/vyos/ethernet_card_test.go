package vyos_test

import (
	"context"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const igbCard = `Settings for eth0:
	Supported ports: [ TP ]
	Supported link modes:   10baseT/Half 10baseT/Full
	                        100baseT/Half 100baseT/Full
	                        1000baseT/Full
	                        1000baseKX/Full
	Supported pause frame use: Symmetric
	Supports auto-negotiation: Yes
	Advertised link modes:  2500baseT/Full
	Advertised pause frame use: Symmetric
	Speed: 1000Mb/s
	Duplex: Full
	Auto-negotiation: on
	Link detected: yes
Ring parameters for eth0:
Pre-set maximums:
RX:			4096
RX Mini:		n/a
TX:			2048
TX push buff len:	n/a
Current hardware settings:
RX:			256
TX:			256
driver: igb
version: 6.18.40
`

// What a virtual card in QEMU answers.
const virtioCard = `Settings for eth1:
	Supported ports: [  ]
	Supported link modes:   Not reported
	Supported pause frame use: No
	Supports auto-negotiation: No
	Speed: Unknown!
	Duplex: Unknown! (255)
	Auto-negotiation: off
	Link detected: no
Ring parameters for eth1:
Pre-set maximums:
RX:			256
TX:			256
Current hardware settings:
RX:			128
TX:			128
driver: virtio_net
`

const virtioOffloads = `tx-checksumming               off
scatter-gather                off
tcp-segmentation-offload      off
generic-segmentation-offload  off  [requested  on]
generic-receive-offload       on
rx-gro-hw                     off
`

func TestShowEthernetCard(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	fake.ShowOutputs["interfaces ethernet eth0 physical"] = igbCard
	fake.ShowErrors["interfaces ethernet eth0 physical offload"] = "unknown command"
	fake.ShowOutputs["interfaces ethernet eth1 physical"] = virtioCard
	fake.ShowOutputs["interfaces ethernet eth1 physical offload"] = virtioOffloads
	// The driver knows its speeds, but VyOS doesn't let them be fixed.
	fake.ShowOutputs["interfaces ethernet eth2 physical"] = "\tSupported link modes:   10000baseT/Full\n\tSupported pause frame use: No\ndriver: ice\n"
	fake.ShowOutputs["interfaces ethernet eth2 physical offload"] = ""

	want := map[string]vyos.EthernetCard{
		"eth0": {
			InterfaceLink: vyos.InterfaceLink{SpeedMbps: 1000, Duplex: "full"}, Driver: "igb", AutoNegotiation: true,
			Modes:     []string{"10/half", "10/full", "100/half", "100/full", "1000/full"},
			RingRxMax: 4096, RingTxMax: 2048,
		},
		"eth1": {
			Driver: "virtio_net", Modes: []string{}, RingRxMax: 256, RingTxMax: 256,
			Offloads: []string{"sg", "tso", "gso", "gro"},
		},
		"eth2": {Driver: "ice", Modes: []string{}, Offloads: []string{}},
	}
	client := newTestClient(t, fake)
	for name, card := range want {
		got, err := client.ShowEthernetCard(context.Background(), name)
		if err != nil || !reflect.DeepEqual(got, card) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, card)
		}
	}
	fake.ShowErrors["interfaces ethernet eth9 physical"] = "failed"
	if _, err := client.ShowEthernetCard(context.Background(), "eth9"); err == nil {
		t.Error("no error for a port that VyOS can't show")
	}
}
