package vyos_test

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowContainerStates_ReadsStatusText(t *testing.T) {
	fake := testutil.New("test-key")
	defer fake.Close()
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}

	for status, want := range map[string]struct{ upFor, health string }{
		"Up 45 seconds (healthy)":          {"45 seconds", "healthy"},
		"Up 3 days (unhealthy)":            {"3 days", "unhealthy"},
		"Up Less than a second (starting)": {"less than a second", "starting"},
		"Up About an hour":                 {"about an hour", ""},
		"Up About a minute (healthy)":      {"about a minute", "healthy"},
		"Up 2 weeks (Paused)":              {"2 weeks", ""},
		"Exited (1) 5 minutes ago":         {"", ""},
		"Created":                          {"", ""},
		"Up since yesterday":               {"", ""},
		"":                                 {"", ""},
	} {
		body, _ := json.Marshal([]map[string]any{{"names": []string{"web"}, "state": "running", "status": status}})
		fake.ShowOutputs["container json"] = string(body)
		got, err := c.ShowContainerStates(context.Background())
		if err != nil {
			t.Errorf("%q: %v", status, err)
			continue
		}
		if len(got) != 1 || got[0].UpFor != want.upFor || got[0].Health != want.health {
			t.Errorf("%q = %+v, want up for %q and health %q", status, got, want.upFor, want.health)
		}
	}

	fake.ShowOutputs["container json"] = "[]\n"
	if got, err := c.ShowContainerStates(context.Background()); err != nil || got == nil || len(got) != 0 {
		t.Errorf("without containers = %v, %v, want an empty list", got, err)
	}
}

// VyOS answers with a success and the text, some releases with an error.
func TestServiceState_NotConfigured(t *testing.T) {
	fake := testutil.New("test-key")
	defer fake.Close()
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	ctx := context.Background()

	fake.ShowOutputs["haproxy"] = "Haproxy is not configured\n"
	if _, err := c.ShowHAProxyStatus(ctx); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("HAProxy: err = %v, want ErrNotConfigured", err)
	}
	fake.ShowOutputs["wan-load-balance"] = "WAN load-balancing is not configured\n"
	if _, err := c.ShowWANLoadBalanceStatus(ctx); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("WAN: err = %v, want ErrNotConfigured", err)
	}
	fake.ShowErrors["conntrack-sync status"] = "conntrack-sync is not configured!"
	if _, err := c.ShowConntrackSyncStatus(ctx); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("conntrack-sync: err = %v, want ErrNotConfigured", err)
	}
	fake.ShowErrors["conntrack-sync status"] = "Interface eth9 is not configured\nTry again"
	if _, err := c.ShowConntrackSyncStatus(ctx); err == nil || errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("longer output: err = %v, want another error", err)
	}
}
