package vyos_test

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func newVPNTestClient(t *testing.T) (*testutil.FakeVyOS, *vyos.Client) {
	t.Helper()
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	return fake, c
}

const connectionsRolling = `PPK Codes: none - Not Configured, opt - PPK is Optional, req - PPK is required, no - PPK not negotiated, yes - PPK negotiated
Connection                 State    Type     Remote address    Local TS         Remote TS        Local id         Remote id    Proposal                                 PPK
-------------------------  -------  -------  ----------------  ---------------  ---------------  ---------------  -----------  ---------------------------------------  -------
branch-b                   up       IKEv2    192.0.2.2         -                -                                 192.0.2.2    AES_CBC/256/HMAC_SHA2_256_128/MODP_2048  none/no
branch-b-tunnel-0          up       IPsec    192.0.2.2         198.51.100.0/25  203.0.113.0/25                    192.0.2.2    AES_CBC/256/HMAC_SHA2_256_128/None       -
                                                               2001:db8:1::/64  2001:db8:2::/64
branch-b-tunnel-1          down     IPsec    192.0.2.2         10.1.0.0/24      10.2.0.0/24                       192.0.2.2    -                                        -
b-tunnel-1-passthrough     up       IPsec    192.0.2.2         10.1.0.0/24      10.1.0.0/24                       192.0.2.2    -                                        -
branch-b-tunnel-2          down     IPsec    192.0.2.2         10.1.0.0/24      10.3.0.0/24                       192.0.2.2    -                                        -
branch-b-tunnel-3          down     IKEv2    192.0.2.77        -                -                                 192.0.2.77   -                                        none/no
branch-b-tunnel-3-vti               IPsec    192.0.2.77        0.0.0.0/0        0.0.0.0/0                         192.0.2.77   -                                        -
odd                        up       IKEv2    192.0.2.78        -                -                                 192.0.2.78   -                                        none/no
odd-tunnel-1                        IPsec    192.0.2.78        10.1.0.0/24      10.4.0.0/24                       192.0.2.78   -                                        -
odd-tunnel-2               waiting  IPsec    192.0.2.78        10.1.0.0/24      10.5.0.0/24                       192.0.2.78   -                                        -
ra-rw                      up       IKEv2    %any              -                -                vpn.example.net               AES_CBC/256/HMAC_SHA2_256_128/MODP_2048  none/no
rw-client                  up       IPsec    %any              0.0.0.0/0        dynamic          vpn.example.net               AES_CBC/256/HMAC_SHA2_256_128/None       -
                                                               ::/0
l2tp_remote_access         down     IKEv1/2  %any              -                -                                              -                                        none/no
l2tp_remote_access_esp              IPsec    %any              dynamic[0/l2f]   dynamic                                        -                                        -
`

const sasRolling = `Connection         State    Uptime    Bytes In/Out    Packets In/Out    Remote address    Remote ID    Proposal
-----------------  -------  --------  --------------  ----------------  ----------------  -----------  -----------------------------
branch-b-tunnel-0  up       1m13s     1K/3M           20/20             192.0.2.2         192.0.2.2    AES_CBC_256/HMAC_SHA2_256_128
branch-b-tunnel-1  down     N/A       0B/0B           0/0               192.0.2.2         192.0.2.2    AES_CBC_256/HMAC_SHA2_256_128
branch-b-tunnel-2  up       N/A       N/A             N/A               192.0.2.2         192.0.2.2    AES_CBC_256/HMAC_SHA2_256_128
rw-client          up       55s       2K/5K           0/0               192.0.2.3         192.0.2.3    AES_CBC_256/HMAC_SHA2_256_128
`

const connectionsStream = `Connection              State    Type     Remote address    Local TS        Remote TS      Local id         Remote id    Proposal
----------------------  -------  -------  ----------------  --------------  -------------  ---------------  -----------  ---------------------------------------
branch-b                up       IKEv2    192.0.2.2         -               -                               192.0.2.2    AES_CBC/256/HMAC_SHA2_256_128/MODP_2048
branch-b-tunnel-0       up       IPsec    192.0.2.2         10.1.0.0/24     10.2.0.0/24                     192.0.2.2    AES_CBC/256/HMAC_SHA2_256_128/None
ikev2-vpn               up       IPsec    %any              0.0.0.0/0       dynamic        vpn.example.net               AES_CBC/256/HMAC_SHA2_256_128/None
                                                            ::/0
l2tp_remote_access      down     IKEv1/2  %any              -               -                                            -
l2tp_remote_access_esp           IPsec    %any              dynamic[0/l2f]  dynamic                                      -
`

func TestShowIPsecTunnels(t *testing.T) {
	fake, c := newVPNTestClient(t)
	for name, tt := range map[string]struct {
		connections, sas string
		want             []vyos.IPsecTunnel
	}{
		"rolling": {connectionsRolling, sasRolling, []vyos.IPsecTunnel{
			{Name: "branch-b-tunnel-0", State: "up", UpFor: "1m13s", Received: "1K", Sent: "3M"},
			{Name: "branch-b-tunnel-1", State: "down"},
			{Name: "branch-b-tunnel-2", State: "up"},
			{Name: "branch-b-tunnel-3-vti", State: "down"},
			{Name: "odd-tunnel-1"},
			{Name: "odd-tunnel-2"},
		}},
		"stream":            {connectionsStream, sasRolling, []vyos.IPsecTunnel{{Name: "branch-b-tunnel-0", State: "up", UpFor: "1m13s", Received: "1K", Sent: "3M"}}},
		"not running":       {"IPsec not initialized\n", "IPsec process not running\n", []vyos.IPsecTunnel{}},
		"empty":             {"", "", []vyos.IPsecTunnel{}},
		"unknown text":      {"Something new\n", "Something new\n", []vyos.IPsecTunnel{}},
		"no tunnel details": {connectionsStream, "Something new\n", []vyos.IPsecTunnel{{Name: "branch-b-tunnel-0", State: "up"}}},
	} {
		fake.ShowOutputs["vpn ipsec connections"] = tt.connections
		fake.ShowOutputs["vpn ipsec sa"] = tt.sas
		got, err := c.ShowIPsecTunnels(context.Background())
		if err != nil || !reflect.DeepEqual(got, tt.want) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, tt.want)
		}
	}
}

const (
	ipsecUsersTable = `  Connection ID  Username    Protocol    State    Uptime    Tunnel IP    Remote Host    Remote ID    IKE Proposal                                               IPSec Proposal
---------------  ----------  ----------  -------  --------  -----------  -------------  -----------  ---------------------------------------------------------  ---------------------------------
              3  alice       IKEv2       UP       57s       10.99.0.1    192.0.2.3      192.0.2.3    AES_CBC-256/PRF_HMAC_SHA2_256/HMAC_SHA2_256_128/MODP_2048  ESP:AES_CBC-256/HMAC_SHA2_256_128
              4  bob         IKEv2       UP       2h5s      10.99.0.2    192.0.2.4      phone        AES_CBC-256/PRF_HMAC_SHA2_256/HMAC_SHA2_256_128/MODP_2048  ESP:AES_CBC-256/HMAC_SHA2_256_128
              5  carol       IKEv2       UP       3m        10.99.0.3    192.0.2.4      phone        AES_CBC-256/PRF_HMAC_SHA2_256/HMAC_SHA2_256_128/MODP_2048  ESP:AES_CBC-256/HMAC_SHA2_256_128
              6  dave        IKEv2       DOWN               10.99.0.4    192.0.2.5      192.0.2.5    AES_CBC-256/PRF_HMAC_SHA2_256/HMAC_SHA2_256_128/MODP_2048
`
	ipsecUserSAs = `Connection    State    Uptime    Bytes In/Out    Packets In/Out    Remote address    Remote ID    Proposal
------------  -------  --------  --------------  ----------------  ----------------  -----------  -----------------------------
ikev2-vpn     up       55s       2K/5K           10/12             192.0.2.3         192.0.2.3    AES_CBC_256/HMAC_SHA2_256_128
ikev2-vpn     up       55s       7K/8K           10/12             192.0.2.4         phone        AES_CBC_256/HMAC_SHA2_256_128
`
	openconnectTable = `Interface    Username    IP          Remote IP    RX       TX       State      Uptime
-----------  ----------  ----------  -----------  -------  -------  ---------  --------
sslvpn0      alice       10.98.0.50  192.0.2.9    1.2 KB   0 bytes  connected  31s
sslvpn1      bob         (none)      192.0.2.8    0 bytes  0 bytes  connected  2m
`
	accelTable = ` ifname | username |    ip     | ip6 | ip6-dp | calling-sid | rate-limit | state  |  uptime  | rx-bytes | tx-bytes 
--------+----------+-----------+-----+--------+-------------+------------+--------+----------+----------+----------
 sstp0  | alice    | 10.97.0.0 |     |        | 192.0.2.2   |            | active | 00:01:01 | 227 B    | 55 B
 sstp1  | b|ob     | 10.97.0.1 |     |        | 192.0.2.4   |            | active | 00:02:01 | 1.2 KiB  | 5 B
 sstp2  |          |           |     |        | 192.0.2.5   |            | start  | 00:00:01 | 0 B      | 0 B
`
	// The answer has other columns, and no traffic.
	ipoeTable = ` ifname | username |    calling-sid    |     ip      | ip6 | ip6-dp | rate-limit | type | comp | state  |  uptime  
--------+----------+-------------------+-------------+-----+--------+------------+------+------+--------+----------
 ipoe0  | veth73   | a2:cd:e0:14:4d:1e | 100.64.20.2 |     |        | 2000/1000  | ipoe |      | active | 00:00:14
`
	accelEmpty = ` ifname | username | ip | ip6 | ip6-dp | calling-sid | rate-limit | state | uptime | rx-bytes | tx-bytes 
--------+----------+----+-----+--------+-------------+------------+-------+--------+----------+----------
`
)

func TestShowVPNUsers(t *testing.T) {
	fake, c := newVPNTestClient(t)
	fake.ShowOutputs["vpn ipsec sa"] = ipsecUserSAs
	accelUsers := []vyos.VPNUser{
		{Name: "alice", Address: "10.97.0.0", RemoteAddress: "192.0.2.2", ConnectedFor: "00:01:01", Received: "227 B", Sent: "55 B"},
		{Name: "b|ob", Address: "10.97.0.1", RemoteAddress: "192.0.2.4", ConnectedFor: "00:02:01", Received: "1.2 KiB", Sent: "5 B"},
	}
	for _, tt := range []struct {
		kind, command, output string
		want                  []vyos.VPNUser
	}{
		{"ipsec", "vpn ipsec remote-access summary", ipsecUsersTable, []vyos.VPNUser{
			{Name: "alice", Address: "10.99.0.1", RemoteAddress: "192.0.2.3", ConnectedFor: "57s", Received: "2K", Sent: "5K"},
			// Two clients that can't be told apart have no traffic.
			{Name: "bob", Address: "10.99.0.2", RemoteAddress: "192.0.2.4", ConnectedFor: "2h5s"},
			{Name: "carol", Address: "10.99.0.3", RemoteAddress: "192.0.2.4", ConnectedFor: "3m"},
		}},
		{"ipsec", "vpn ipsec remote-access summary", "No active connections found, aborting\n", []vyos.VPNUser{}},
		{"openconnect", "openconnect-server sessions", openconnectTable, []vyos.VPNUser{
			{Name: "alice", Address: "10.98.0.50", RemoteAddress: "192.0.2.9", ConnectedFor: "31s", Received: "1.2 KB", Sent: "0 bytes"},
			{Name: "bob", RemoteAddress: "192.0.2.8", ConnectedFor: "2m", Received: "0 bytes", Sent: "0 bytes"},
		}},
		{"openconnect", "openconnect-server sessions", "No active openconnect sessions\n", []vyos.VPNUser{}},
		{"sstp", "sstp-server sessions", accelTable, accelUsers},
		{"l2tp", "l2tp-server sessions", strings.ReplaceAll(accelTable, "sstp", "l2tp"), accelUsers},
		{"pptp", "pptp-server sessions", accelEmpty, []vyos.VPNUser{}},
		{"pppoe", "pppoe-server sessions", accelTable, accelUsers},
		{"ipoe", "ipoe-server sessions", ipoeTable, []vyos.VPNUser{
			{Name: "veth73", Address: "100.64.20.2", RemoteAddress: "a2:cd:e0:14:4d:1e", ConnectedFor: "00:00:14"},
		}},
	} {
		fake.ShowOutputs[tt.command] = tt.output
		got, err := c.ShowVPNUsers(context.Background(), tt.kind)
		if err != nil || !reflect.DeepEqual(got, tt.want) {
			t.Errorf("%s = %+v, %v, want %+v", tt.kind, got, err, tt.want)
		}
	}
}

func TestShowVPNUsers_WithoutTable(t *testing.T) {
	fake, c := newVPNTestClient(t)
	const unknown = "unexpected answer"
	for _, tt := range []struct{ kind, command, output, want string }{
		{"ipsec", "vpn ipsec remote-access summary", "IPsec not initialized\n", "not running"},
		{"ipsec", "vpn ipsec remote-access summary", "IPsec process not running\n", "not running"},
		{"ipsec", "vpn ipsec remote-access summary", "", unknown},
		{"ipsec", "vpn ipsec remote-access summary", "User  Address\n----  -------\nalice  10.0.0.1\n", unknown},
		{"openconnect", "openconnect-server sessions", "Openconnect is not configured\n", "not configured"},
		{"openconnect", "openconnect-server sessions", "alice is here\n", unknown},
		{"l2tp", "l2tp-server sessions", "Service l2tp is not configured\n", "not configured"},
		{"pptp", "pptp-server sessions", "pptp server is not running\n", "not running"},
		{"pppoe", "pppoe-server sessions", "Service pppoe is not configured\n", "not configured"},
		{"ipoe", "ipoe-server sessions", "Service IPoE is not configured\n", "not configured"},
		{"ipoe", "ipoe-server sessions", "IPoE server is not running\n", "not running"},
		{"ipoe", "ipoe-server sessions", "a2:cd:e0:14:4d:1e of alice\n", unknown},
		{"sstp", "sstp-server sessions", "", unknown},
		{"sstp", "sstp-server sessions", " who | where \n-----+-------\n alice | here\n", unknown},
		{"sstp", "sstp-server sessions", accelEmpty + " alice | 10.0.0.1\n", unknown},
	} {
		fake.ShowOutputs[tt.command] = tt.output
		users, err := c.ShowVPNUsers(context.Background(), tt.kind)
		if err == nil || !strings.Contains(err.Error(), tt.want) || strings.Contains(err.Error(), "alice") {
			t.Errorf("%s %q = %v, %v, want error %q", tt.kind, tt.output, users, err, tt.want)
		}
	}

	fake.ShowErrors["sstp-server sessions"] = "Traceback: alice"
	_, err := c.ShowVPNUsers(context.Background(), "sstp")
	var apiErr *vyos.APIError
	if !errors.As(err, &apiErr) || strings.Contains(err.Error(), "alice") {
		t.Errorf("failed command: err = %v, want an APIError without the output", err)
	}
}
