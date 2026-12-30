package vyos_test

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func newNeighborClient(t *testing.T) (*testutil.FakeVyOS, *vyos.Client) {
	t.Helper()
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	return fake, c
}

func ptr(n int64) *int64 { return &n }

func TestShowBGPNeighbors(t *testing.T) {
	fake, c := newNeighborClient(t)

	for release, answer := range map[string]string{
		"rolling": `{"red":{"vrfId":8, "vrfName":"red",
  "192.0.2.2":{"remoteAs":65001, "bgpState":"Connect", "addressFamilyInfo":{"l2VpnEvpn":{"acceptedPrefixCounter":0}}}
},
"default":{
  "vrfId":0, "vrfName":"default",
  "192.0.2.2":{
    "neighborAddr":"192.0.2.2", "remoteAs":65002, "localAs":65001, "nbrDesc":"Upstream", "hostname":"upstream",
    "bgpState":"Established", "bgpTimerUpMsec":98000, "bgpTimerUpString":"00:01:38",
    "bgpTimerUpEstablishedEpoch":1798412892, "prefixStats":{"inboundFiltered":0},
    "addressFamilyInfo":{
      "ipv6Unicast":{"updateGroupId":3, "acceptedPrefixCounter":4, "sentPrefixCounter":0},
      "ipv4Unicast":{"updateGroupId":2, "acceptedPrefixCounter":1, "sentPrefixCounter":2, "receivedPrefixDup":0}
    },
    "connectionsEstablished":1, "lastResetDueTo":"No path to specified Neighbor", "lastResetCode":27
  },
  "192.0.2.98":{
    "neighborAddr":"192.0.2.98", "remoteAs":65098, "adminShutDown":true, "bgpState":"Idle",
    "addressFamilyInfo":{}, "lastResetDueTo":"AS Set config change"
  },
  "192.0.2.99":{
    "neighborAddr":"192.0.2.99", "remoteAs":65099, "bgpState":"Active",
    "addressFamilyInfo":{"ipv4Unicast":{"acceptedPrefixCounter":0}}, "lastResetDueTo":"No path to specified Neighbor"
  },
  "eth1":{"remoteAs":0, "bgpState":"Idle", "addressFamilyInfo":{}}
}
}`,
		// Without neighborAddr.
		"2025.11": `{
"default":{
  "vrfId":0, "vrfName":"default",
  "192.0.2.2":{
    "remoteAs":65002, "localAs":65001, "nbrDesc":"Upstream", "hostname":"upstream",
    "bgpState":"Established", "bgpTimerUpMsec":98000, "bgpTimerUpString":"00:01:38",
    "bgpTimerUpEstablishedEpoch":1798409596,
    "addressFamilyInfo":{
      "ipv4Unicast":{"commAttriSentToNbr":"extendedAndStandard", "acceptedPrefixCounter":1, "sentPrefixCounter":2},
      "ipv6Unicast":{"commAttriSentToNbr":"extendedAndStandard", "acceptedPrefixCounter":4, "sentPrefixCounter":0}
    },
    "connectionsEstablished":1, "lastResetDueTo":"Waiting for peer OPEN", "lastResetCode":32
  },
  "192.0.2.98":{
    "remoteAs":65098, "adminShutDown":true, "bgpState":"Idle",
    "addressFamilyInfo":{}, "lastResetDueTo":"Admin. shutdown"
  },
  "192.0.2.99":{
    "remoteAs":65099, "bgpState":"Active",
    "addressFamilyInfo":{"ipv4Unicast":{"acceptedPrefixCounter":0}}, "lastResetDueTo":"No path to specified Neighbor"
  },
  "eth1":{"remoteAs":0, "bgpState":"Idle", "addressFamilyInfo":{}}
}
}`,
	} {
		fake.ShowOutputs["bgp vrf all neighbors json"] = answer
		got, err := c.ShowBGPNeighbors(context.Background())
		if err != nil {
			t.Fatalf("%s: %v", release, err)
		}
		none := []vyos.BGPNeighborFamily{}
		want := []vyos.BGPNeighbor{
			{Name: "192.0.2.2", RemoteAS: 65002, State: "Established", UpFor: "00:01:38", Families: []vyos.BGPNeighborFamily{
				{Name: "ipv4Unicast", Received: 1, Sent: ptr(2)},
				{Name: "ipv6Unicast", Received: 4, Sent: ptr(0)},
			}},
			{Name: "192.0.2.98", RemoteAS: 65098, State: "Idle", ShutDown: true, Families: none},
			{Name: "192.0.2.99", RemoteAS: 65099, State: "Active", LastReset: "No path to specified Neighbor", Families: none},
			{Name: "eth1", State: "Idle", Families: none},
		}
		if release == "rolling" {
			want = append(want, vyos.BGPNeighbor{VRF: "red", Name: "192.0.2.2", RemoteAS: 65001, State: "Connect", Families: none})
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("%s:\n got %+v\nwant %+v", release, got, want)
		}
	}

	fake.ShowOutputs["bgp vrf all neighbors json"] = "{}\n"
	if got, err := c.ShowBGPNeighbors(context.Background()); err != nil || got == nil || len(got) != 0 {
		t.Errorf("without BGP = %v, %v, want an empty list", got, err)
	}
	for _, text := range []string{"", "bgpd is not running\n", `{"default": {"192.0.2.2": 1}}`} {
		fake.ShowOutputs["bgp vrf all neighbors json"] = text
		if got, err := c.ShowBGPNeighbors(context.Background()); err == nil {
			t.Errorf("%q = %v, want an error", text, got)
		}
	}
}

func TestShowOSPFNeighbors(t *testing.T) {
	fake, c := newNeighborClient(t)
	fake.ShowOutputs["ip ospf neighbor json"] = `{
  "neighbors":{
    "192.0.2.3":[
      {"nbrState":"2-Way\/DROther", "converged":"2-Way", "role":"DROther", "upTimeInMsec":93784000, "ifaceName":"eth1:192.0.2.1"},
      {"nbrState":"Full\/-", "converged":"Full", "role":"DROther", "upTimeInMsec":0, "ifaceName":"eth2.10:198.51.100.1"}
    ],
    "192.0.2.2":[
      {"nbrState":"Full\/Backup", "nbrPriority":1, "converged":"Full", "role":"Backup", "upTimeInMsec":55218,
       "routerDeadIntervalTimerDueMsec":39784, "upTime":"55.218s", "ifaceAddress":"192.0.2.2", "ifaceName":"eth1:192.0.2.1"}
    ],
    "neighbor":[
      {"nbrState":"Attempt\/DROther", "converged":"Attempt", "role":"DROther", "deadTimeMsecs":"inactive",
       "routerDeadIntervalTimerDueMsec":"inactive", "ifaceName":"eth3:203.0.113.1"}
    ]
  }
}`
	got, err := c.ShowOSPFNeighbors(context.Background(), "")
	if err != nil {
		t.Fatal(err)
	}
	want := []vyos.OSPFNeighbor{
		{RouterID: "192.0.2.2", Interface: "eth1", State: "Full", Role: "BDR", StateFor: "00:00:55"},
		{RouterID: "192.0.2.3", Interface: "eth1", State: "2-Way", Role: "DROther", StateFor: "1d02:03:04"},
		{RouterID: "192.0.2.3", Interface: "eth2.10", State: "Full", StateFor: "00:00:00"},
		{Interface: "eth3", State: "Attempt", Role: "DROther"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("\n got %+v\nwant %+v", got, want)
	}

	fake.ShowOutputs["ip ospf neighbor json"] = "{\n  \"neighbors\":{\n  }\n}\n"
	if got, err := c.ShowOSPFNeighbors(context.Background(), ""); err != nil || got == nil || len(got) != 0 {
		t.Errorf("without neighbors = %v, %v, want an empty list", got, err)
	}
	fake.ShowOutputs["ip ospf neighbor json"] = "{\n}\n"
	if _, err := c.ShowOSPFNeighbors(context.Background(), ""); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("without OSPF: err = %v, want ErrNotConfigured", err)
	}
	for _, text := range []string{"", "ospfd is not running\n"} {
		fake.ShowOutputs["ip ospf neighbor json"] = text
		if got, err := c.ShowOSPFNeighbors(context.Background(), ""); err == nil || errors.Is(err, vyos.ErrNotConfigured) {
			t.Errorf("%q = %v, %v, want another error", text, got, err)
		}
	}
}

func TestShowOSPFv3Neighbors(t *testing.T) {
	fake, c := newNeighborClient(t)
	const header = "Neighbor ID     Pri    DeadTime    State/IfState         Duration I/F[State]\n"
	fake.ShowOutputs["ipv6 ospfv3 neighbor"] = header +
		"192.0.2.2         1    00:00:39     Full/DR              00:00:55 eth1[DROther]\n" +
		"192.0.2.3         1    00:00:31   Twoway/DROther       1d02:03:04 eth1[DROther]\n" +
		"192.0.2.4         1    00:00:38 ExChange/PointToPoint    00:00:03 eth2.10[PointToPoint]\n\n"
	got, err := c.ShowOSPFv3Neighbors(context.Background(), "")
	if err != nil {
		t.Fatal(err)
	}
	want := []vyos.OSPFNeighbor{
		{RouterID: "192.0.2.2", Interface: "eth1", State: "Full", Role: "DR", StateFor: "00:00:55"},
		{RouterID: "192.0.2.3", Interface: "eth1", State: "2-Way", Role: "DROther", StateFor: "1d02:03:04"},
		{RouterID: "192.0.2.4", Interface: "eth2.10", State: "Exchange", StateFor: "00:00:03"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("\n got %+v\nwant %+v", got, want)
	}

	fake.ShowOutputs["ipv6 ospfv3 neighbor"] = header
	if got, err := c.ShowOSPFv3Neighbors(context.Background(), ""); err != nil || got == nil || len(got) != 0 {
		t.Errorf("without neighbors = %v, %v, want an empty list", got, err)
	}
	fake.ShowOutputs["ipv6 ospfv3 neighbor"] = "% OSPFv3 instance not found\n"
	if _, err := c.ShowOSPFv3Neighbors(context.Background(), ""); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("without OSPFv3: err = %v, want ErrNotConfigured", err)
	}
	for _, text := range []string{"", "ospf6d is not running\n", header + "192.0.2.2 1 Full/DR eth1[BDR]\n"} {
		fake.ShowOutputs["ipv6 ospfv3 neighbor"] = text
		if got, err := c.ShowOSPFv3Neighbors(context.Background(), ""); err == nil || errors.Is(err, vyos.ErrNotConfigured) {
			t.Errorf("%q = %v, %v, want another error", text, got, err)
		}
	}
}

func TestShowOSPFNeighbors_VRF(t *testing.T) {
	fake, c := newNeighborClient(t)
	fake.ShowOutputs["ip ospf vrf red neighbor json"] = `{"red": {"vrfName": "red", "vrfId": 5, "neighbors": {
		"192.0.2.2": [{"nbrState": "Full/DR", "upTimeInMsec": 55218, "ifaceName": "eth1:192.0.2.1"}]
	}}}`
	fake.ShowOutputs["ipv6 ospfv3 vrf red neighbor"] = "Neighbor ID     Pri    DeadTime    State/IfState         Duration I/F[State]\n" +
		"192.0.2.2         1    00:00:39     Full/DR              00:00:55 eth1[BDR]\n"
	fake.ShowOutputs["ip ospf vrf blue neighbor json"] = "{\n}\n"
	fake.ShowOutputs["ipv6 ospfv3 vrf blue neighbor"] = "% OSPFv3 instance not found\n"

	want := []vyos.OSPFNeighbor{{RouterID: "192.0.2.2", Interface: "eth1", State: "Full", Role: "DR", StateFor: "00:00:55"}}
	for name, show := range map[string]func(context.Context, string) ([]vyos.OSPFNeighbor, error){
		"OSPF": c.ShowOSPFNeighbors, "OSPFv3": c.ShowOSPFv3Neighbors,
	} {
		if got, err := show(context.Background(), "red"); err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, want)
		}
		if _, err := show(context.Background(), "blue"); !errors.Is(err, vyos.ErrNotConfigured) {
			t.Errorf("a VRF without %s: err = %v, want ErrNotConfigured", name, err)
		}
		if _, err := show(context.Background(), "red json"); err == nil {
			t.Errorf("%s took an invalid VRF name", name)
		}
	}
}
