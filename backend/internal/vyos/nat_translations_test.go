package vyos_test

import (
	"context"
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
			Sent: traffic(3, 180), Received: traffic(0, 0), Mark: "255", Zone: "100",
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
	got, err := c.ShowNATTranslations(context.Background())
	if err != nil || !got.ListsTraffic || !reflect.DeepEqual(got.Translations, want) {
		t.Errorf("translations = %+v, %v, want %+v and that it lists traffic", got, err, want)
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
	want := &vyos.NATTranslations{Translations: []vyos.NATTranslation{{
		AddressConnection: vyos.AddressConnection{
			Protocol: "tcp", State: "ESTABLISHED", Source: "192.0.2.10:51544", Destination: "198.51.100.7:443",
			TranslatedSource: "203.0.113.1:51544",
		},
		ExpiresSeconds: &seconds,
	}}}
	got, err := c.ShowNATTranslations(context.Background())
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
		got, err := c.ShowNATTranslations(context.Background())
		if err != nil || got.Translations == nil || len(got.Translations) != 0 {
			t.Errorf("%s = %+v, %v, want an empty list", name, got, err)
		}
	}
	for _, text := range []string{"", "something new", "Original src    Original dst\n--------------  --------------\n192.0.2.2       192.0.2.1\n"} {
		fake.ShowOutputs[path] = text
		if got, err := c.ShowNATTranslations(context.Background()); err == nil {
			t.Errorf("%q = %+v, want an error", text, got)
		}
	}
	// Errors are logged, the addresses must not be.
	fake.ShowErrors[path] = "Traceback (most recent call last):\nValueError: 192.0.2.10:51544"
	if _, err := c.ShowNATTranslations(context.Background()); err == nil || strings.Contains(err.Error(), "192.0.2") {
		t.Errorf("a failure = %v, want an error without addresses", err)
	}
}
