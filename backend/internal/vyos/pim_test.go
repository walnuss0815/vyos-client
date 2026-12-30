package vyos_test

import (
	"context"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowPIM(t *testing.T) {
	fake, c := newNeighborClient(t)
	check := func(ipv6 bool, want *vyos.PIMStatus) {
		t.Helper()
		if got, err := c.ShowPIM(context.Background(), ipv6); err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("got %+v, %v, want %+v", got, err, want)
		}
	}

	fake.ShowOutputs["ip pim neighbor"] = "pimd is not running\n"
	check(false, &vyos.PIMStatus{Neighbors: []vyos.PIMNeighbor{}, RendezvousPoints: []vyos.RendezvousPoint{}, Groups: []vyos.MulticastGroup{}})

	fake.ShowOutputs["ip pim neighbor"] = ` Interface  Neighbor     Uptime    Holdtime  DR Pri  
 veth81     198.18.81.2  00:04:37  00:01:37  1       

`
	fake.ShowOutputs["ip pim rp-info"] = ` RP address   group/prefix-list  OIF        I am RP  Source  Group-Type  
 198.18.81.1  239.0.0.0/8        veth81     yes      Static  ASM         
 192.0.2.9    238.0.0.0/8        Unknown    no       BSR     ASM         

`
	fake.ShowOutputs["ip igmp groups"] = `Total IGMP groups: 4
Watermark warn limit(Not Set): 0
Interface        Group           Mode Timer    Srcs V Uptime
veth83           239.1.1.1       EXCL 00:04:03    1 3 00:00:17
veth83           239.4.4.4       INCL --:--:--    0 3 00:01:19
veth83           232.1.1.1       INCL --:--:--    1 3 00:00:17
veth83           224.0.1.40      EXCL 00:04:04    1 3 00:00:15
`
	check(false, &vyos.PIMStatus{
		Running:   true,
		Neighbors: []vyos.PIMNeighbor{{Address: "198.18.81.2", Interface: "veth81", Uptime: "00:04:37"}},
		RendezvousPoints: []vyos.RendezvousPoint{
			{Address: "198.18.81.1", Groups: "239.0.0.0/8", Interface: "veth81", Self: true},
			{Address: "192.0.2.9", Groups: "238.0.0.0/8", Learned: true},
		},
		Groups: []vyos.MulticastGroup{{Interface: "veth83", Address: "239.1.1.1"}, {Interface: "veth83", Address: "232.1.1.1"}},
	})

	fake.ShowOutputs["ipv6 pim neighbor"] = ` Interface  Neighbor                   Uptime    Holdtime  DR Pri  
 veth81     fe80::6c93:45ff:fe74:8f09  00:04:37  00:01:37  1       
`
	fake.ShowOutputs["ipv6 pim rp-info"] = " RP address  group/prefix-list  OIF  I am RP  Source  Group-Type  \n\n"
	fake.ShowOutputs["ipv6 mld groups"] = `Total MLD groups: 0
Watermark warn limit(Not Set): 0
 Interface  Group            Version  Uptime        
 veth81     ff02::1:ff00:0   2        00:04:40.076  
 veth81     ff05::2          2        00:02:44.633  
 veth83     ff15::1          2        00:00:44.040  
`
	check(true, &vyos.PIMStatus{
		Running:          true,
		Neighbors:        []vyos.PIMNeighbor{{Address: "fe80::6c93:45ff:fe74:8f09", Interface: "veth81", Uptime: "00:04:37"}},
		RendezvousPoints: []vyos.RendezvousPoint{},
		Groups:           []vyos.MulticastGroup{{Interface: "veth83", Address: "ff15::1"}},
	})

	for _, command := range []string{"ipv6 pim neighbor", "ipv6 pim rp-info", "ipv6 mld groups"} {
		answer := fake.ShowOutputs[command]
		for _, unknown := range []string{"something else\n", answer + "x\n"} {
			fake.ShowOutputs[command] = unknown
			if got, err := c.ShowPIM(context.Background(), true); err == nil {
				t.Errorf("%s: %q: %+v", command, unknown, got)
			}
		}
		fake.ShowOutputs[command] = answer
	}
}
