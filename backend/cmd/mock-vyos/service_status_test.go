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
func TestServiceStatus(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	ctx := context.Background()

	if ntp, err := c.ShowNTPStatus(ctx); err != nil || ntp.State != "synced" || len(ntp.Sources) != 5 || ntp.Sources[0].Name != ntp.Source {
		t.Errorf("NTP = %+v, %v", ntp, err)
	}
	if results, err := c.ShowDynamicDNSStatus(ctx); err != nil || len(results) != 3 {
		t.Errorf("dynamic DNS = %+v, %v", results, err)
	}
	if dns, err := c.ShowDNSForwardingStatus(ctx); err != nil || dns.Entries != 4183 {
		t.Errorf("DNS forwarding = %+v, %v", dns, err)
	}
	if neighbors, err := c.ShowLLDPNeighbors(ctx); err != nil || len(neighbors) != 3 {
		t.Errorf("LLDP = %+v, %v", neighbors, err)
	}
	if update, err := c.CheckSystemUpdate(ctx); err != nil || update.URL == "" {
		t.Errorf("update = %+v, %v", update, err)
	}
}
