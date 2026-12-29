package vyos_test

import (
	"context"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const (
	openVPNRolling = `
OpenVPN status on vtun11

Client CN    Remote Host                  Tunnel IP    Local Host    TX bytes    RX bytes    Connected Since
-----------  ---------------------------  -----------  ------------  ----------  ----------  -------------------
Alice Smith  tcp4-server:127.0.0.1:57862  10.87.0.10   N/A           2.9 KB      3.1 KB      2026-12-29 00:00:30
UNDEF        udp4:127.0.0.1:57870         n/a          N/A           0 B         54.0 B      2026-12-29 00:00:31

OpenVPN status on vtun12

Client CN    Remote Host    Tunnel IP    Local Host    TX bytes    RX bytes    Connected Since
-----------  -------------  -----------  ------------  ----------  ----------  -----------------

`
	openVPNOld = `
OpenVPN status on vtun10

Client CN    Remote Host      Tunnel IP    Local Host    TX bytes    RX bytes    Connected Since
-----------  ---------------  -----------  ------------  ----------  ----------  -------------------
client1      127.0.0.1:53350  fd88::1000   N/A           2.0 KB      2.1 KB      2026-12-29 00:07:03

`
)

func TestShowOpenVPNServers(t *testing.T) {
	fake, c := newVPNTestClient(t)
	check := func(name string, want []vyos.OpenVPNServer) {
		t.Helper()
		got, err := c.ShowOpenVPNServers(context.Background())
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, want)
		}
	}

	fake.ShowOutputs["interfaces openvpn server"] = openVPNRolling
	check("rolling", []vyos.OpenVPNServer{
		{Name: "vtun11", Clients: []vyos.OpenVPNClient{{
			Name: "Alice Smith", Address: "10.87.0.10", RemoteAddress: "127.0.0.1:57862",
			Received: "3.1 KB", Sent: "2.9 KB", ConnectedSince: "2026-12-29 00:00:30",
		}}},
		{Name: "vtun12", Clients: []vyos.OpenVPNClient{}},
	})

	fake.ShowOutputs["interfaces openvpn server"] = "No OpenVPN interfaces configured\n"
	check("none", []vyos.OpenVPNServer{})

	fake.ShowOutputs["interfaces openvpn server"] = "\n"
	fake.ShowOutputs["openvpn server"] = openVPNOld
	check("2025.11", []vyos.OpenVPNServer{{Name: "vtun10", Clients: []vyos.OpenVPNClient{{
		Name: "client1", Address: "fd88::1000", RemoteAddress: "127.0.0.1:53350",
		Received: "2.1 KB", Sent: "2.0 KB", ConnectedSince: "2026-12-29 00:07:03",
	}}}})
}

func TestShowOpenVPNServers_Unknown(t *testing.T) {
	fake, c := newVPNTestClient(t)
	for _, output := range []string{"Something new\n", "OpenVPN status on vtun10\n\nalice is here\n"} {
		fake.ShowOutputs["interfaces openvpn server"] = output
		if got, err := c.ShowOpenVPNServers(context.Background()); err == nil {
			t.Errorf("%q = %+v, want an error", output, got)
		}
	}
}
