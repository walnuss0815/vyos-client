package main

import (
	"context"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestInternetAccess(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	interfaces, err := c.ShowInterfaces(context.Background())
	if err != nil {
		t.Fatalf("ShowInterfaces: %v", err)
	}
	found := map[string][]vyos.InterfaceAddress{}
	for _, iface := range interfaces {
		found[iface.Name] = iface.Addresses
	}
	if addresses := found["pppoe0"]; len(addresses) != 1 || addresses[0].Address != "198.51.100.77" {
		t.Errorf("pppoe0 has %+v, want its own address", addresses)
	}
	if _, ok := found["pppoe1"]; ok {
		t.Error("pppoe1 exists, but isn't connected")
	}
	if addresses := found["bond0.30"]; len(addresses) != 2 || addresses[1].ValidSeconds != 0 {
		t.Errorf("bond0.30 has %+v, want one address from the prefix", addresses)
	}
}
