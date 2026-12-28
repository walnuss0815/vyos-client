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
func TestHardware(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	ctx := context.Background()

	if hardware, err := c.ShowHardware(ctx); err != nil || hardware.SystemType != "bare metal" || hardware.Serial == "" {
		t.Errorf("hardware = %+v, %v", hardware, err)
	}
	if sensors, err := c.ShowSensors(ctx); err != nil || len(sensors) != 5 || !sensors[4].TooHot {
		t.Errorf("sensors = %+v, %v", sensors, err)
	}
	disks, err := c.ListDisks(ctx)
	if err != nil || len(disks) != 3 {
		t.Fatalf("disks = %v, %v", disks, err)
	}
	for i, want := range []string{"failed", "", "passed"} {
		if disk, err := c.ShowDiskHealth(ctx, disks[i]); err != nil || disk.Health != want {
			t.Errorf("%s = %+v, %v, want %q", disks[i], disk, err, want)
		}
	}
	if count, err := c.CountConnections(ctx); err != nil || count != 1843 {
		t.Errorf("connections = %d, %v", count, err)
	}
	if members, err := c.ShowDynamicGroupMembers(ctx); err != nil || len(members) != 2 {
		t.Errorf("members = %+v, %v", members, err)
	}
	if keys, err := c.ShowSSHHostKeys(ctx); err != nil || len(keys) != 3 {
		t.Errorf("host keys = %+v, %v", keys, err)
	}
	if blocked, err := c.ShowSSHBlocked(ctx); err != nil || len(blocked) != 2 {
		t.Errorf("blocked = %v, %v", blocked, err)
	}
	for family, want := range map[vyos.RouteFamily]int{vyos.RouteFamilyIPv4: 2, vyos.RouteFamilyIPv6: 0} {
		if routes, err := c.ShowRoutes(ctx, family, "cameras"); err != nil || len(routes) != want {
			t.Errorf("routes %s = %+v, %v", family, routes, err)
		}
	}
}
