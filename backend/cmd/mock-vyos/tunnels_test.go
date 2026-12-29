package main

import (
	"slices"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

func TestTunnelsHaveAState(t *testing.T) {
	fake, _ := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	live := map[string]bool{}
	for _, iface := range slices.Concat(virtualInterfacesOutput(time.Minute), rareInterfacesOutput(), wirelessOutput(time.Minute)) {
		live[iface["ifname"].(string)] = true
	}
	interfaces := fake.Config["interfaces"].(map[string]any)
	for _, kind := range []string{"tunnel", "dummy", "vti", "openvpn", "vxlan", "geneve", "l2tpv3", "macsec", "pseudo-ethernet", "virtual-ethernet", "input", "wireless", "wwan"} {
		for name := range interfaces[kind].(map[string]any) {
			if !live[name] {
				t.Errorf("%s has no live state", name)
			}
		}
	}
}
