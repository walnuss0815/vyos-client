package vyos_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"runtime"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// routesFlatArrayFixture models the shape route.py's own --raw mode
// produces (vyos-1x/src/op_mode/route.py): a flat JSON array of route
// entries, snake_case keys (vyos.opmode.run decamelizes/normalizes
// field names before printing).
const routesFlatArrayFixture = `[
  {
    "prefix": "0.0.0.0/0",
    "protocol": "static",
    "selected": true,
    "distance": 1,
    "metric": 0,
    "uptime": "1d02h34m",
    "nexthops": [
      {"ip": "203.0.113.1", "interface_name": "eth0", "active": true}
    ]
  },
  {
    "prefix": "192.168.1.0/24",
    "protocol": "connected",
    "selected": true,
    "distance": 0,
    "metric": 0,
    "nexthops": [
      {"interface_name": "eth1", "active": true, "directly_connected": true}
    ]
  }
]`

// routesMapFixture models FRR's native "show ip route json" shape
// (prefix -> [entries], camelCase), for the case route.py's flat-array
// shape doesn't apply and "show ip route json" is instead a more
// direct vtysh passthrough.
const routesMapFixture = `{
  "0.0.0.0/0": [
    {
      "prefix": "0.0.0.0/0",
      "protocol": "static",
      "selected": true,
      "distance": 1,
      "metric": 0,
      "nexthops": [
        {"ip": "203.0.113.1", "interfaceName": "eth0", "active": true}
      ]
    }
  ],
  "192.168.1.0/24": [
    {
      "protocol": "connected",
      "selected": true,
      "distance": 0,
      "metric": 0,
      "nexthops": [
        {"interfaceName": "eth1", "active": true, "directlyConnected": true}
      ]
    }
  ]
}`

func TestShowRoutes_FlatArrayShape(t *testing.T) {
	fake := testutil.New("test-key")
	defer fake.Close()
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	fake.ShowOutputs["ip route json"] = routesFlatArrayFixture

	got, err := c.ShowRoutes(context.Background(), vyos.RouteFamilyIPv4, "")
	if err != nil {
		t.Fatalf("ShowRoutes: %v", err)
	}
	assertParsedRoutes(t, got)
}

func TestShowRoutes_MapShape(t *testing.T) {
	fake := testutil.New("test-key")
	defer fake.Close()
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	fake.ShowOutputs["ip route json"] = routesMapFixture

	got, err := c.ShowRoutes(context.Background(), vyos.RouteFamilyIPv4, "")
	if err != nil {
		t.Fatalf("ShowRoutes: %v", err)
	}
	// The connected entry in this fixture deliberately omits its own
	// "prefix" field (FRR's native shape doesn't always repeat it
	// inside the entry when it's already the map key) - Prefix must be
	// filled in from the map key in that case.
	assertParsedRoutes(t, got)
}

func assertParsedRoutes(t *testing.T, got []vyos.Route) {
	t.Helper()
	if len(got) != 2 {
		t.Fatalf("len(got) = %d, want 2", len(got))
	}
	byPrefix := map[string]vyos.Route{}
	for _, r := range got {
		byPrefix[r.Prefix] = r
	}

	def, ok := byPrefix["0.0.0.0/0"]
	if !ok {
		t.Fatal("missing default route 0.0.0.0/0")
	}
	if def.Protocol != "static" || def.Distance != 1 {
		t.Errorf("default route = %+v, want protocol=static distance=1", def)
	}
	if len(def.Nexthops) != 1 || def.Nexthops[0].InterfaceName != "eth0" || def.Nexthops[0].IP != "203.0.113.1" {
		t.Errorf("default route nexthops = %+v", def.Nexthops)
	}

	conn, ok := byPrefix["192.168.1.0/24"]
	if !ok {
		t.Fatal("missing connected route 192.168.1.0/24")
	}
	if conn.Protocol != "connected" {
		t.Errorf("connected route protocol = %q, want connected", conn.Protocol)
	}
	if len(conn.Nexthops) != 1 || !conn.Nexthops[0].DirectlyConnected || conn.Nexthops[0].InterfaceName != "eth1" {
		t.Errorf("connected route nexthops = %+v", conn.Nexthops)
	}
}

func TestShowRoutes_IPv6UsesIPv6Path(t *testing.T) {
	fake := testutil.New("test-key")
	defer fake.Close()
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	fake.ShowOutputs["ipv6 route json"] = `[{"prefix": "::/0", "protocol": "static", "distance": 1, "metric": 0, "nexthops": [{"ip": "2001:db8::1", "interface_name": "eth0", "active": true}]}]`

	got, err := c.ShowRoutes(context.Background(), vyos.RouteFamilyIPv6, "")
	if err != nil {
		t.Fatalf("ShowRoutes: %v", err)
	}
	if len(got) != 1 || got[0].Prefix != "::/0" {
		t.Errorf("got = %+v, want a single ::/0 route", got)
	}
}

func TestShowRoutes_VRF(t *testing.T) {
	fake := testutil.New("test-key")
	defer fake.Close()
	c := newTestClient(t, fake)
	fake.ShowOutputs["ip route vrf RED json"] = `{"198.51.100.0/24":[{"protocol":"static","selected":true,"vrfName":"RED","distance":1,"nexthops":[]}]}`
	fake.ShowOutputs["ipv6 route vrf RED json"] = "{\n}\n"
	fake.ShowOutputs["ip route vrf GONE json"] = "% VRF GONE not found\n"

	ctx := context.Background()
	if got, err := c.ShowRoutes(ctx, vyos.RouteFamilyIPv4, "RED"); err != nil || len(got) != 1 || got[0].Prefix != "198.51.100.0/24" {
		t.Errorf("IPv4 = %+v, %v", got, err)
	}
	if got, err := c.ShowRoutes(ctx, vyos.RouteFamilyIPv6, "RED"); err != nil || got == nil || len(got) != 0 {
		t.Errorf("IPv6 = %+v, %v, want an empty list", got, err)
	}
	for _, vrf := range []string{"GONE", "a b", "-c", "red;id", "$(id)", "a/b", "sixteencharacter", "red\n"} {
		if got, err := c.ShowRoutes(ctx, vyos.RouteFamilyIPv4, vrf); err == nil {
			t.Errorf("%q = %+v, want an error", vrf, got)
		}
	}
}

func TestShowKernelRoutes(t *testing.T) {
	fake, c := newNeighborClient(t)
	legend := `Codes: K - kernel route, C - connected, L - local, S - static,
       > - selected route, * - FIB route, q - queued, r - rejected, b - backup

`
	fake.ShowOutputs["ip route kernel"] = legend + `IPv4 unicast VRF default:
K * 0.0.0.0/0 [0/2] via 198.51.100.1, veth72 onlink, weight 1, 00:00:11
K>* 0.0.0.0/0 [0/1] via 192.0.2.1, veth71, weight 1, 00:00:14
K   203.0.113.0/24 [0/1] via 192.0.2.1, veth73 inactive, weight 1, 00:00:18
K * 10.0.2.0/24 [0/0] is directly connected, eth0, weight 1, 00:00:27
`
	fake.ShowOutputs["ip route vrf red kernel"] = legend + `VRF red:
K>* 0.0.0.0/0 [0/5] via 192.0.2.2, veth81, weight 1, 00:00:08
`

	for vrf, want := range map[string][]vyos.KernelRoute{
		"": {
			{Prefix: "0.0.0.0/0", Gateway: "198.51.100.1", Interface: "veth72", Metric: 2},
			{Prefix: "0.0.0.0/0", Gateway: "192.0.2.1", Interface: "veth71", Metric: 1, Selected: true},
		},
		"red":  {{Prefix: "0.0.0.0/0", Gateway: "192.0.2.2", Interface: "veth81", Metric: 5, Selected: true}},
		"blue": {},
	} {
		got, err := c.ShowKernelRoutes(context.Background(), vrf)
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("VRF %q: got %+v, %v, want %+v", vrf, got, err, want)
		}
	}
	if _, err := c.ShowKernelRoutes(context.Background(), "a b"); err == nil {
		t.Error("accepts an invalid name of a VRF")
	}
}

// A router with a full BGP table has 50,000 routes or more. The text of them
// must not be held in memory several times over while it is read.
func TestShowRoutes_BigTableNeedsLittleMemory(t *testing.T) {
	const routes = 20000
	var text strings.Builder
	text.WriteString("{")
	for i := 0; i < routes; i++ {
		prefix := fmt.Sprintf("10.%d.%d.0/24", i/256, i%256)
		if i > 0 {
			text.WriteString(",")
		}
		fmt.Fprintf(&text, `%q:[{"prefix":%q,"prefixLen":24,"protocol":"bgp","vrfId":0,"vrfName":"default","selected":true,"destSelected":true,"distance":20,"metric":0,"installed":true,"table":254,"internalStatus":16,"internalFlags":8,"internalNextHopNum":1,"internalNextHopActiveNum":1,"nexthopGroupId":123,"installedNexthopGroupId":123,"uptime":"01w2d03h","nexthops":[{"flags":3,"fib":true,"ip":"192.0.2.1","afi":"ipv4","interfaceIndex":2,"interfaceName":"eth0","active":true,"weight":1}]}]`, prefix, prefix)
	}
	text.WriteString("}")
	quoted, _ := json.Marshal(text.String())
	size := text.Len()
	text.Reset()
	body := append(append([]byte(`{"success": true, "data": `), quoted...), `, "error": null}`...)

	c := newRawClient(t, func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write(body)
	})

	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	got, err := c.ShowRoutes(context.Background(), vyos.RouteFamilyIPv4, "")
	runtime.ReadMemStats(&after)
	if err != nil || len(got) != routes {
		t.Fatalf("ShowRoutes = %d routes, %v", len(got), err)
	}
	for _, r := range got {
		if r.Prefix == "10.0.100.0/24" && (r.Protocol != "bgp" || len(r.Nexthops) != 1 || r.Nexthops[0].InterfaceName != "eth0") {
			t.Errorf("route = %+v", r)
		}
	}
	// Reading the whole text into a string, copying it for the decoder and
	// decoding it into a map needed nine times its size. A stream needs two, and
	// five with the race detector.
	if allocated := after.TotalAlloc - before.TotalAlloc; allocated > uint64(6*size) {
		t.Errorf("reading %d bytes of routes allocated %d bytes, want at most %d", size, allocated, 6*size)
	}
}

func TestShowRoutes_Answers(t *testing.T) {
	for name, tc := range map[string]struct {
		status  int
		body    string
		want    int
		wantErr string
	}{
		"with spaces":              {200, `{"success": true, "data": "[{\"prefix\": \"10.0.0.0/8\"}]", "error": null}`, 1, ""},
		"without spaces":           {200, `{"success":true,"data":"{\"10.0.0.0/8\":[{\"protocol\":\"bgp\"},{\"protocol\":\"ospf\"}]}","error":null}`, 2, ""},
		"data before":              {200, `{"data": "[{\"prefix\": \"10.0.0.0/8\"}]", "success": true, "error": null}`, 1, ""},
		"no routes":                {200, `{"success": true, "data": "{}\n", "error": null}`, 0, ""},
		"error of VyOS":            {400, `{"success": false, "data": null, "error": "no such VRF"}`, 0, "no such VRF"},
		"error with a 200":         {200, `{"success": false, "data": null, "error": "no such VRF"}`, 0, "no such VRF"},
		"text, not JSON":           {200, `{"success": true, "data": "% VRF GONE not found\n", "error": null}`, 0, "decoding ip routes"},
		"cut off in a text":        {200, `{"success": true, "data": "[{\"prefix\": \"10.0.0.0/8\"}, {\"pre`, 0, "unexpected EOF"},
		"cut off after the routes": {200, `{"success": true, "data": "[]`, 0, "unexpected EOF"},
		"cut off after":            {200, `{"success": true, "data": "[{\"prefix\": \"10.0.0.0/8\"}`, 0, "unexpected EOF"},
		"not an envelope":          {502, `<html>Bad gateway</html>`, 0, "malformed response"},
	} {
		t.Run(name, func(t *testing.T) {
			c := newRawClient(t, func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			})
			got, err := c.ShowRoutes(context.Background(), vyos.RouteFamilyIPv4, "")
			if tc.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
					t.Errorf("= %+v, %v, want an error with %q", got, err, tc.wantErr)
				}
				return
			}
			if err != nil || got == nil || len(got) != tc.want {
				t.Errorf("= %+v, %v, want %d routes", got, err, tc.want)
			}
		})
	}
}

// newRawClient is a client of a server that says exactly what handler writes,
// instead of the fake of VyOS, which would count its own copies of the text.
func newRawClient(t *testing.T, handler http.HandlerFunc) *vyos.Client {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	return c
}
