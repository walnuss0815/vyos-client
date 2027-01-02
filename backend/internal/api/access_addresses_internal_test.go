package api

import (
	"net"
	"testing"
)

func TestReachOf(t *testing.T) {
	_, network, err := net.ParseCIDR("192.0.2.0/24")
	if err != nil {
		t.Fatal(err)
	}
	// As of a container: its own network, whose gateway is the router.
	own := []net.Addr{network}
	for host, want := range map[string]string{
		"127.0.0.1":    reachLocal,
		"127.9.9.9":    reachLocal,
		"::1":          reachLocal,
		"localhost":    reachLocal,
		"192.0.2.1":    reachLink,
		"198.51.100.1": reachRouted,
		"router":       reachRouted,
		"":             reachRouted,
	} {
		if got := reachOf(host, own); got != want {
			t.Errorf("%q: %s, want %s", host, got, want)
		}
	}
}
