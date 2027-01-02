package vyos

import (
	"context"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// Otherwise nobody could change anything until the router is restarted.
func TestConfigure_GoesOnIfTheCheckForATimerHangs(t *testing.T) {
	prev := confirmCheckTimeout
	confirmCheckTimeout = 100 * time.Millisecond
	t.Cleanup(func() { confirmCheckTimeout = prev })
	fake := testutil.New("key")
	t.Cleanup(fake.Close)
	fake.ShowDelays["file "+confirmTimerFile] = time.Minute
	c, err := New(Config{BaseURL: fake.URL(), APIKey: "key"})
	if err != nil {
		t.Fatal(err)
	}
	started := time.Now()
	if _, err := c.Configure(context.Background(), []ConfigOp{{Op: OpSet, Path: []string{"system", "host-name"}, Value: "a"}}, 0); err != nil {
		t.Errorf("commit = %v", err)
	}
	if took := time.Since(started); took < 100*time.Millisecond || took > 5*time.Second {
		t.Errorf("took %s", took)
	}
}

func TestStartsTimerEarly(t *testing.T) {
	for version, want := range map[string]bool{
		"2025.11": false, "2026.02": false, "2026.03": false, "2026.01.15-0020-rolling": false,
		"2026.11": true, "2026.12.24-0014-rolling": true,
		// Not known, so on the safe side.
		"2026.03.20-0020-rolling": true, "1.5.0": true, "": true,
	} {
		c := &Client{}
		c.gate.setVersion(version)
		if got := c.StartsTimerEarly(); got != want {
			t.Errorf("%q = %v, want %v", version, got, want)
		}
	}
}
