package main

import (
	"context"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// Each list has a device with a vendor, one that is unknown and one with a
// private address.
func TestVendorsOfTheExamples(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	ctx := context.Background()
	vendors, err := c.ShowVendors(ctx)
	if err != nil {
		t.Fatalf("ShowVendors: %v", err)
	}

	// Every list is checked, also one that came back without rows.
	lists := map[string][]string{"neighbors": nil, "leases": nil, "leases6": nil, "bridge": nil, "wifi": nil}
	neighbors, err := c.ShowNeighbors(ctx, "ipv4")
	if err != nil {
		t.Fatalf("ShowNeighbors: %v", err)
	}
	for _, n := range neighbors {
		lists["neighbors"] = append(lists["neighbors"], n.MACAddress)
	}
	leases, err := c.ShowDHCPLeases(ctx, "")
	if err != nil {
		t.Fatalf("ShowDHCPLeases: %v", err)
	}
	for _, l := range leases {
		lists["leases"] = append(lists["leases"], l.MACAddress)
	}
	leases6, err := c.ShowDHCPv6Leases(ctx, "")
	if err != nil {
		t.Fatalf("ShowDHCPv6Leases: %v", err)
	}
	for _, l := range leases6 {
		lists["leases6"] = append(lists["leases6"], l.Device)
	}
	bridge, err := c.ShowBridgeMACs(ctx, "br0")
	if err != nil {
		t.Fatalf("ShowBridgeMACs: %v", err)
	}
	for _, m := range bridge {
		lists["bridge"] = append(lists["bridge"], m.MACAddress)
	}
	for _, name := range []string{"wlan0", "wlan1"} {
		devices, err := c.ShowWirelessDevices(ctx, name)
		if err != nil {
			t.Fatalf("ShowWirelessDevices %s: %v", name, err)
		}
		for _, d := range devices {
			lists["wifi"] = append(lists["wifi"], d.MAC)
		}
	}
	for name, macs := range lists {
		var known, unknown, private int
		for _, mac := range macs {
			switch vendors.Lookup(mac) {
			case "":
				unknown++
			case vyos.PrivateAddress:
				private++
			default:
				known++
			}
		}
		if known == 0 || unknown == 0 || private == 0 {
			t.Errorf("%s: %d with a vendor, %d unknown, %d private, want some of each", name, known, unknown, private)
		}
	}
}
