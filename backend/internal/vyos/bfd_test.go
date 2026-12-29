package vyos_test

import (
	"context"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowBFDSessions(t *testing.T) {
	fake, c := newNeighborClient(t)
	tests := map[string]struct {
		answer string
		want   []vyos.BFDSession
	}{
		"nothing": {"BFD Peers:\n", []vyos.BFDSession{}},
		"all kinds": {`BFD Peers:
	peer 192.0.2.2 vrf default
		ID: 3922106349
		Remote ID: 4192714118
		Active mode
		Status: up
		Uptime: 1 day(s), 2 hour(s), 0 minute(s), 4 second(s)
		Diagnostics: ok
		Remote diagnostics: ok
		Peer Type: dynamic
		RTT min/avg/max: 0/0/0 usec
		Profile: fast
		Local timers:
			Detect-multiplier: 5
			Receive interval: 150ms
			Detection timeout: 750ms
			Echo transmission interval: disabled
		Remote timers:
			Detect-multiplier: 5

	peer 2001:db8::2 local-address 2001:db8::1 vrf red interface eth1
		Status: down
		Downtime: 5 second(s)
		Diagnostics: control detection time expired
		Remote diagnostics: ok
		Peer Type: configured
		Local timers:
			Detection timeout: 3000ms

	peer 198.51.100.7 multihop local-address 192.0.2.1 vrf default
		Passive mode
		Minimum TTL: 250
		Status: shutdown
		Diagnostics: administratively down
		Peer Type: configured

`, []vyos.BFDSession{
			{Peer: "192.0.2.2", State: "up", StateFor: "1 day, 2 hours", DetectionTime: 750},
			{Peer: "198.51.100.7", State: "shutdown", Configured: true},
			{Peer: "2001:db8::2", VRF: "red", Interface: "eth1", State: "down", StateFor: "5 seconds",
				Reason: "control detection time expired", Configured: true},
		}},
	}
	for name, tt := range tests {
		fake.ShowOutputs["bfd peers"] = tt.answer
		got, err := c.ShowBFDSessions(context.Background())
		if err != nil || !reflect.DeepEqual(got, tt.want) {
			t.Errorf("%s: got %+v, %v, want %+v", name, got, err, tt.want)
		}
	}
	for _, answer := range []string{"", "bfdd is not running\n"} {
		fake.ShowOutputs["bfd peers"] = answer
		if got, err := c.ShowBFDSessions(context.Background()); err == nil {
			t.Errorf("%q: got %+v, want an error", answer, got)
		}
	}
}
