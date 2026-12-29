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
func TestVPNStatus(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}

	tunnels, err := c.ShowIPsecTunnels(context.Background())
	if err != nil {
		t.Fatalf("ShowIPsecTunnels: %v", err)
	}
	states := map[string]string{}
	for _, tunnel := range tunnels {
		states[tunnel.Name] = tunnel.State
	}
	for name, want := range map[string]string{
		"hamburg-tunnel-1": "up", "datacenter-vti": "down", "warehouse-tunnel-1": "up",
		"warehouse-tunnel-2": "down", "field-office-tunnel-1": "down",
	} {
		if states[name] != want {
			t.Errorf("%s = %q, want %q", name, states[name], want)
		}
	}
	if peers, err := c.ShowDMVPNPeers(context.Background()); err != nil || len(peers) != 3 {
		t.Errorf("ShowDMVPNPeers = %+v, %v, want 3 peers", peers, err)
	}
	for kind, want := range map[string]int{"ipsec": 1, "openconnect": 0, "l2tp": 2, "pptp": 0, "sstp": 1, "pppoe": 2, "ipoe": 2} {
		users, err := c.ShowVPNUsers(context.Background(), kind)
		if err != nil || len(users) != want {
			t.Errorf("%s = %+v, %v, want %d users", kind, users, err, want)
		}
	}
}
