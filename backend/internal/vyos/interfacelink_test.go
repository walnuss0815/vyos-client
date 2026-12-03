package vyos_test

import (
	"context"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// ethtoolUp1000Full is trimmed `show interfaces ethernet eth0 physical`
// output (`ethtool; ethtool --show-ring; ethtool --driver`).
const ethtoolUp1000Full = `Settings for eth0:
	Supported ports: [ TP ]
	Supports auto-negotiation: Yes
	Advertised auto-negotiation: Yes
	Speed: 1000Mb/s
	Duplex: Full
	Auto-negotiation: on
	Link detected: yes
Ring parameters for eth0:
Pre-set maximums:
RX:		4096
driver: igb
`

func TestParseEthtoolLink(t *testing.T) {
	tests := []struct {
		name string
		text string
		want vyos.InterfaceLink
	}{
		{"up 1000 full", ethtoolUp1000Full, vyos.InterfaceLink{SpeedMbps: 1000, Duplex: "full"}},
		{
			"10000 half",
			strings.NewReplacer("Speed: 1000Mb/s", "Speed: 10000Mb/s", "Duplex: Full", "Duplex: Half").Replace(ethtoolUp1000Full),
			vyos.InterfaceLink{SpeedMbps: 10000, Duplex: "half"},
		},
		{
			"link down reports unknown",
			strings.NewReplacer("Speed: 1000Mb/s", "Speed: Unknown!", "Duplex: Full", "Duplex: Unknown! (255)").Replace(ethtoolUp1000Full),
			vyos.InterfaceLink{},
		},
		{"empty output", "", vyos.InterfaceLink{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := vyos.ParseEthtoolLink(tt.text); got != tt.want {
				t.Errorf("ParseEthtoolLink() = %+v, want %+v", got, tt.want)
			}
		})
	}
}

func TestIsEthernetInterfaceName(t *testing.T) {
	for _, name := range []string{"eth0", "enp0s3", "lan0", "ens192f0"} {
		if !vyos.IsEthernetInterfaceName(name) {
			t.Errorf("IsEthernetInterfaceName(%q) = false, want true", name)
		}
	}
	for _, name := range []string{"eth0.10", "pppoe0", "br0", "lo", "wg0", "wlan0", "eth0 foo"} {
		if vyos.IsEthernetInterfaceName(name) {
			t.Errorf("IsEthernetInterfaceName(%q) = true, want false", name)
		}
	}
}

func TestShowEthernetLink(t *testing.T) {
	fake := testutil.New("test-key")
	defer fake.Close()
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	fake.ShowOutputs["interfaces ethernet eth0 physical"] = ethtoolUp1000Full

	got, err := c.ShowEthernetLink(context.Background(), "eth0")
	if err != nil {
		t.Fatalf("ShowEthernetLink: %v", err)
	}
	if want := (vyos.InterfaceLink{SpeedMbps: 1000, Duplex: "full"}); got != want {
		t.Errorf("ShowEthernetLink() = %+v, want %+v", got, want)
	}
}
