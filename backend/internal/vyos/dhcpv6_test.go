package vyos_test

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const (
	dhcpv6LeasesRolling = `IPv6 address     MAC address        State    Last communication    Lease expiration     Remaining    Pool    Hostname    Type    DUID
---------------  -----------------  -------  --------------------  -------------------  -----------  ------  ----------  ------  -----------------------------------------
2001:db8::1000   52:54:00:00:02:01  active   2026-12-27 23:08:41   2026-12-28 01:08:41  1:59:10      LAN6    laptop-1    IA_NA   00:01:00:01:2a:00:00:01:52:54:00:00:02:01
2001:db8:8::/56  -                  active   2026-12-27 23:08:41   2026-12-28 01:08:41  1:59:10      LAN6    -           IA_PD   00:01:00:01:2a:00:00:01:52:54:00:00:02:01

`
	dhcpv6LeasesStream = `IPv6 address     MAC address        State    Last communication         Lease expiration           Remaining    Pool    Hostname    Type    DUID
---------------  -----------------  -------  -------------------------  -------------------------  -----------  ------  ----------  ------  -----------------------------------------
2001:db8::1000   52:54:00:00:02:01  active   2026-12-27 22:14:00+00:00  2026-12-28 00:14:00+00:00  1:59:10      LAN6    laptop-1    IA_NA   00:01:00:01:2a:00:00:01:52:54:00:00:02:01
2001:db8:8::/56                     active   2026-12-27 22:14:00+00:00  2026-12-28 00:14:00+00:00  1:59:10      LAN6    -           IA_PD   00:01:00:01:2a:00:00:01:52:54:00:00:02:01
`
	dhcpv6LeasesNone = `IPv6 address    MAC address    State    Last communication    Lease expiration    Remaining    Pool    Hostname    Type    DUID
--------------  -------------  -------  --------------------  ------------------  -----------  ------  ----------  ------  ------
`
)

func TestShowDHCPv6Leases(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	const duid = "00:01:00:01:2a:00:00:01:52:54:00:00:02:01"
	want := []vyos.DHCPv6Lease{
		{Address: "2001:db8::1000", Pool: "LAN6", Hostname: "laptop-1", Device: "52:54:00:00:02:01", DUID: duid, State: "active", Remaining: "1:59:10"},
		{Address: "2001:db8:8::/56", Delegated: true, Pool: "LAN6", Device: duid, DUID: duid, State: "active", Remaining: "1:59:10"},
	}
	for _, text := range []string{dhcpv6LeasesRolling, dhcpv6LeasesStream} {
		fake.ShowOutputs["dhcpv6 server leases"] = text
		got, err := c.ShowDHCPv6Leases(context.Background(), "")
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("got %+v, %v, want %+v", got, err, want)
		}
	}
}

func TestShowDHCPv6Leases_NoneOrUnknown(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["dhcpv6 server leases"] = dhcpv6LeasesNone
	got, err := c.ShowDHCPv6Leases(context.Background(), "")
	if err != nil || got == nil || len(got) != 0 {
		t.Errorf("an empty table = %+v, %v, want an empty list", got, err)
	}
	fake.ShowOutputs["dhcpv6 server leases"] = "DHCPv6 server is not configured\n"
	if _, err := c.ShowDHCPv6Leases(context.Background(), ""); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("err = %v, want ErrNotConfigured", err)
	}
	for _, text := range []string{"", "something new"} {
		fake.ShowOutputs["dhcpv6 server leases"] = text
		if got, err := c.ShowDHCPv6Leases(context.Background(), ""); err == nil {
			t.Errorf("%q = %+v, want an error", text, got)
		}
	}
}

func TestShowDHCPv6Leases_VRF(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["dhcpv6 server vrf red leases"] = dhcpv6LeasesRolling
	if got, err := c.ShowDHCPv6Leases(context.Background(), "red"); err != nil || len(got) != 2 {
		t.Errorf("got %+v, %v, want 2 leases", got, err)
	}
	fake.ShowOutputs["dhcpv6 server vrf blue leases"] = "DHCPv6 server is not configured for VRF blue\n"
	if _, err := c.ShowDHCPv6Leases(context.Background(), "blue"); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("err = %v, want ErrNotConfigured", err)
	}
	if _, err := c.ShowDHCPv6Leases(context.Background(), "red leases;"); err == nil {
		t.Error("accepted an invalid name")
	}
}
