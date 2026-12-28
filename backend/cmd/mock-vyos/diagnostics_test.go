package main

import (
	"context"
	"net/http/httptest"
	"net/netip"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// The examples have to be readable by the real client.
func TestDiagnostics(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seedDiagnostics(fake)
	seedConnections(fake, func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	ctx := context.Background()

	if out, err := c.Ping(ctx, "example.com", 1); err != nil || out == "" {
		t.Errorf("ping = %q, %v", out, err)
	}
	if hops, err := c.Traceroute(ctx, "192.0.2.1"); err != nil || len(hops) != 4 || hops[3].Milliseconds != nil {
		t.Errorf("traceroute = %+v, %v", hops, err)
	}
	for address, want := range map[string]int{"192.168.1.50": 6, "192.168.1.10": 4, "192.168.20.10": 240, "fd00:1234:5678::50": 2} {
		if got, err := c.ShowConnectionsOf(ctx, netip.MustParseAddr(address), 200); err != nil || got.Total != want {
			t.Errorf("connections of %s = %+v, %v, want %d", address, got, err, want)
		}
	}
	if processes, err := c.ShowLargestProcesses(ctx, 20); err != nil || len(processes) != 9 || processes[0].Name != "suricata" {
		t.Errorf("processes = %+v, %v", processes, err)
	}
}
