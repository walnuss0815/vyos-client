package main

import (
	"context"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// The examples have to be readable by the real client.
func TestInterfaceDetails(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	ctx := context.Background()

	interfaces, err := c.ShowInterfaces(ctx)
	if err != nil {
		t.Fatalf("ShowInterfaces: %v", err)
	}
	bondPorts, bridgePorts := 0, 0
	for _, iface := range interfaces {
		if iface.BondPort != nil {
			bondPorts++
		}
		if iface.BridgePort != nil {
			bridgePorts++
		}
		if iface.Name == "lo" {
			continue
		}
		if _, err := c.ShowLinkChanges(ctx, iface.Name); err != nil {
			t.Errorf("link changes of %s: %v", iface.Name, err)
		}
	}
	if bondPorts != 3 || bridgePorts != 4 {
		t.Errorf("%d members of a bond and %d of a bridge, want 3 and 4", bondPorts, bridgePorts)
	}
	if leases, err := c.ShowDHCPClientLeases(ctx); err != nil || len(leases) != 1 || !leases[0].Active || leases[0].Expiry == "" {
		t.Errorf("leases = %+v, %v, want one", leases, err)
	}
	if macs, err := c.ShowBridgeMACs(ctx, "br0"); err != nil || len(macs) != 3 {
		t.Errorf("devices = %+v, %v, want 3", macs, err)
	}
}
