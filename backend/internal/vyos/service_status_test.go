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

const ntpSynced = `Reference ID    : C0000201 (time-a.region-1.compute.example.net)
Stratum         : 4
Ref time (UTC)  : Sun Dec 27 23:09:35 2026
System time     : 0.003049594 seconds fast of NTP time
Update interval : 64.7 seconds
Leap status     : Normal
`

const ntpUnsynced = `Reference ID    : 00000000 ()
Stratum         : 0
Ref time (UTC)  : Thu Jan 01 00:00:00 1970
Leap status     : Not synchronised
`

const ntpLegend = `
  .-- Source mode  '^' = server, '=' = peer, '#' = local clock.
 / .- Source state '*' = current best, '+' = combined, '-' = not combined,
| /             'x' = may be in error, '~' = too variable, '?' = unusable.
||                                                 .- xxxx [ yyyy ] +/- zzzz
||      Reachability register (octal) -.           |  xxxx = adjusted offset,
||      Log2(Polling interval) --.      |          |  yyyy = measured offset,
||                                \     |          |  zzzz = estimated error.
||                                 |    |           \
MS Name/IP address         Stratum Poll Reach LastRx Last sample               
===============================================================================
`

const ntpSources = ntpLegend + `^+ time-b.region-1.compute.>     2   6    37    19    +69us[+4119us] +/-   99ms
^* time-a.region-1.compute.>     3   6    37    19  +1408us[+5482us] +/-   63ms
^- 192.0.2.3                     3   6    37    18    +39ms[  +39ms] +/-  173ms
^? 2001:db8::3                   0   6     0     -     +0ns[   +0ns] +/-    0ns
^x 192.0.2.4                     3   6    37    18    +39ms[  +39ms] +/-  173ms
^~ 192.0.2.5                     3   6    37    18    +39ms[  +39ms] +/-  173ms
#! PPS0                          0   4   377    11    +13ns[  +15ns] +/-   84ns
`

func TestShowNTPStatus(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["ntp system"] = ntpSynced
	fake.ShowOutputs["ntp sources"] = ntpSources
	got, err := c.ShowNTPStatus(context.Background())
	want := &vyos.NTPStatus{
		State:  "synced",
		Source: "time-a.region-1.compute.example.net",
		Sources: []vyos.NTPSource{
			{Name: "time-b.region-1.compute.", Truncated: true, State: "combined"},
			{Name: "time-a.region-1.compute.example.net", State: "current"},
			{Name: "192.0.2.3", State: "notCombined"},
			{Name: "2001:db8::3", State: "unusable"},
			{Name: "192.0.2.4", State: "wrong"},
			{Name: "192.0.2.5", State: "variable"},
			{Name: "PPS0", State: ""},
		},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}

	for name, test := range map[string]struct{ system, state, source string }{
		"not in sync":     {ntpUnsynced, "unsynced", ""},
		"leap second":     {strings.Replace(ntpSynced, "Normal", "Insert second", 1), "synced", "time-a.region-1.compute.example.net"},
		"its own clock":   {strings.Replace(ntpSynced, "C0000201 (time-a.region-1.compute.example.net)", "7F7F0101 ()", 1), "local", ""},
		"unknown wording": {strings.Replace(ntpSynced, "Normal", "Something new", 1), "", ""},
	} {
		fake.ShowOutputs["ntp system"] = test.system
		fake.ShowOutputs["ntp sources"] = ntpLegend
		got, err := c.ShowNTPStatus(context.Background())
		want := &vyos.NTPStatus{State: test.state, Source: test.source, Sources: []vyos.NTPSource{}}
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, want)
		}
	}
}

const dynamicDNSHeader = "Hostname    IPv4 address    IPv4 status    IPv6 address    IPv6 status    Last update\n" +
	"----------  --------------  -------------  --------------  -------------  -------------------\n"

func TestShowDynamicDNSStatus(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	for name, test := range map[string]struct {
		out  string
		want []vyos.DynamicDNSResult
	}{
		"rolling": {
			dynamicDNSHeader +
				"                            badauth\n" +
				"            192.0.2.1       good                                          2026-12-27 23:08:46\n",
			[]vyos.DynamicDNSResult{
				{IPv4Status: "badauth"},
				{IPv4: "192.0.2.1", IPv4Status: "good", LastUpdate: "2026-12-27 23:08:46"},
			},
		},
		"stream": {
			"Hostname          IPv4 address    IPv4 status    IPv6 address    IPv6 status    Last update\n" +
				"----------------  --------------  -------------  --------------  -------------  -------------------\n" +
				"bad.example.net                   badauth                        noconnect      1970-01-01 00:00:00\n" +
				"good.example.net  192.0.2.1       good                           noconnect      2026-12-27 22:14:06\n",
			[]vyos.DynamicDNSResult{
				{Hostname: "bad.example.net", IPv4Status: "badauth", IPv6Status: "noconnect", LastUpdate: "1970-01-01 00:00:00"},
				{Hostname: "good.example.net", IPv4: "192.0.2.1", IPv4Status: "good", IPv6Status: "noconnect", LastUpdate: "2026-12-27 22:14:06"},
			},
		},
		"no results": {dynamicDNSHeader, []vyos.DynamicDNSResult{}},
		"blank rows": {
			dynamicDNSHeader + "\n            192.0.2.1       good                                          2026-12-27 23:08:46\n\n",
			[]vyos.DynamicDNSResult{{IPv4: "192.0.2.1", IPv4Status: "good", LastUpdate: "2026-12-27 23:08:46"}, {}, {}},
		},
	} {
		fake.ShowOutputs["dns dynamic status"] = test.out
		if got, err := c.ShowDynamicDNSStatus(context.Background()); err != nil || !reflect.DeepEqual(got, test.want) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, test.want)
		}
	}
}

func TestShowDNSForwardingStatus(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["dns forwarding statistics"] = "Cache entries    Max cache entries    Cache size\n" +
		"---------------  -------------------  ------------\n" +
		"28               10000                8.14 kbytes\n"
	got, err := c.ShowDNSForwardingStatus(context.Background())
	if want := (&vyos.DNSForwardingStatus{Entries: 28, MaxEntries: 10000, Size: "8.14 kbytes"}); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}
	// The recursor didn't answer.
	fake.ShowOutputs["dns forwarding statistics"] = "Cache entries    Max cache entries    Cache size\n" +
		"---------------  -------------------  ------------\n" +
		"                                      0.00 kbytes\n"
	if got, err := c.ShowDNSForwardingStatus(context.Background()); err == nil {
		t.Errorf("without numbers = %+v, want an error", got)
	}
}

func TestShowLLDPNeighbors(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["lldp neighbors"] = `Capability Codes: R - Router, B - Bridge, W - Wlan r - Repeater, S - Station
                  D - Docsis, T - Telephone, O - Other

Device    Local Port    Protocol    Capability    Platform      Remote Port
--------  ------------  ----------  ------------  ------------  -------------
router-b  eth1          LLDP        R             VyOS 2025.11  eth1
switch    eth0          CDP         B             ExampleOS     Gi 1/0/24
                                                  Version 12
          eth2          LLDP                                    Unknown
`
	got, err := c.ShowLLDPNeighbors(context.Background())
	want := []vyos.LLDPNeighbor{
		{Device: "router-b", LocalPort: "eth1", RemotePort: "eth1", Platform: "VyOS 2025.11"},
		{Device: "switch", LocalPort: "eth0", RemotePort: "Gi 1/0/24", Platform: "ExampleOS Version 12"},
		{LocalPort: "eth2", RemotePort: "Unknown"},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}

	fake.ShowOutputs["lldp neighbors"] = "\n"
	if got, err := c.ShowLLDPNeighbors(context.Background()); err != nil || got == nil || len(got) != 0 {
		t.Errorf("no neighbors = %+v, %v, want an empty list", got, err)
	}
}

func TestServiceStatus_NotConfiguredOrUnknown(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	ctx := context.Background()
	for path, test := range map[string]struct {
		show          func() (any, error)
		notConfigured string
	}{
		"ntp system":                {func() (any, error) { return c.ShowNTPStatus(ctx) }, "NTP service is not enabled.\n"},
		"dns dynamic status":        {func() (any, error) { return c.ShowDynamicDNSStatus(ctx) }, "Dynamic DNS is not configured\n"},
		"dns forwarding statistics": {func() (any, error) { return c.ShowDNSForwardingStatus(ctx) }, "DNS Forwarding is not configured\n"},
		"lldp neighbors":            {func() (any, error) { return c.ShowLLDPNeighbors(ctx) }, "LLDP is not configured\n"},
		"system updates":            {func() (any, error) { return c.CheckSystemUpdate(ctx) }, "system update-check not configured\n"},
	} {
		fake.ShowOutputs[path] = test.notConfigured
		if _, err := test.show(); !errors.Is(err, vyos.ErrNotConfigured) {
			t.Errorf("%s: error = %v, want ErrNotConfigured", path, err)
		}
		for _, text := range []string{"", "506 Cannot talk to daemon\n", "Name    Value\n------  -------\nx       y\n"} {
			if text == "" && path == "lldp neighbors" {
				continue
			}
			fake.ShowOutputs[path] = text
			if got, err := test.show(); err == nil || errors.Is(err, vyos.ErrNotConfigured) {
				t.Errorf("%s: %q = %+v, %v, want another error", path, text, got, err)
			}
		}
	}

	fake.ShowOutputs["ntp system"] = ntpSynced
	fake.ShowOutputs["ntp sources"] = ntpLegend + "something new\n"
	if got, err := c.ShowNTPStatus(ctx); err == nil {
		t.Errorf("unknown sources = %+v, want an error", got)
	}
}
