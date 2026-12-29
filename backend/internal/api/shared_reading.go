package api

import (
	"context"
	"net/http"
	"strconv"
	"sync"
	"time"
)

// maxReadingAge is the oldest reading a client can ask for.
const maxReadingAge = 10 * time.Second

// sharedReading keeps the last answer of VyOS, so that several open tabs don't
// each ask the router for the same live data.
type sharedReading[T any] struct {
	// Held while VyOS is asked, so that requests at the same time share one
	// answer.
	mu     sync.Mutex
	value  T
	at     time.Time
	change uint64

	err   error
	errAt time.Time
}

// get returns the last reading if it isn't older than maxAge and nothing has
// changed since, or else a new one. The time is that of the reading.
func (s *sharedReading[T]) get(ctx context.Context, maxAge time.Duration, change uint64, read func(context.Context) (T, error)) (T, time.Time, error) {
	asked := time.Now()
	s.mu.Lock()
	defer s.mu.Unlock()
	// Or everybody who waits would wait for the same timeout again, one after
	// the other.
	if s.err != nil && s.errAt.After(asked) {
		return s.value, time.Time{}, s.err
	}
	if !s.at.IsZero() && s.change == change && time.Since(s.at) <= maxAge {
		return s.value, s.at, nil
	}
	value, err := read(ctx)
	s.err, s.errAt = nil, time.Now()
	if err != nil {
		// That one client went away says nothing to the others.
		if ctx.Err() == nil {
			s.err = err
		}
		return value, time.Time{}, err
	}
	s.value, s.at, s.change = value, time.Now(), change
	return s.value, s.at, nil
}

// maxAge is how old a reading may be for this request: none, unless it asks for
// it with maxAge, in milliseconds.
func maxAge(r *http.Request) time.Duration {
	ms, err := strconv.Atoi(r.URL.Query().Get("maxAge"))
	if err != nil || ms < 0 {
		return 0
	}
	return min(time.Duration(ms)*time.Millisecond, maxReadingAge)
}

// countChanges makes readings from before a request that can change something
// on the router too old.
func (s *Server) countChanges(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			// Deferred: a reading during the change can be from before it.
			defer s.changes.Add(1)
		}
		next.ServeHTTP(w, r)
	})
}
