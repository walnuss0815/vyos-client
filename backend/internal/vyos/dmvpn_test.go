package vyos_test

import (
	"context"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// The same on 2025.11 and rolling.
const dmvpnCache = `Iface    Type     Protocol                 NBMA                     Claimed NBMA             Flags  Identity
tun90    local    10.99.0.1                192.0.2.1                192.0.2.1                       -
tun90    dynamic  10.99.0.2                192.0.2.2                192.0.2.2                 T     192.0.2.2
tun91    nhs      10.98.0.1                198.51.100.1             198.51.100.1              T
tun91    incomplete 10.98.0.7              -                        -

`

func TestShowDMVPNPeers(t *testing.T) {
	fake, c := newVPNTestClient(t)
	check := func(output string, want []vyos.DMVPNPeer) {
		t.Helper()
		fake.ShowOutputs["ip nhrp cache"] = output
		got, err := c.ShowDMVPNPeers(context.Background())
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%q = %+v, %v, want %+v", output, got, err, want)
		}
	}
	check(dmvpnCache, []vyos.DMVPNPeer{
		{Interface: "tun90", Kind: "dynamic", Address: "10.99.0.2", PublicAddress: "192.0.2.2"},
		{Interface: "tun91", Kind: "nhs", Address: "10.98.0.1", PublicAddress: "198.51.100.1"},
		{Interface: "tun91", Kind: "incomplete", Address: "10.98.0.7"},
	})
	check("% No entries\n\n", []vyos.DMVPNPeer{})

	for _, output := range []string{"", "nhrpd is not running\n", "Iface    Type     Protocol                 NBMA\ntun0\n"} {
		fake.ShowOutputs["ip nhrp cache"] = output
		if got, err := c.ShowDMVPNPeers(context.Background()); err == nil {
			t.Errorf("%q = %+v, want an error", output, got)
		}
	}
}
