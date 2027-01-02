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
