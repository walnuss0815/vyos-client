package vyos_test

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"reflect"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func newDiagnosticsClient(t *testing.T) (*testutil.FakeVyOS, *vyos.Client) {
	t.Helper()
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	return fake, newTestClient(t, fake)
}

func TestIsDiagnosticsTarget(t *testing.T) {
	for _, target := range []string{
		"192.0.2.1", "2001:db8::1", "::ffff:192.0.2.1", "example.com", "example.com.", "nas", "a-b.example", "_dns.example.com", "xn--bcher-kva.example",
	} {
		if !vyos.IsDiagnosticsTarget(target) {
			t.Errorf("%q is refused", target)
		}
	}
	for _, target := range []string{
		"", " ", "-c", "--help", "a.-b", "a b", "a\n", "a;b", "$(id)", "a|b", "`id`", "a/b", "a'b", "a..b", ".a", "a-",
		"fe80::1%eth0", "fe80::1%;id", "192.0.2.0/24", "192.0.2.1:80", "bücher.example", strings.Repeat("a.", 127),
	} {
		if vyos.IsDiagnosticsTarget(target) {
			t.Errorf("%q is accepted", target)
		}
	}
}

func TestPing(t *testing.T) {
	fake, c := newDiagnosticsClient(t)
	ctx := context.Background()

	if _, err := c.Ping(ctx, "192.0.2.1", 3); !errors.Is(err, vyos.ErrPingUnavailable) {
		t.Errorf("without the endpoint: %v", err)
	}

	const text = "PING 192.0.2.1 (192.0.2.1) 56(84) bytes of data.\n\n--- 192.0.2.1 ping statistics ---\n3 packets transmitted, 0 received, 100% packet loss, time 2038ms\n\n"
	var sent string
	fake.Ping = func(host string, count int) (string, string) {
		sent = fmt.Sprint(host, " ", count)
		return text, ""
	}
	if got, err := c.Ping(ctx, "192.0.2.1", 3); err != nil || got != text || sent != "192.0.2.1 3" {
		t.Errorf("got %q, %v, sent %q", got, err, sent)
	}

	fake.Ping = func(string, int) (string, string) { return "ping: Unknown host: nas.invalid\n", "" }
	if _, err := c.Ping(ctx, "nas.invalid", 3); !errors.Is(err, vyos.ErrUnknownHost) {
		t.Errorf("unknown host: %v", err)
	}
	for _, answer := range [][2]string{{"", ""}, {"Traceback (most recent call last):\n nas.example", ""}, {"", "Traceback: nas.example"}} {
		fake.Ping = func(string, int) (string, string) { return answer[0], answer[1] }
		if _, err := c.Ping(ctx, "nas.example", 3); err == nil || strings.Contains(err.Error(), "nas.example") {
			t.Errorf("%q: error = %v, want one without the target", answer, err)
		}
	}
}

const oneHop = `{'report': {'mtr': {'src': 'vyos', 'dst': '10.0.2.2', 'tos': 0, 'tests': 1, 'psize': '64', 'bitpattern': '0x00'}, 'hubs': [%s]}}` + "\n"

func TestTraceroute(t *testing.T) {
	fake, c := newDiagnosticsClient(t)
	ctx := context.Background()
	trace := func(output, errMsg string) ([]vyos.Hop, error) {
		fake.Traceroute = func(string) (string, string) { return output, errMsg }
		return c.Traceroute(ctx, "nas.example")
	}
	hop := func(number int, host, loss, ms string) string {
		return fmt.Sprintf(`{'count': %d, 'host': %s, 'Loss%%': %s, 'Snt': 1, 'Last': %[4]s, 'Avg': %[4]s, 'Best': %[4]s, 'Wrst': 12.5, 'StDev': 0.0}`, number, host, loss, ms)
	}

	got, err := trace(fmt.Sprintf(oneHop, strings.Join([]string{
		hop(1, `'10.0.2.2'`, "0.0", "0.188"),
		hop(2, `'???'`, "100.0", "0.0"),
		hop(3, `"it's \"odd\", {'a': [1]} \\ \xe4\u20ac"`, "0.0", "1e-05"),
	}, ", ")), "")
	want := []vyos.Hop{
		{Number: 1, Host: "10.0.2.2", Milliseconds: new(0.188)},
		{Number: 2},
		{Number: 3, Host: `it's "odd", {'a': [1]} \ ä€`, Milliseconds: new(1e-05)},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v", got, err)
	}

	if got, err := trace(fmt.Sprintf(oneHop, ""), ""); err != nil || got == nil || len(got) != 0 {
		t.Errorf("unreachable = %+v, %v, want an empty list", got, err)
	}
	if _, err := trace("", "Unknown host: nas.example\n"); !errors.Is(err, vyos.ErrUnknownHost) {
		t.Errorf("unknown host: %v", err)
	}
	if _, err := trace("", "Traceback (most recent call last):\nPermissionError: mtr nas.example"); err == nil || strings.Contains(err.Error(), "nas.example") {
		t.Errorf("error = %v, want one without the target", err)
	}

	good := hop(1, `'a'`, "0.0", "1.0")
	for name, out := range map[string]string{
		"empty":              "",
		"text":               "mtr: nas.example failed",
		"traceback":          "Traceback (most recent call last):\n",
		"no report":          "{}",
		"no hubs":            "{'report': {'mtr': {}}}",
		"hubs are no list":   "{'report': {'hubs': 'nas.example'}}",
		"hop without a time": fmt.Sprintf(oneHop, "{'count': 1, 'host': 'a', 'Loss%': 0.0}"),
		"time is text":       fmt.Sprintf(oneHop, hop(1, `'a'`, "0.0", "'1'")),
		"not a number":       fmt.Sprintf(oneHop, hop(1, `'a'`, "0.0", "nan")),
		"an expression":      fmt.Sprintf(oneHop, hop(1, `'a'`, "0.0", "1+1")),
		"a call":             fmt.Sprintf(oneHop, hop(1, `open('nas.example')`, "0.0", "1.0")),
		"unknown escape":     fmt.Sprintf(oneHop, hop(1, `'\q'`, "0.0", "1.0")),
		"open string":        `{'report': {'hubs': ['`,
		"cut code":           `{'report': {'hubs': ['\u12`,
		"cut off":            fmt.Sprintf(oneHop, good)[:200],
		"more behind it":     fmt.Sprintf(oneHop, good) + "nas.example",
		"two values":         fmt.Sprintf(oneHop, good) + "{}",
	} {
		if got, err := trace(out, ""); err == nil || strings.Contains(err.Error(), "nas.example") {
			t.Errorf("%s = %+v, %v, want an error without the text", name, got, err)
		}
	}
}

// From rolling, with other addresses.
const conntrackIPv4 = `Original src        Original dst        Original packets    Original bytes    Reply src           Reply dst          Reply packets    Reply bytes    Protocol    State        Timeout    Mark    Zone
------------------  ------------------  ------------------  ----------------  ------------------  -----------------  ---------------  -------------  ----------  -----------  ---------  ------  ------
192.0.2.50:41000    198.51.100.7:443    0                   0                 198.51.100.7:443    203.0.113.9:41000  0                0              tcp         ESTABLISHED  431999     0
198.51.100.8:5000   203.0.113.9:8443    0                   0                 192.0.2.10:443      198.51.100.8:5000  0                0              tcp         TIME_WAIT    87         0
192.0.2.50          198.51.100.7        0                   0                 198.51.100.7        192.0.2.50         0                0              icmp                     15         0       102
192.0.2.5:53        198.51.100.7:53     0                   0                 198.51.100.7:53     192.0.2.5:53       0                0              udp                      27         0
`

// From 2025.11.
const conntrackIPv6 = `Id          Original src     Original dst    Reply src      Reply dst        Protocol    State     Timeout    Mark    Zone
----------  ---------------  --------------  -------------  ---------------  ----------  --------  ---------  ------  ------
3208785429  fd00:9::1:53380  fd00:9::2:179   fd00:9::2:179  fd00:9::1:53380  tcp         SYN_SENT  94         0
2732174910  fd00:9::1        fd00:9::2:179   fd00:9::2:179  fd00:9::1        icmpv6                24         0
`

func TestShowConnectionsOf(t *testing.T) {
	fake, c := newDiagnosticsClient(t)
	ctx := context.Background()
	fake.ShowOutputs["conntrack table ipv4"] = conntrackIPv4
	fake.ShowOutputs["conntrack table ipv6"] = conntrackIPv6

	web := vyos.AddressConnection{Protocol: "tcp", State: "ESTABLISHED", Source: "192.0.2.50:41000", Destination: "198.51.100.7:443", TranslatedSource: "203.0.113.9:41000"}
	forwarded := vyos.AddressConnection{Protocol: "tcp", State: "TIME_WAIT", Source: "198.51.100.8:5000", Destination: "203.0.113.9:8443", TranslatedDestination: "192.0.2.10:443"}
	ping := vyos.AddressConnection{Protocol: "icmp", Source: "192.0.2.50", Destination: "198.51.100.7"}
	bgp := vyos.AddressConnection{Protocol: "tcp", State: "SYN_SENT", Source: "[fd00:9::1]:53380", Destination: "[fd00:9::2]:179"}
	for name, tc := range map[string]struct {
		address string
		limit   int
		want    vyos.AddressConnections
	}{
		"source":                  {"192.0.2.50", 200, vyos.AddressConnections{Tracked: 4, Total: 2, Connections: []vyos.AddressConnection{web, ping}}},
		"more than the limit":     {"192.0.2.50", 1, vyos.AddressConnections{Tracked: 4, Total: 2, Connections: []vyos.AddressConnection{web}}},
		"behind destination NAT":  {"192.0.2.10", 200, vyos.AddressConnections{Tracked: 4, Total: 1, Connections: []vyos.AddressConnection{forwarded}}},
		"address of the router":   {"203.0.113.9", 200, vyos.AddressConnections{Tracked: 4, Total: 2, Connections: []vyos.AddressConnection{web, forwarded}}},
		"IPv4 in IPv6":            {"::ffff:192.0.2.10", 200, vyos.AddressConnections{Tracked: 4, Total: 1, Connections: []vyos.AddressConnection{forwarded}}},
		"start of another":        {"192.0.2.1", 200, vyos.AddressConnections{Tracked: 4, Connections: []vyos.AddressConnection{}}},
		"IPv6, written otherwise": {"FD00:0009:0::0002", 200, vyos.AddressConnections{Tracked: 2, Total: 1, Connections: []vyos.AddressConnection{bgp}}},
	} {
		if got, err := c.ShowConnectionsOf(ctx, netip.MustParseAddr(tc.address), tc.limit); err != nil || !reflect.DeepEqual(*got, tc.want) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, tc.want)
		}
	}

	fake.ShowOutputs["conntrack table ipv4"] = "Entries not found\n"
	if got, err := c.ShowConnectionsOf(ctx, netip.MustParseAddr("192.0.2.1"), 200); err != nil || got.Tracked != 0 || got.Connections == nil {
		t.Errorf("nothing tracked = %+v, %v", got, err)
	}
	for _, out := range []string{"", "Traceback: 192.0.2.1", strings.Replace(conntrackIPv4, "Reply dst", "Other dst", 1)} {
		fake.ShowOutputs["conntrack table ipv4"] = out
		if got, err := c.ShowConnectionsOf(ctx, netip.MustParseAddr("192.0.2.1"), 200); err == nil || strings.Contains(err.Error(), "192.0.2") {
			t.Errorf("%.20q = %+v, %v, want an error without addresses", out, got, err)
		}
	}
}

const processes = `top - 13:20:04 up 3 min,  1 user,  load average: 0.23, 0.31, 0.15
Tasks: 148 total,   1 running, 147 sleeping,   0 stopped,   0 zombie
MiB Mem :   3928.8 total,   2866.2 free,    906.7 used,    411.4 buff/cache     

    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND
      1 root      20   0  168188  12808   9368 S   0.0   0.3   0:04.42 systemd
     16 root      rt   0       0      0      0 S   0.0   0.0   0:00.00 migrati+
   2830 root      20   0  248412  85764  24528 S   0.0   2.1   0:02.29 vyos-ht+ --password hunter2
   4410 root      20   0    2.4g   1.2g  61200 S   0.0  30.1  93:11.50 suricata
`

func TestShowLargestProcesses(t *testing.T) {
	fake, c := newDiagnosticsClient(t)
	const path = "system processes extensive"
	fake.ShowOutputs[path] = processes
	got, err := c.ShowLargestProcesses(context.Background(), 3)
	want := []vyos.Process{
		{ID: 4410, Name: "suricata", User: "root", MemoryBytes: 1288490188, MemoryPercent: 30.1},
		{ID: 2830, Name: "vyos-ht+", User: "root", MemoryBytes: 85764 * 1024, MemoryPercent: 2.1},
		{ID: 1, Name: "systemd", User: "root", MemoryBytes: 12808 * 1024, MemoryPercent: 0.3},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v", got, err)
	}
	for name, out := range map[string]string{
		"empty":         "",
		"no processes":  processes[:strings.Index(processes, "      1 root")],
		"other columns": strings.Replace(processes, "RES", "RSS", 1),
		"cut line":      processes + "   99 root\n",
	} {
		fake.ShowOutputs[path] = out
		if got, err := c.ShowLargestProcesses(context.Background(), 3); err == nil {
			t.Errorf("%s = %+v, want an error", name, got)
		}
	}
}
