package main

import (
	"context"
	"math"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// valueRange tracks the lowest and highest value seen.
type valueRange struct{ min, max float64 }

func newValueRange() *valueRange { return &valueRange{math.Inf(1), math.Inf(-1)} }

func (r *valueRange) add(v float64) {
	r.min = math.Min(r.min, v)
	r.max = math.Max(r.max, v)
}

// Polls the seeded mock through the real client on a simulated clock.
func TestLiveValues(t *testing.T) {
	var elapsed time.Duration
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return elapsed })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	ctx := context.Background()

	counters := func() map[string]float64 {
		t.Helper()
		interfaces, err := c.ShowInterfaces(ctx)
		if err != nil {
			t.Fatalf("ShowInterfaces: %v", err)
		}
		out := map[string]float64{}
		for _, i := range interfaces {
			if i.RxBytes != nil && i.TxBytes != nil {
				out[i.Name+" rx"] = float64(*i.RxBytes)
				out[i.Name+" tx"] = float64(*i.TxBytes)
			}
		}
		return out
	}

	const (
		step        = 2 * time.Second // the Dashboard's poll interval
		chartWindow = 5 * time.Minute
	)
	// The allowed range over an hour, and the least movement that must
	// be visible within the first chart window.
	tests := map[string]struct{ min, max, spread float64 }{
		"load1":   {10, 45, 20},
		"load5":   {16, 24, 0},
		"load15":  {17, 21, 0},
		"memory":  {31, 37, 3},
		"eth0 rx": {40, 250, 100},
		"eth0 tx": {10, 40, 12},
		"eth1 rx": {10, 41, 12},
		"eth1 tx": {40, 255, 100},
	}
	hour, window := map[string]*valueRange{}, map[string]*valueRange{}
	for name := range tests {
		hour[name], window[name] = newValueRange(), newValueRange()
	}

	previous := counters()
	for elapsed = step; elapsed <= time.Hour; elapsed += step {
		uptime, err := c.ShowUptime(ctx)
		if err != nil {
			t.Fatalf("ShowUptime: %v", err)
		}
		memory, err := c.ShowMemory(ctx)
		if err != nil {
			t.Fatalf("ShowMemory: %v", err)
		}
		// Each size is truncated to whole bytes when parsed.
		if diff := memory.TotalBytes - memory.FreeBytes - memory.UsedBytes; diff < -2 || diff > 2 {
			t.Fatalf("at %v: free + used differs from total by %d bytes: %+v", elapsed, diff, *memory)
		}
		values := map[string]float64{
			"load1":  uptime.Load1,
			"load5":  uptime.Load5,
			"load15": uptime.Load15,
			"memory": 100 * float64(memory.UsedBytes) / float64(memory.TotalBytes),
		}
		current := counters()
		for name, bytes := range current {
			values[name] = (bytes - previous[name]) * 8 / 1e6 / step.Seconds()
		}
		previous = current

		for name := range tests {
			v, ok := values[name]
			if !ok {
				t.Fatalf("at %v: no value for %s", elapsed, name)
			}
			hour[name].add(v)
			if elapsed <= chartWindow {
				window[name].add(v)
			}
		}
	}

	for name, tt := range tests {
		const rounding = 0.15 // memory is only printed to 0.01 GB
		if got := hour[name]; got.min < tt.min-rounding || got.max > tt.max+rounding {
			t.Errorf("%s ranges from %.1f to %.1f, want within %.0f to %.0f", name, got.min, got.max, tt.min, tt.max)
		}
		if got := window[name]; got.max-got.min < tt.spread {
			t.Errorf("%s moves by %.1f in a chart window, want at least %.0f", name, got.max-got.min, tt.spread)
		}
	}
}

// Counters must not go backwards however short the poll interval or
// long the uptime.
func TestCountersNeverDecrease(t *testing.T) {
	for _, start := range []float64{0, 365 * 24 * 3600} {
		for _, s := range []signal{downRate, upRate} {
			previous := s.integral(start)
			for i := 1; i <= 100_000; i++ {
				current := s.integral(start + float64(i)/100)
				if current < previous {
					t.Fatalf("counter fell from %f to %f after %d steps from %.0f s", previous, current, i, start)
				}
				previous = current
			}
		}
	}
}
