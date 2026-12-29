package main

import (
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

func TestTunnelsHaveAState(t *testing.T) {
	fake, _ := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	live := map[string]bool{}
	for _, iface := range append(virtualInterfacesOutput(time.Minute), rareInterfacesOutput()...) {
		live[iface["ifname"].(string)] = true
	}
	interfaces := fake.Config["interfaces"].(map[string]any)
	for _, kind := range []string{"tunnel", "dummy", "vti", "openvpn", "vxlan", "geneve", "l2tpv3", "macsec", "pseudo-ethernet", "virtual-ethernet", "input"} {
		for name := range interfaces[kind].(map[string]any) {
			if !live[name] {
				t.Errorf("%s has no live state", name)
			}
		}
	}
}
