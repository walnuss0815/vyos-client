package vyos

import (
	"context"
	"errors"
	"sync"
	"testing"
	"testing/synctest"
	"time"
)

func TestCrashesDuringCommit(t *testing.T) {
	for version, want := range map[string]bool{
		"2025.11":                 false,
		"2026.02":                 true,
		"2026.03":                 true,
		"2026.11":                 false,
		"2027.01":                 false,
		"2026.02.03-0021-rolling": false,
		"2026.02.04-0021-rolling": true,
		"2026.09.22-0014-rolling": true,
		"2026.09.23-0014-rolling": false,
		"2026.12.24-0014-rolling": false,
		// Whether these have the fix isn't known.
		"1.4.4":                    true,
		"1.5.0":                    true,
		"1.5-rolling-202312010026": true,
		"999.202611301200":         true,
		"":                         true,
	} {
		if got := crashesDuringCommit(version); got != want {
			t.Errorf("crashesDuringCommit(%q) = %v, want %v", version, got, want)
		}
	}
}

type entry struct {
	name  string
	after time.Duration
	err   error
}

// gateLog runs requests against a gate and notes when each got its turn.
type gateLog struct {
	gate    commitGate
	start   time.Time
	entries chan entry
	running sync.WaitGroup
}

func newGateLog() *gateLog {
	return &gateLog{start: time.Now(), entries: make(chan entry, 100)}
}

func (l *gateLog) run(ctx context.Context, name string, isCommit bool, lasts time.Duration) {
	l.running.Go(func() {
		leave, err := l.gate.enter(ctx, isCommit, commitQueueWait)
		l.entries <- entry{name, time.Since(l.start), err}
		if err != nil {
			return
		}
		time.Sleep(lasts)
		leave()
	})
	synctest.Wait()
}

func (l *gateLog) expect(t *testing.T, want ...entry) {
	t.Helper()
	for _, w := range want {
		got := <-l.entries
		if got.name != w.name || got.after != w.after || !errors.Is(got.err, w.err) {
			t.Errorf("got %s after %v (%v), want %s after %v (%v)", got.name, got.after, got.err, w.name, w.after, w.err)
		}
	}
}

func TestCommitGate_ReadsShareAndWaitForACommit(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l, ctx := newGateLog(), context.Background()
		l.run(ctx, "read 1", false, time.Second)
		l.run(ctx, "read 2", false, 2*time.Second)
		l.run(ctx, "commit", true, 10*time.Second)
		l.run(ctx, "read 3", false, time.Second)
		l.expect(t, entry{"read 1", 0, nil}, entry{"read 2", 0, nil},
			entry{"commit", 2 * time.Second, nil}, entry{"read 3", 12 * time.Second, nil})
		l.running.Wait()
	})
}

func TestCommitGate_CommitDoesNotWaitForeverForASlowRead(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l, ctx := newGateLog(), context.Background()
		l.run(ctx, "ping", false, time.Minute)
		l.run(ctx, "commit 1", true, time.Second)
		l.run(ctx, "read", false, time.Second)
		l.run(ctx, "commit 2", true, time.Second)
		l.expect(t, entry{"ping", 0, nil}, entry{"commit 1", commitDrainWait, nil},
			entry{"read", commitDrainWait + time.Second, nil}, entry{"commit 2", 2*commitDrainWait + time.Second, nil})
		l.running.Wait()
	})
}

func TestCommitGate_ReadsDoNotStarveACommitAndTheOtherWayRound(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l, ctx := newGateLog(), context.Background()
		l.run(ctx, "read", false, time.Second)
		l.run(ctx, "commit 1", true, time.Second)
		l.run(ctx, "read between", false, time.Second)
		l.run(ctx, "commit 2", true, time.Second)
		l.run(ctx, "read behind", false, time.Second)
		l.expect(t, entry{"read", 0, nil}, entry{"commit 1", time.Second, nil}, entry{"read between", 2 * time.Second, nil},
			entry{"commit 2", 3 * time.Second, nil}, entry{"read behind", 4 * time.Second, nil})
		l.running.Wait()
	})
}

func TestCommitGate_WaitingEnds(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newGateLog()
		l.run(context.Background(), "commit 1", true, time.Minute)
		ctx, cancel := context.WithCancel(context.Background())
		l.run(ctx, "gone", false, time.Second)
		l.run(ctx, "commit gone", true, time.Second)
		l.run(context.Background(), "patient", false, time.Second)
		time.Sleep(time.Second)
		cancel()
		l.expect(t, entry{"commit 1", 0, nil})
		synctest.Wait()
		for range 2 {
			if got := <-l.entries; got.after != time.Second || !errors.Is(got.err, context.Canceled) {
				t.Errorf("got %+v, want it to end when the client goes away", got)
			}
		}
		l.expect(t, entry{"patient", commitQueueWait, ErrCommitRunning})

		// Nothing of them stays behind.
		time.Sleep(time.Minute)
		l.start = time.Now()
		l.run(context.Background(), "next commit", true, 0)
		l.run(context.Background(), "next read", false, 0)
		l.expect(t, entry{"next commit", 0, nil}, entry{"next read", 0, nil})
		l.running.Wait()
	})
}

func TestCommitGate_AWaitingCommitThatGivesUpLetsReadsGoOn(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newGateLog()
		l.run(context.Background(), "slow", false, time.Minute)
		ctx, cancel := context.WithCancel(context.Background())
		l.run(ctx, "commit", true, time.Second)
		l.run(context.Background(), "read", false, time.Second)
		time.Sleep(time.Second)
		cancel()
		synctest.Wait()
		l.expect(t, entry{"slow", 0, nil})
		first, second := <-l.entries, <-l.entries
		if first.after != time.Second || second.after != time.Second {
			t.Errorf("got %+v and %+v, want both after a second", first, second)
		}
		l.running.Wait()
	})
}
