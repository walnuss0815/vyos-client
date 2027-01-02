package api

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
)

// requestIDHeader has an ID that the frontend makes up for each click. If the
// connection dies, browsers send a request again by themselves, with the same
// headers. Without an ID, as from a script, each request counts.
const requestIDHeader = "Idempotency-Key"

const (
	maxRequestIDLength = 200
	// onceMemory is how long an answer is kept. Chrome was seen to repeat a
	// request after 2 minutes.
	onceMemory     = 15 * time.Minute
	maxOnceResults = 1000
	// maxOnceBodyBytes is more than any of these answers has, apart from a very
	// long message of VyOS.
	maxOnceBodyBytes = 64 * 1024
)

type onceKey struct {
	user, route, id string
	body            [sha256.Size]byte
}

type onceResult struct {
	// done is closed once the fields below are set.
	done        chan struct{}
	status      int
	contentType string
	body        []byte
	finished    time.Time
}

// onceResults are the answers to the last requests with an ID, in memory only.
type onceResults struct {
	mu    sync.Mutex
	byKey map[onceKey]*onceResult
}

// claim returns the result for key, and whether the caller has to produce it. It
// returns nil if too many requests are running.
func (o *onceResults) claim(key onceKey, now time.Time) (result *onceResult, isNew bool) {
	o.mu.Lock()
	defer o.mu.Unlock()
	var oldest *onceKey
	for other, result := range o.byKey {
		if result.finished.IsZero() {
			continue
		}
		if now.Sub(result.finished) > onceMemory {
			delete(o.byKey, other)
		} else if oldest == nil || result.finished.Before(o.byKey[*oldest].finished) {
			oldest = &other
		}
	}
	if result, ok := o.byKey[key]; ok {
		return result, false
	}
	if len(o.byKey) >= maxOnceResults {
		if oldest == nil {
			return nil, false
		}
		delete(o.byKey, *oldest)
	}
	if o.byKey == nil {
		o.byKey = map[onceKey]*onceResult{}
	}
	result = &onceResult{done: make(chan struct{})}
	o.byKey[key] = result
	return result, true
}

func (o *onceResults) finish(result *onceResult, status int, contentType string, body []byte, now time.Time) {
	o.mu.Lock()
	defer o.mu.Unlock()
	result.status, result.contentType, result.body, result.finished = status, contentType, body, now
	close(result.done)
}

// once runs h a single time for each ID of a request, and answers a repeat with
// the result of the first one. It is for everything that must not run twice, but
// not for answers with secrets, because it keeps them.
//
// A request with an ID goes on if its connection dies: the repeat asks for its
// result.
func (s *Server) once(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := r.Header.Get(requestIDHeader)
		if id == "" {
			h(w, r)
			return
		}
		if len(id) > maxRequestIDLength {
			writeError(w, http.StatusBadRequest, requestIDHeader+" is too long")
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxRequestBodyBytes))
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			// The handler has the right answer to that, and runs nothing.
			r.Body = io.NopCloser(io.MultiReader(bytes.NewReader(body), failingReader{err}))
			h(w, r)
			return
		}
		if err != nil {
			// Not all of it arrived, so the repeat has to run.
			writeError(w, http.StatusBadRequest, "malformed request")
			return
		}

		user, _ := auth.UserFromContext(r.Context())
		key := onceKey{user, r.Method + " " + r.URL.Path, id, sha256.Sum256(body)}
		result, isNew := s.onceResults.claim(key, time.Now())
		if result == nil {
			writeError(w, http.StatusServiceUnavailable, "Too many changes are running. Try again in a moment.")
			return
		}
		if !isNew {
			s.repeatAnswer(w, r, result)
			return
		}

		rec := &answerRecorder{ResponseWriter: w, status: http.StatusOK}
		returned := false
		defer func() {
			if !returned {
				// The handler panicked, and the change can be active.
				rec.status = http.StatusBadGateway
				rec.body.Reset()
				rec.body.WriteString(`{"error":"failed"}`)
			}
			s.onceResults.finish(result, rec.status, w.Header().Get("Content-Type"), rec.body.Bytes(), time.Now())
		}()
		r = r.WithContext(context.WithoutCancel(r.Context()))
		r.Body = io.NopCloser(bytes.NewReader(body))
		h(rec, r)
		returned = true
	}
}

func (s *Server) repeatAnswer(w http.ResponseWriter, r *http.Request, result *onceResult) {
	user, _ := auth.UserFromContext(r.Context())
	s.Logger.Warn("request came again, it gets the first answer", "method", r.Method, "path", r.URL.Path, "address", clientAddress(r), "user", user)
	// The first one can be an install that takes many minutes.
	if err := http.NewResponseController(w).SetWriteDeadline(time.Now().Add(systemImageAddWriteDeadline)); err != nil {
		s.Logger.Warn("could not extend write deadline for a repeated request", "error", err)
	}
	select {
	case <-result.done:
	case <-r.Context().Done():
		return
	}
	if len(result.body) > maxOnceBodyBytes {
		writeError(w, http.StatusBadGateway, "This was already done, but its answer is too long to show it again.")
		return
	}
	if result.contentType != "" {
		w.Header().Set("Content-Type", result.contentType)
	}
	// So that the browser can tell how much is left of a time in the answer.
	w.Header().Set("Age", strconv.Itoa(int(time.Since(result.finished).Seconds())))
	w.WriteHeader(result.status)
	_, _ = w.Write(result.body)
}

// answerRecorder also keeps the answer that it passes on.
type answerRecorder struct {
	http.ResponseWriter
	status int
	body   bytes.Buffer
}

func (r *answerRecorder) WriteHeader(status int) {
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

func (r *answerRecorder) Write(data []byte) (int, error) {
	// One byte more than the limit tells that it was too long.
	r.body.Write(data[:min(len(data), maxOnceBodyBytes+1-r.body.Len())])
	return r.ResponseWriter.Write(data)
}

// Unwrap is for http.NewResponseController.
func (r *answerRecorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }

type failingReader struct{ err error }

func (r failingReader) Read([]byte) (int, error) { return 0, r.err }
