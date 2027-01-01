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
func TestOpenVPN(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	servers, err := c.ShowOpenVPNServers(context.Background())
	if err != nil || len(servers) != 1 || len(servers[0].Clients) != 3 {
		t.Errorf("servers = %+v, %v, want one with 3 clients", servers, err)
	}
	if can, err := c.ShowGenerateCommands(context.Background()); err != nil || !can.OpenVPNClientTLSKey || !can.IPsecProfileIOS {
		t.Errorf("generate commands = %+v, %v", can, err)
	}
}
