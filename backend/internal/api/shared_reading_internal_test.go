package api

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestSharedReading_WaitingRequestsShareAFailure(t *testing.T) {
	var s sharedReading[int]
	var asked atomic.Int32
	failure := errors.New("no answer")
	release := make(chan struct{})
	hang := func(context.Context) (int, error) {
		asked.Add(1)
		<-release
		return 0, failure
	}
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			if _, _, err := s.get(t.Context(), 0, 0, hang); !errors.Is(err, failure) {
				t.Errorf("err = %v", err)
			}
		})
	}
	// Until all of them wait.
	time.Sleep(100 * time.Millisecond)
	close(release)
	wg.Wait()
	if asked.Load() != 1 {
		t.Errorf("asked %d times", asked.Load())
	}
	if got, _, err := s.get(t.Context(), 0, 0, func(context.Context) (int, error) { return 7, nil }); got != 7 || err != nil {
		t.Errorf("a later request = %d, %v", got, err)
	}
}

func TestSharedReading_AClientThatLeavesDoesNotFailTheOthers(t *testing.T) {
	var s sharedReading[int]
	ctx, leave := context.WithCancel(t.Context())
	var wg sync.WaitGroup
	started := make(chan struct{})
	wg.Go(func() {
		_, _, _ = s.get(ctx, 0, 0, func(ctx context.Context) (int, error) {
			close(started)
			<-ctx.Done()
			return 0, ctx.Err()
		})
	})
	<-started
	wg.Go(func() {
		got, _, err := s.get(t.Context(), 0, 0, func(context.Context) (int, error) { return 7, nil })
		if got != 7 || err != nil {
			t.Errorf("get = %d, %v", got, err)
		}
	})
	time.Sleep(50 * time.Millisecond)
	leave()
	wg.Wait()
}
