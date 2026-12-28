package main

import (
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"strings"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// wireGuardKey returns text that looks like a key. Nobody has the private key
// for it.
func wireGuardKey(name string) string {
	sum := sha256.Sum256([]byte("mock " + name))
	return base64.StdEncoding.EncodeToString(sum[:])
}

// wireGuardConfig has a tunnel to a branch office and one for devices.
func wireGuardConfig() map[string]any {
	return map[string]any{
		"wg0": map[string]any{
			"address":     "10.30.255.1/30",
			"description": "Branch office Cologne",
			"port":        "51820",
			"private-key": "mock-private-key",
			"peer": map[string]any{
				"cologne": map[string]any{
					"allowed-ips": []any{"10.30.0.0/16"}, "public-key": wireGuardKey("cologne"),
					"host-name": "cologne.example.com", "port": "51820", "persistent-keepalive": "25",
				},
			},
		},
		"wg1": map[string]any{
			"address":     []any{"10.10.0.1/24", "fd00:1234:5678:10::1/64"},
			"description": "Phones and laptops",
			"port":        "51821",
			"private-key": "mock-private-key",
			"ip":          map[string]any{"adjust-mss": "clamp-mss-to-pmtu"},
			"peer": map[string]any{
				"phone": map[string]any{
					"allowed-ips": []any{"10.10.0.2/32", "fd00:1234:5678:10::2/128"}, "public-key": wireGuardKey("phone"),
					"preshared-key": "mock-preshared-key", "description": "Alice",
				},
				"laptop": map[string]any{
					"allowed-ips": []any{"10.10.0.3/32", "fd00:1234:5678:10::3/128"}, "public-key": wireGuardKey("laptop"),
				},
				"tablet": map[string]any{
					"allowed-ips": "10.10.0.4/32", "public-key": wireGuardKey("tablet"),
				},
				"old-phone": map[string]any{
					"allowed-ips": "10.10.0.5/32", "public-key": wireGuardKey("old-phone"), "disable": map[string]any{},
				},
			},
		},
	}
}

// seedWireGuard fits wireGuardConfig: cologne and phone are connected, laptop
// was yesterday, and tablet never.
func seedWireGuard(fake *testutil.FakeVyOS, elapsed func() time.Duration) {
	type peer struct {
		name, handshake, transfer string
	}
	summary := func(name, port string, peers ...peer) string {
		out := fmt.Sprintf("interface: %s\n  public key: %s\n  private key: (hidden)\n  listening port: %s\n\n",
			name, wireGuardKey(name), port)
		for _, p := range peers {
			lines := []string{"  peer: " + p.name, "    public key: " + wireGuardKey(p.name)}
			if p.handshake != "" {
				lines = append(lines, "    latest handshake: "+p.handshake, "    status: active", "    transfer: "+p.transfer)
			}
			out += strings.Join(lines, "\n") + "\n\n"
		}
		return out
	}
	// The keys are renewed every two minutes.
	ago := func(offset int) string {
		seconds := (int(elapsed().Seconds()) + offset) % 120
		return fmt.Sprintf("0:%02d:%02d", seconds/60, seconds%60)
	}
	fake.ShowFuncs["interfaces wireguard wg0 summary"] = func() string {
		return summary("wg0", "51820", peer{"cologne", ago(41), "18 GB received, 7 GB sent"})
	}
	fake.ShowFuncs["interfaces wireguard wg1 summary"] = func() string {
		return summary("wg1", "51821",
			peer{"laptop", "1 day, 3:12:09", "312 MB received, 4 GB sent"},
			peer{"phone", ago(97), "80 MB received, 1 GB sent"},
			peer{name: "tablet"})
	}
}
