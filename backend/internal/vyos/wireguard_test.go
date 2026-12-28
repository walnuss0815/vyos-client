package vyos_test

import (
	"context"
	"reflect"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const (
	wgRouterKey = "UbDPi8Rr6stJ1f0G8bjFOSgLtFAzhb2lSeCyoEp6bUc="
	wgPhoneKey  = "ZXRtv0/3V4E3puag8vQACa0AxgpnEvTasfTKTvolZQg="
	wgLaptopKey = "wqtntXThUJnC5+rFe2WGBpgY028JlIXi6f/OY7UET28="

	wireGuardOld = "interface: wg0\n  public key: " + wgRouterKey + "\n  private key: (hidden)\n  listening port: 51820\n" +
		"\npeer: " + wgPhoneKey + "\n  preshared key: (hidden)\n  endpoint: 192.0.2.7:51878\n  allowed ips: 10.77.0.2/32, fd77::2/128\n" +
		"  latest handshake: 1 day, 2 hours, 1 minute, 8 seconds ago\n  transfer: 1.21 MiB received, 92 B sent\n" +
		"\npeer: " + wgLaptopKey + "\n  allowed ips: (none)\n"
	wireGuardNew = "interface: wg0\n  description: Phones: all\n  address: 10.77.0.1/24\n  public key: " + wgRouterKey +
		"\n  private key: (hidden)\n  listening port: 51820\n\n" +
		"  peer: phone\n    public key: " + wgPhoneKey + "\n    latest handshake: 1 day, 2:01:08\n    status: inactive\n" +
		"    endpoint: 192.0.2.7:51878\n    allowed ips: 10.77.0.2/32, fd77::2/128\n    transfer: 1 MB received, 92 bytes sent\n\n" +
		// A disabled one.
		"\n" +
		"  peer: laptop\n    public key: " + wgLaptopKey + "\n    allowed ips: 10.77.0.3/32\n    persistent keepalive: every 25 seconds\n\n"
)

func TestShowWireGuard(t *testing.T) {
	fake, c := newVPNTestClient(t)
	age := func(seconds int64) *int64 { return &seconds }
	for name, tt := range map[string]struct {
		output, received, sent string
	}{
		"2025.11": {wireGuardOld, "1.21 MiB", "92 B"},
		"rolling": {wireGuardNew, "1 MB", "92 bytes"},
	} {
		fake.ShowOutputs["interfaces wireguard wg0 summary"] = tt.output
		got, err := c.ShowWireGuard(context.Background(), "wg0")
		want := &vyos.WireGuardStatus{Name: "wg0", PublicKey: wgRouterKey, Peers: []vyos.WireGuardPeer{
			{PublicKey: wgPhoneKey, LastHandshakeSeconds: age(93668), Received: tt.received, Sent: tt.sent},
			{PublicKey: wgLaptopKey},
		}}
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, want)
		}
	}
}

func TestShowWireGuard_HandshakeAges(t *testing.T) {
	fake, c := newVPNTestClient(t)
	for text, want := range map[string]int64{
		"Now":                     0,
		"1 second ago":            1,
		"2 minutes, 1 second ago": 121,
		"0:00:08":                 8,
		"2 days, 0:00:01":         172801,
		"-1 day, 23:59:58":        0,
		"(system clock wound backward; connection problems may ensue)": 0,
	} {
		fake.ShowOutputs["interfaces wireguard wg0 summary"] = strings.Replace(wireGuardOld, "1 day, 2 hours, 1 minute, 8 seconds ago", text, 1)
		got, err := c.ShowWireGuard(context.Background(), "wg0")
		if err != nil || *got.Peers[0].LastHandshakeSeconds != want {
			t.Errorf("%q = %+v, %v, want %d", text, got, err, want)
		}
	}
}

func TestShowWireGuard_Unknown(t *testing.T) {
	fake, c := newVPNTestClient(t)
	for _, output := range []string{"Unable to access interface: No such device\n", "WireGuard interface wg0 is not configured!\n"} {
		fake.ShowOutputs["interfaces wireguard wg0 summary"] = output
		if got, err := c.ShowWireGuard(context.Background(), "wg0"); got != nil || err != nil {
			t.Errorf("%q = %+v, %v, want nothing", output, got, err)
		}
	}
	for _, output := range []string{
		"", "Something new\n",
		strings.Replace(wireGuardOld, "1 minute, 8 seconds ago", "a while", 1),
		"interface: wg0\n  peer: phone\n",
	} {
		fake.ShowOutputs["interfaces wireguard wg0 summary"] = output
		if got, err := c.ShowWireGuard(context.Background(), "wg0"); err == nil {
			t.Errorf("%q = %+v, want an error", output, got)
		}
	}
}
