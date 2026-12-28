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
func TestWireGuard(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	for name, peers := range map[string]int{"wg0": 1, "wg1": 3} {
		state, err := c.ShowWireGuard(context.Background(), name)
		if err != nil || state == nil || len(state.Peers) != peers {
			t.Errorf("%s = %+v, %v, want %d peers", name, state, err, peers)
		}
	}
}
