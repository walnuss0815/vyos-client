package vyos_test

import (
	"context"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowLDPNeighbors(t *testing.T) {
	fake, c := newNeighborClient(t)
	ctx := context.Background()
	const (
		neighborHeader  = "AF   ID              State       Remote Address    Uptime\n"
		discoveryHeader = "AF   ID              Type     Source           Holdtime\n"
	)
	fake.ShowOutputs["mpls ldp neighbor"] = neighborHeader
	fake.ShowOutputs["mpls ldp discovery"] = discoveryHeader
	if got, err := c.ShowLDPNeighbors(ctx); err != nil || got == nil || len(got) != 0 {
		t.Errorf("without neighbors: got %+v, %v", got, err)
	}

	fake.ShowOutputs["mpls ldp neighbor"] = neighborHeader +
		"ipv4 10.255.9.2      OPERATIONAL 10.255.9.2      00:00:44\n" +
		"ipv4 10.255.9.3      NON EXISTENT 10.255.9.3     00:00:00\n" +
		"ipv6 10.255.9.4      OPENSENT    2001:db8:9::4   00:00:00\n"
	fake.ShowOutputs["mpls ldp discovery"] = discoveryHeader +
		"ipv4 10.255.9.2      Link     eth1                 15\n" +
		"ipv4 10.255.9.2      Link     eth2                 15\n" +
		"ipv6 10.255.9.2      Link     eth2                 15\n" +
		"ipv4 10.255.9.5      Targeted 10.255.9.5           45\n"
	want := []vyos.LDPNeighbor{
		{RouterID: "10.255.9.2", Family: "ipv4", State: "connected", Uptime: "00:00:44", Sources: []string{"eth1", "eth2"}},
		{RouterID: "10.255.9.3", Family: "ipv4", State: "connecting", Sources: []string{}},
		{RouterID: "10.255.9.4", Family: "ipv6", State: "connecting", Sources: []string{}},
		{RouterID: "10.255.9.5", Family: "ipv4", State: "heard", Sources: []string{"10.255.9.5"}},
	}
	if got, err := c.ShowLDPNeighbors(ctx); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}

	// As VyOS shows it, with addresses that are longer than their column.
	fake.ShowOutputs["mpls ldp neighbor"] = neighborHeader +
		"ipv6 10.255.9.2      OPERATIONAL 2001:db8:9:1111:2222::2\n                                                 00:00:20\n" +
		"ipv4 10.255.9.3      SOMETHING-NEW\n" +
		"ipv4 10.255.9.4      OPERATIONAL 10.255.9.4      00:01:00\n"
	fake.ShowOutputs["mpls ldp discovery"] = discoveryHeader +
		"ipv6 10.255.9.2      Targeted 2001:db8:9:1111:2222::2 \n                                                     45\n" +
		"ipv4 10.255.9.3      Link     eth1                 15\n" +
		"ipv4 10.255.9.4      Unheard-of\n" +
		"ipv4 10.255.9.5      Link     eth2                 15\n"
	want = []vyos.LDPNeighbor{
		{RouterID: "10.255.9.2", Family: "ipv6", State: "connected", Uptime: "00:00:20", Sources: []string{"2001:db8:9:1111:2222::2"}},
		{RouterID: "10.255.9.3", Family: "ipv4", State: "unknown", Sources: []string{"eth1"}},
		{RouterID: "10.255.9.4", Family: "ipv4", State: "connected", Uptime: "00:01:00", Sources: []string{}},
		{RouterID: "10.255.9.5", Family: "ipv4", State: "heard", Sources: []string{"eth2"}},
	}
	if got, err := c.ShowLDPNeighbors(ctx); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("long addresses: got %+v, %v, want %+v", got, err, want)
	}

	fake.ShowOutputs["mpls ldp discovery"] = "ldpd is not running\n"
	if got, err := c.ShowLDPNeighbors(ctx); err == nil {
		t.Errorf("unknown answer: got %+v, want an error", got)
	}
}

func TestCountLDPLabels(t *testing.T) {
	fake, c := newNeighborClient(t)
	for answer, want := range map[string]int{
		"\n": 0,
		" Inbound Label  Type        Nexthop      Outbound Label  \n ---------\n" +
			" 16             LDP         198.18.81.2  implicit-null   \n" +
			" 17             LDP         198.18.81.2  19   \n" +
			" 17             LDP         198.18.82.2  21   \n" +
			" 16001          SR (OSPF)   198.18.82.2  16001   \n": 2,
	} {
		fake.ShowOutputs["mpls table"] = answer
		if got, err := c.CountLDPLabels(context.Background()); err != nil || got != want {
			t.Errorf("%q: got %d, %v, want %d", answer, got, err, want)
		}
	}
	fake.ShowOutputs["mpls table"] = "zebra is not running\n"
	if got, err := c.CountLDPLabels(context.Background()); err == nil {
		t.Errorf("unknown answer: got %d, want an error", got)
	}
}

func TestShowSRv6Locators(t *testing.T) {
	fake, c := newNeighborClient(t)
	const header = "Locator:\nName                 ID      Prefix                   Status\n" +
		"-------------------- ------- ------------------------ -------\n"
	fake.ShowOutputs["segment-routing srv6 locator"] = header + "\n"
	if got, err := c.ShowSRv6Locators(context.Background()); err != nil || got == nil || len(got) != 0 {
		t.Errorf("without locators: got %+v, %v", got, err)
	}
	fake.ShowOutputs["segment-routing srv6 locator"] = header +
		"MAIN                       1 2001:db8:a::/48          Up\n" +
		"a-name-that-is-longer-than-20       2 2001:db8:b::/64          Down\n\n"
	want := []vyos.SRv6Locator{
		{Name: "MAIN", Prefix: "2001:db8:a::/48", Up: true},
		{Name: "a-name-that-is-longer-than-20", Prefix: "2001:db8:b::/64"},
	}
	if got, err := c.ShowSRv6Locators(context.Background()); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}
	fake.ShowOutputs["segment-routing srv6 locator"] = "zebra is not running\n"
	if got, err := c.ShowSRv6Locators(context.Background()); err == nil {
		t.Errorf("unknown answer: got %+v, want an error", got)
	}
}
