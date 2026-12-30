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
func TestNeighborsAndDHCPv6Leases(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}

	for family, want := range map[string]int{"ipv4": 8, "ipv6": 4} {
		if got, err := c.ShowNeighbors(context.Background(), family); err != nil || len(got) != want {
			t.Errorf("%s = %+v, %v, want %d neighbors", family, got, err, want)
		}
	}
	leases, err := c.ShowDHCPv6Leases(context.Background(), "")
	if err != nil || len(leases) != 7 {
		t.Fatalf("leases = %+v, %v, want 7", leases, err)
	}
	if vrf, err := c.ShowDHCPv6Leases(context.Background(), "cameras"); err != nil || len(vrf) != 2 {
		t.Errorf("leases of the VRF = %+v, %v, want 2", vrf, err)
	}
	if last := leases[6]; !last.Delegated || last.Device != "00:03:00:01:52:54:00:30:01:02" {
		t.Errorf("last lease = %+v, want a prefix with a DUID", last)
	}
}
