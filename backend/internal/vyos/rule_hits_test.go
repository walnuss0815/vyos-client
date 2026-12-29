package vyos_test

import (
	"context"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const firewallHitsRolling = `Rulesets Information

---------------------------------
ipv4 State Policy

State          Packets    Bytes  Conditions
-----------  ---------  -------  ----------------------------
established         36     9794  ct state established  accept


---------------------------------
ipv4 Firewall "input filter"

Rule     Action    Protocol      Packets    Bytes  Conditions
-------  --------  ----------  ---------  -------  -------------------------------------------------
7        accept    icmp               31     4380  meta l4proto icmp  accept
default  accept    all              3409  2679862  accept comment "INP-filter default-action accept"


---------------------------------
ipv4 Firewall "name GUESTS-LOCAL"

Rule     Action    Protocol      Packets    Bytes  Conditions
-------  --------  ----------  ---------  -------  -----------------------------------------------------
10       accept    all              4182  3000125  ct state established  accept
20       drop      tcp                 2      120  tcp dport 9999 ip saddr 192.0.2.0/24
default  drop      all                 0        0  drop comment "NAM-GUESTS-LOCAL default-action drop"


---------------------------------
ipv6 Firewall "name GUESTS-LOCAL"

Rule     Action    Protocol      Packets    Bytes  Conditions
-------  --------  ----------  ---------  -------  ----------------------------
10       accept    ipv6-icmp          24     1944  meta l4proto ipv6-icmp  accept


---------------------------------
bridge Firewall "forward filter"

Rule     Action    Protocol      Packets    Bytes  Conditions
-------  --------  ----------  ---------  -------  ------------
default  accept    all                 5      420

`

const firewallHitsStream3 = `Rulesets Information

---------------------------------
ipv4 Firewall "forward filter"

Rule     Action    Protocol      Packets    Bytes  Conditions
-------  --------  ----------  ---------  -------  ----------------------------
5        accept    all                 3      252  ct state established  accept
default  accept    all                 1       84


---------------------------------
ipv4 Firewall "name LAN-GUESTS"

Rule     Action    Protocol      Packets    Bytes
-------  --------  ----------  ---------  -------
default  accept    all                 4      336

`

func newRuleHitsClient(t *testing.T) (*testutil.FakeVyOS, *vyos.Client) {
	t.Helper()
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	return fake, c
}

func TestShowFirewallHits(t *testing.T) {
	fake, c := newRuleHitsClient(t)
	none := map[string]vyos.RuleHits{}
	for name, tt := range map[string]struct {
		output string
		want   map[string]vyos.RuleHits
	}{
		"rolling": {firewallHitsRolling, map[string]vyos.RuleHits{
			"ipv4 input filter":      {"7": {Packets: 31, Bytes: 4380}, "default": {Packets: 3409, Bytes: 2679862}},
			"ipv4 name GUESTS-LOCAL": {"10": {Packets: 4182, Bytes: 3000125}, "20": {Packets: 2, Bytes: 120}, "default": {}},
			"ipv6 name GUESTS-LOCAL": {"10": {Packets: 24, Bytes: 1944}},
		}},
		"oldest Stream": {firewallHitsStream3, map[string]vyos.RuleHits{
			"ipv4 forward filter":  {"5": {Packets: 3, Bytes: 252}, "default": {Packets: 1, Bytes: 84}},
			"ipv4 name LAN-GUESTS": {"default": {Packets: 4, Bytes: 336}},
		}},
		"not configured": {"Rulesets Information\n", none},
		"empty":          {"", none},
		"unknown text":   {"Something went wrong\n-----\nRule 10: 5 packets\n", none},
	} {
		fake.ShowOutputs["firewall"] = tt.output
		got, err := c.ShowFirewallHits(context.Background())
		if err != nil || !reflect.DeepEqual(got, tt.want) {
			t.Errorf("%s = %v, %v, want %v", name, got, err, tt.want)
		}
	}
}

func TestShowNATHits(t *testing.T) {
	fake, c := newRuleHitsClient(t)
	const header = "Rule    Packets    Bytes    Interface\n------  ---------  -------  -----------\n"
	for name, tt := range map[string]struct {
		output string
		want   vyos.RuleHits
	}{
		"rules": {header + "100     1          84       eth0\n110     0          0        any\n",
			vyos.RuleHits{"100": {Packets: 1, Bytes: 84}, "110": {}}},
		"no counter":     {header + "100                         eth0\n", vyos.RuleHits{}},
		"no rules":       {header, vyos.RuleHits{}},
		"not configured": {"NAT is not configured\n", vyos.RuleHits{}},
		"empty":          {"", vyos.RuleHits{}},
		"other columns":  {"Rule    Hits\n------  ------\n100     5\n", vyos.RuleHits{}},
	} {
		fake.ShowOutputs["nat destination statistics"] = tt.output
		got, err := c.ShowNATHits(context.Background(), "nat", "destination")
		if err != nil || !reflect.DeepEqual(got, tt.want) {
			t.Errorf("%s = %v, %v, want %v", name, got, err, tt.want)
		}
	}
}
