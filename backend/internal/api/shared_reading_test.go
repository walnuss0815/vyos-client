package api_test

import (
	"encoding/json"
	"net/http"
	"sync"
	"testing"
	"time"
)

func TestInterfaces_TabsShareAReading(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	setName := func(name string) {
		e.fakeVyOS.ShowOutputs["interfaces kernel json"] = `[{"ifname": "` + name + `", "mtu": 1500}]`
	}
	read := func(query string) (name string, measuredAt int64) {
		t.Helper()
		resp := e.doJSON(t, http.MethodGet, "/api/interfaces"+query, nil)
		defer func() { _ = resp.Body.Close() }()
		var out struct {
			Interfaces []struct{ Name string }
			MeasuredAt int64
		}
		if err := json.NewDecoder(resp.Body).Decode(&out); err != nil || len(out.Interfaces) != 1 {
			t.Fatalf("status %d, %+v, %v", resp.StatusCode, out, err)
		}
		return out.Interfaces[0].Name, out.MeasuredAt
	}
	expect := func(query, want string) int64 {
		t.Helper()
		name, at := read(query)
		if name != want {
			t.Errorf("interfaces%s = %s, want %s", query, name, want)
		}
		return at
	}

	setName("eth0")
	first := expect("?maxAge=9500", "eth0")
	setName("eth1")
	if again := expect("?maxAge=9500", "eth0"); again != first {
		t.Errorf("the same reading is from %d and %d", first, again)
	}
	time.Sleep(20 * time.Millisecond)
	expect("?maxAge=10", "eth1")
	setName("eth2")
	expect("?maxAge=nonsense", "eth2")
	setName("eth3")
	expect("", "eth3")

	// A change shows at once, however old a reading may be.
	setName("eth4")
	_ = e.doJSON(t, http.MethodPost, "/api/config/commit", map[string]any{
		"ops": []map[string]any{{"op": "set", "path": []string{"system", "host-name"}, "value": "r1"}},
	}).Body.Close()
	expect("?maxAge=9500", "eth4")
}

func TestSystemResources_TabsAskingAtOnceShareAReading(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.ShowOutputs["system uptime"] = "Uptime: 5m 12s\n\nLoad averages:\n1  minute:   0.0%\n5  minutes:  0.0%\n15 minutes:  0.0%"
	e.fakeVyOS.ShowOutputs["system cpu"] = "CPU socket: 0\nModel:            Test CPU\nCores:            2"
	e.fakeVyOS.ShowOutputs["system memory"] = "Total: 1.00 GB\nFree:  0.50 GB\nUsed:  0.50 GB"
	e.fakeVyOS.ShowOutputs["system storage"] = "Storage statistics are not available\n"

	var wg sync.WaitGroup
	times := make([]int64, 5)
	for i := range times {
		wg.Go(func() {
			resp := e.doJSON(t, http.MethodGet, "/api/system/resources?maxAge=9500", nil)
			defer func() { _ = resp.Body.Close() }()
			var out struct{ MeasuredAt int64 }
			if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
				t.Errorf("decode: %v", err)
			}
			times[i] = out.MeasuredAt
		})
	}
	wg.Wait()
	for _, at := range times {
		if at == 0 || at != times[0] {
			t.Fatalf("readings from %v, want a single one", times)
		}
	}
}

func TestRoutes_TabsShareAReadingOfAVRF(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	setPrefix := func(key, prefix string) {
		e.fakeVyOS.ShowOutputs[key] = `[{"prefix": "` + prefix + `", "protocol": "static"}]`
	}
	expect := func(query, want string) {
		t.Helper()
		resp := e.doJSON(t, http.MethodGet, "/api/routes"+query, nil)
		defer func() { _ = resp.Body.Close() }()
		var out struct{ IPv4, IPv6 []struct{ Prefix string } }
		if err := json.NewDecoder(resp.Body).Decode(&out); err != nil || len(out.IPv4) != 1 || len(out.IPv6) != 1 {
			t.Fatalf("status %d, %+v, %v", resp.StatusCode, out, err)
		}
		if got := out.IPv4[0].Prefix; got != want {
			t.Errorf("routes%s = %s, want %s", query, got, want)
		}
	}
	setPrefix("ipv6 route json", "::/0")
	setPrefix("ipv6 route vrf red json", "::/0")

	setPrefix("ip route json", "10.0.0.0/8")
	setPrefix("ip route vrf red json", "10.1.0.0/16")
	expect("?maxAge=9500", "10.0.0.0/8")
	setPrefix("ip route json", "10.2.0.0/16")
	expect("?maxAge=9500", "10.0.0.0/8")
	// Each VRF has its own.
	expect("?vrf=red&maxAge=9500", "10.1.0.0/16")
	setPrefix("ip route vrf red json", "10.3.0.0/16")
	expect("?vrf=red&maxAge=9500", "10.1.0.0/16")
	expect("?maxAge=9500", "10.0.0.0/8")
	// Without maxAge it is always a new one.
	expect("", "10.2.0.0/16")

	// A change shows at once, however old a reading may be.
	setPrefix("ip route json", "10.4.0.0/16")
	_ = e.doJSON(t, http.MethodPost, "/api/config/commit", map[string]any{
		"ops": []map[string]any{{"op": "set", "path": []string{"system", "host-name"}, "value": "r1"}},
	}).Body.Close()
	expect("?maxAge=9500", "10.4.0.0/16")
}
