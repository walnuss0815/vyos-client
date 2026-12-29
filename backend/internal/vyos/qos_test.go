package vyos_test

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func buildQosShaperFixture(interfaceName, policyName string, rows [][]string) string {
	const format = "%-9s  %-9s  %-11s  %-9s  %-7s  %-6s  %-7s  %s\n"
	table := fmt.Sprintf(format, "Class", "Type", "Bandwidth", "Max. BW", "Bytes", "Pkts", "Drops", "Queued")
	table += fmt.Sprintf(format,
		strings.Repeat("-", 9), strings.Repeat("-", 9), strings.Repeat("-", 11),
		strings.Repeat("-", 9), strings.Repeat("-", 7), strings.Repeat("-", 6),
		strings.Repeat("-", 7), strings.Repeat("-", 8))
	for _, r := range rows {
		table += fmt.Sprintf(format, r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7])
	}

	return strings.Repeat("-", 80) + "\n" +
		"Interface: " + interfaceName + "\n" +
		"Policy Name: " + policyName + "\n" +
		"\n" +
		table
}

func TestParseQosShaperStatus(t *testing.T) {
	raw := buildQosShaperFixture("eth0", "MY-SHAPER", [][]string{
		{"default", "fq-codel", "1.000 Mb", "1.000 Mb", "0  B", "0", "0", "0"},
		{"2", "fq-codel", "500.000 Kb", "1.000 Mb", "10  B", "5", "1", "0"},
	})

	got, err := vyos.ParseQosShaperStatus(raw)
	if err != nil {
		t.Fatalf("ParseQosShaperStatus: %v", err)
	}
	if got.Interface != "eth0" || got.PolicyName != "MY-SHAPER" {
		t.Errorf("got = %+v", got)
	}
	if len(got.Classes) != 2 {
		t.Fatalf("len(Classes) = %d, want 2: %+v", len(got.Classes), got.Classes)
	}
	if got.Classes[0].Class != "default" || got.Classes[0].Bandwidth != "1.000 Mb" {
		t.Errorf("Classes[0] = %+v", got.Classes[0])
	}
	if got.Classes[1].Class != "2" || got.Classes[1].Drops != "1" {
		t.Errorf("Classes[1] = %+v", got.Classes[1])
	}
}

func TestParseQosShaperStatus_UnrecognizedOutputReturnsError(t *testing.T) {
	_, err := vyos.ParseQosShaperStatus("QoS is not applied to eth0!\n")
	if err == nil {
		t.Fatal("expected an error for output matching none of the known lines")
	}
}

func TestShowQosShaperStatus(t *testing.T) {
	fake := testutil.New("test-key")
	defer fake.Close()
	c := newTestClient(t, fake)

	fake.ShowOutputs["qos shaper interface eth0"] = buildQosShaperFixture("eth0", "MY-SHAPER", [][]string{
		{"default", "fq-codel", "1.000 Mb", "1.000 Mb", "0  B", "0", "0", "0"},
	})

	got, err := c.ShowQosShaperStatus(context.Background(), "eth0")
	if err != nil {
		t.Fatalf("ShowQosShaperStatus: %v", err)
	}
	if got.Interface != "eth0" || len(got.Classes) != 1 {
		t.Errorf("got = %+v", got)
	}
}

func TestShowQosShaperStatus_PropagatesVyOSError(t *testing.T) {
	fake := testutil.New("test-key")
	defer fake.Close()
	c := newTestClient(t, fake)

	fake.ShowErrors["qos shaper interface eth0"] = "QoS is not applied to eth0!"

	_, err := c.ShowQosShaperStatus(context.Background(), "eth0")
	if err == nil {
		t.Fatal("expected an error")
	}
}

const cakeOutput = `qdisc cake 1: root refcnt 2 bandwidth 50Mbit diffserv3 dual-dsthost nat nowash no-ack-filter split-gso rtt 100ms raw overhead 0
 Sent 84213377 bytes 96110 pkt (dropped 212, overlimits 140221 requeues 0)
 backlog 3028b 2p requeues 0
 memory used: 412Kb of 4Mb
 capacity estimate: 50Mbit
 min/max network layer size:           28 /    1500
 min/max overhead-adjusted size:       28 /    1500
 average network hdr offset:           14

                   Bulk  Best Effort        Voice
  thresh       3125Kbit       50Mbit    12500Kbit
  target            5ms          5ms          5ms
  interval        100ms        100ms        100ms
  pk_delay          0us       1.31ms         72us
  av_delay          0us        411us         18us
  sp_delay          0us         11us          4us
  backlog            0b        3028b           0b
  pkts                0        93871         2451
  bytes               0     83789006       745299
  way_inds            0           12            0
  way_miss            0          981           14
  way_cols            0            0            0
  drops               0          212            0
  marks               0            3            0
  ack_drop            0            0            0
  sp_flows            0            4            1
  bk_flows            0            1            0
  un_flows            0            0            0
  max_len             0         1514          590
  quantum           300         1514          381
`

func TestShowQosCakeStatus(t *testing.T) {
	fake := testutil.New("test-key")
	defer fake.Close()
	c := newTestClient(t, fake)
	fake.ShowOutputs["qos cake interface eth0"] = cakeOutput
	fake.ShowOutputs["qos cake interface eth1"] = "\n"

	got, err := c.ShowQosCakeStatus(context.Background(), "eth0")
	if err != nil {
		t.Fatalf("ShowQosCakeStatus: %v", err)
	}
	want := []vyos.QosShaperClassStats{
		{Class: "root", Type: "cake", Bytes: "84213377", Packets: "96110", Drops: "212", Queued: "3028"},
		{Class: "Bulk", Type: "cake", Bandwidth: "3125Kbit", Bytes: "0", Packets: "0", Drops: "0", Queued: "0", Delay: "0us"},
		{Class: "Best Effort", Type: "cake", Bandwidth: "50Mbit", Bytes: "83789006", Packets: "93871", Drops: "212", Queued: "3028", Delay: "411us"},
		{Class: "Voice", Type: "cake", Bandwidth: "12500Kbit", Bytes: "745299", Packets: "2451", Drops: "0", Queued: "0", Delay: "18us"},
	}
	if !slices.Equal(got, want) {
		t.Errorf("got  %+v\nwant %+v", got, want)
	}

	// VyOS says nothing about an interface without a cake policy.
	if got, err := c.ShowQosCakeStatus(context.Background(), "eth1"); err != nil || len(got) != 0 {
		t.Errorf("without cake: %+v, %v", got, err)
	}
	if _, err := vyos.ParseQosCakeStatus("eth9 does not exist!\n"); err == nil {
		t.Error("expected an error for unknown output")
	}
}
