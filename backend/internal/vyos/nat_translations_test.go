package vyos_test

import (
	"context"
	"net/netip"
	"reflect"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const connectionTable = `Original src        Original dst      Original packets    Original bytes    Reply src         Reply dst           Reply packets    Reply bytes    Protocol    State        Timeout    Mark    Zone
------------------  ----------------  ------------------  ----------------  ----------------  ------------------  ---------------  -------------  ----------  -----------  ---------  ------  ------
192.0.2.10:51544    198.51.100.7:443  12                  1840              198.51.100.7:443  203.0.113.1:51544   9                7210           tcp         ESTABLISHED  431999     0
198.51.100.9:40000  203.0.113.1:443   3                   180               192.0.2.20:8443   198.51.100.9:40000  0                0              tcp         SYN_SENT     n/a        255     100
192.0.2.10:51600    203.0.113.1:443   0                   0                 192.0.2.20:8443   192.0.2.1:51600     0                0              tcp         ESTABLISHED  86390      0
198.51.100.9:5000   203.0.113.1:80    1                   60                203.0.113.1:8080  198.51.100.9:5000   1                40             tcp         TIME_WAIT    100        0
192.0.2.10          198.51.100.7      1                   84                198.51.100.7      203.0.113.1         1                84             icmp                     29         0
192.0.2.10:51700    192.0.2.1:22      5                   300               192.0.2.1:22      192.0.2.10:51700    5                300            tcp         ESTABLISHED  431999     0
192.0.2.10          192.0.2.1         1                   84                192.0.2.1         192.0.2.10          1                84             icmp                     29         0
`

func TestShowNATTranslations(t *testing.T) {
	fake, c := newRuleHitsClient(t)
	seconds := func(n int) *int { return &n }
	traffic := func(packets, bytes int64) *vyos.Traffic { return &vyos.Traffic{Packets: packets, Bytes: bytes} }
	fake.ShowOutputs["conntrack table ipv4"] = connectionTable
	want := []vyos.NATTranslation{
		{
			AddressConnection: vyos.AddressConnection{
				Protocol: "tcp", State: "ESTABLISHED", Source: "192.0.2.10:51544", Destination: "198.51.100.7:443",
				TranslatedSource: "203.0.113.1:51544",
			},
			Sent: traffic(12, 1840), Received: traffic(9, 7210), ExpiresSeconds: seconds(431999),
		},
		// Without an answer yet, so 0 is right.
		{
			AddressConnection: vyos.AddressConnection{
				Protocol: "tcp", State: "SYN_SENT", Source: "198.51.100.9:40000", Destination: "203.0.113.1:443",
				TranslatedDestination: "192.0.2.20:8443",
			},
			Sent: traffic(3, 180), Received: traffic(0, 0),
		},
		// Both ends, and not counted.
		{
			AddressConnection: vyos.AddressConnection{
				Protocol: "tcp", State: "ESTABLISHED", Source: "192.0.2.10:51600", Destination: "203.0.113.1:443",
				TranslatedSource: "192.0.2.1:51600", TranslatedDestination: "192.0.2.20:8443",
			},
			ExpiresSeconds: seconds(86390),
		},
		// Only the port.
		{
			AddressConnection: vyos.AddressConnection{
				Protocol: "tcp", State: "TIME_WAIT", Source: "198.51.100.9:5000", Destination: "203.0.113.1:80",
				TranslatedDestination: "203.0.113.1:8080",
			},
			Sent: traffic(1, 60), Received: traffic(1, 40), ExpiresSeconds: seconds(100),
		},
		{
			AddressConnection: vyos.AddressConnection{
				Protocol: "icmp", Source: "192.0.2.10", Destination: "198.51.100.7",
				TranslatedSource: "203.0.113.1",
			},
			Sent: traffic(1, 84), Received: traffic(1, 84), ExpiresSeconds: seconds(29),
		},
	}
	got, err := c.ShowNATTranslations(context.Background(), vyos.NATFilter{}, 200)
	if err != nil || !reflect.DeepEqual(got, &vyos.NATTranslations{
		Tracked: 7, Total: 5, Translations: want, ListsTraffic: true, CountsTraffic: true,
	}) {
		t.Errorf("translations = %+v, %v, want %+v of 7, with traffic", got, err, want)
	}
}

func TestShowNATTranslations_Filter(t *testing.T) {
	fake, c := newRuleHitsClient(t)
	fake.ShowOutputs["conntrack table ipv4"] = connectionTable
	const (
		outgoing, incoming = "192.0.2.10:51544", "198.51.100.9:40000"
		both, onlyPort     = "192.0.2.10:51600", "198.51.100.9:5000"
		ping               = "192.0.2.10"
	)
	for name, tc := range map[string]struct {
		kind     vyos.NATKind
		address  string
		port     uint16
		protocol string
		want     []string
	}{
		"source NAT":                 {kind: vyos.SourceNAT, want: []string{outgoing, both, ping}},
		"destination NAT":            {kind: vyos.DestinationNAT, want: []string{incoming, both, onlyPort}},
		"source":                     {address: "192.0.2.10", want: []string{outgoing, both, ping}},
		"destination":                {address: "198.51.100.7", want: []string{outgoing, ping}},
		"translated source":          {address: "192.0.2.1", want: []string{both}},
		"translated destination":     {address: "192.0.2.20", want: []string{incoming, both}},
		"IPv4 in IPv6":               {address: "::ffff:192.0.2.20", want: []string{incoming, both}},
		"kind and address":           {kind: vyos.SourceNAT, address: "192.0.2.20", want: []string{both}},
		"source port":                {port: 40000, want: []string{incoming}},
		"destination port":           {port: 443, want: []string{outgoing, incoming, both}},
		"translated port":            {port: 8080, want: []string{onlyPort}},
		"end of another port":        {port: 43, want: []string{}},
		"protocol":                   {protocol: "ICMP", want: []string{ping}},
		"start of a protocol":        {protocol: "tc", want: []string{}},
		"address and port of a peer": {address: "192.0.2.10", port: 443, want: []string{outgoing, both}},
		"everything":                 {kind: vyos.DestinationNAT, address: "192.0.2.10", port: 8443, protocol: "tcp", want: []string{both}},
		"port without the protocol":  {port: 443, protocol: "udp", want: []string{}},
		"start of another":           {address: "192.0.2.2", want: []string{}},
	} {
		filter := vyos.NATFilter{Kind: tc.kind, Port: tc.port, Protocol: tc.protocol}
		if tc.address != "" {
			filter.Address = netip.MustParseAddr(tc.address)
		}
		got, err := c.ShowNATTranslations(context.Background(), filter, 200)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		sources := []string{}
		for _, translation := range got.Translations {
			sources = append(sources, translation.Source)
		}
		// The filter doesn't change what is said about the router.
		if !reflect.DeepEqual(sources, tc.want) || got.Total != len(tc.want) || got.Tracked != 7 || !got.CountsTraffic {
			t.Errorf("%s = %+v, want the sources %v", name, got, tc.want)
		}
	}
}

func TestShowNATTranslations_Limit(t *testing.T) {
	fake, c := newRuleHitsClient(t)
	fake.ShowOutputs["conntrack table ipv4"] = connectionTable
	got, err := c.ShowNATTranslations(context.Background(), vyos.NATFilter{Kind: vyos.DestinationNAT}, 2)
	if err != nil || got.Total != 3 || len(got.Translations) != 2 || got.Translations[1].Source != "192.0.2.10:51600" {
		t.Errorf("translations = %+v, %v, want the first 2 of 3", got, err)
	}
}

// With the columns of 2025.11.
func TestShowNATTranslations_WithoutTraffic(t *testing.T) {
	fake, c := newRuleHitsClient(t)
	fake.ShowOutputs["conntrack table ipv4"] = `Id          Original src      Original dst      Reply src         Reply dst          Protocol    State        Timeout    Mark    Zone
----------  ----------------  ----------------  ----------------  -----------------  ----------  -----------  ---------  ------  ------
3208785429  192.0.2.10:51544  198.51.100.7:443  198.51.100.7:443  203.0.113.1:51544  tcp         ESTABLISHED  431999     0
2732174910  192.0.2.10        192.0.2.1         192.0.2.1         192.0.2.10         icmp                     24         0
`
	seconds := 431999
	want := &vyos.NATTranslations{Tracked: 2, Total: 1, Translations: []vyos.NATTranslation{{
		AddressConnection: vyos.AddressConnection{
			Protocol: "tcp", State: "ESTABLISHED", Source: "192.0.2.10:51544", Destination: "198.51.100.7:443",
			TranslatedSource: "203.0.113.1:51544",
		},
		ExpiresSeconds: &seconds,
	}}}
	got, err := c.ShowNATTranslations(context.Background(), vyos.NATFilter{}, 200)
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("translations = %+v, %v, want %+v", got, err, want)
	}
}

func TestShowNATTranslations_NoneOrUnknown(t *testing.T) {
	fake, c := newRuleHitsClient(t)
	const path = "conntrack table ipv4"
	untranslated := strings.Split(connectionTable, "\n")
	for name, text := range map[string]string{
		"no connections": "Entries not found\n",
		"no translated":  strings.Join(append(untranslated[:2:2], untranslated[7:]...), "\n"),
	} {
		fake.ShowOutputs[path] = text
		got, err := c.ShowNATTranslations(context.Background(), vyos.NATFilter{}, 200)
		if err != nil || got.Translations == nil || len(got.Translations) != 0 {
			t.Errorf("%s = %+v, %v, want an empty list", name, got, err)
		}
	}
	for _, text := range []string{"", "something new", "Original src    Original dst\n--------------  --------------\n192.0.2.2       192.0.2.1\n"} {
		fake.ShowOutputs[path] = text
		if got, err := c.ShowNATTranslations(context.Background(), vyos.NATFilter{}, 200); err == nil {
			t.Errorf("%q = %+v, want an error", text, got)
		}
	}
	// Errors are logged, the addresses must not be.
	fake.ShowErrors[path] = "Traceback (most recent call last):\nValueError: 192.0.2.10:51544"
	if _, err := c.ShowNATTranslations(context.Background(), vyos.NATFilter{}, 200); err == nil || strings.Contains(err.Error(), "192.0.2") {
		t.Errorf("a failure = %v, want an error without addresses", err)
	}
}
