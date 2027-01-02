package api

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestHandleVyOSError_TimeoutOnConfigWrite(t *testing.T) {
	s := &Server{Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	err := fmt.Errorf("vyos: calling /configure: %w", context.DeadlineExceeded)

	// A reload would unlock the lists of rules too early, so nothing may advise it.
	for action, want := range map[string]string{
		"applying configuration":     "discard it from the queue",
		"confirming configuration":   "Try again",
		"importing configuration":    "Don't reload the page",
		"rolling back configuration": "Don't reload the page",
		"restoring configuration":    "Don't reload the page",
		"saving configuration":       "Save again",
	} {
		rec := httptest.NewRecorder()
		s.handleVyOSError(rec, action, err)
		if rec.Code != http.StatusGatewayTimeout {
			t.Errorf("%s: status = %d, want 504", action, rec.Code)
		}
		if !strings.Contains(rec.Body.String(), want) || strings.Contains(rec.Body.String(), "Reload") {
			t.Errorf("%s: body = %q, want it to contain %q", action, rec.Body.String(), want)
		}
	}
}

func TestHandleVyOSError_NetTimeoutOnConfigWrite(t *testing.T) {
	s := &Server{Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	err := fmt.Errorf("vyos: calling /configure: %w", &net.OpError{Op: "read", Err: os.ErrDeadlineExceeded})
	rec := httptest.NewRecorder()
	s.handleVyOSError(rec, "applying configuration", err)
	if rec.Code != http.StatusGatewayTimeout {
		t.Fatalf("status = %d, want 504", rec.Code)
	}
}

func TestHandleVyOSError_TimeoutOnReadKeepsBadGateway(t *testing.T) {
	s := &Server{Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	rec := httptest.NewRecorder()
	s.handleVyOSError(rec, "reading configuration", fmt.Errorf("x: %w", context.DeadlineExceeded))
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("status = %d, want 502", rec.Code)
	}
}

func TestHandleVyOSError_WithoutTraceback(t *testing.T) {
	const traceback = "Traceback (most recent call last):\n  File \"/usr/lib/x.py\", line 1, in f\n    g()\nConfigError: Path doesn't exist\n"
	for message, want := range map[string]string{
		"Name is missing\n\nCommit failed\n":                                                                 "Name is missing\n\nCommit failed\n",
		"[ qos ]\n" + traceback + "\n[[qos]] failed\nCommit failed\n":                                        "[ qos ]\nConfigError: Path doesn't exist\n\n[[qos]] failed\nCommit failed\n",
		traceback + "\nThe above exception was the direct cause of the following exception:\n\n" + traceback: "ConfigError: Path doesn't exist\nConfigError: Path doesn't exist\n",
		"[ interfaces wireless wlan0 ]\nTraceback (most recent call last):\n  File \"/usr/lib/x.py\", line 1, in f\n    g()\nFileNotFoundError: [Errno 2] No such file or directory: '/sys/class/ieee80211'\n": "[ interfaces wireless wlan0 ]\nThe router has no Wi-Fi card, or VyOS has no driver for it.\n",
	} {
		if got := withoutTraceback(message); got != want {
			t.Errorf("withoutTraceback(%q) = %q, want %q", message, got, want)
		}
	}
}

func TestIsUnknownLog(t *testing.T) {
	for name, tc := range map[string]struct {
		path  []string
		lines []string
		err   error
		want  bool
	}{
		"unknown command":    {path: []string{"log", "facility", "kern"}, err: &vyos.APIError{StatusCode: 400, Message: "\n  Invalid command: show log facility [kern]\n\n"}, want: true},
		"taken for a number": {path: []string{"log", "frr"}, lines: []string{"'frr' is not a valid number"}, want: true},
		"log":                {path: []string{"log", "frr"}, lines: []string{"started"}},
		"empty log":          {path: []string{"log", "frr"}},
		"other error":        {path: []string{"log", "frr"}, err: context.DeadlineExceeded},
	} {
		if got := isUnknownLog(tc.path, &vyos.LogLines{Lines: tc.lines}, tc.err); got != tc.want {
			t.Errorf("%s: got %v, want %v", name, got, tc.want)
		}
	}
}

// VyOS goes on with the commit, and the timer can run already.
func TestUndoAfterError_Timeout(t *testing.T) {
	s := &Server{}
	err := fmt.Errorf("vyos: calling /configure: %w", context.DeadlineExceeded)
	started := time.Now().Add(-55 * time.Second)
	if undo := s.undoAfterError(context.Background(), err, 1, started); undo == nil || undo.Certain || undo.Seconds > 5 {
		t.Errorf("after a timeout = %+v", undo)
	}
	if undo := s.undoAfterError(context.Background(), err, 0, started); undo != nil {
		t.Errorf("without Safe apply = %+v", undo)
	}
}

func TestHandleVyOSError_BusyWithACommit(t *testing.T) {
	s := &Server{Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	err := fmt.Errorf("vyos: calling /x: %w", vyos.ErrCommitRunning)
	for action, want := range map[string]string{
		"applying configuration": "nothing was sent",
		"fetching interfaces":    "still applying a change",
	} {
		rec := httptest.NewRecorder()
		s.handleVyOSError(rec, action, err)
		if rec.Code != http.StatusServiceUnavailable || !strings.Contains(rec.Body.String(), want) {
			t.Errorf("%s: %d %s, want 503 with %q", action, rec.Code, rec.Body.String(), want)
		}
	}
	// The change was never sent, so there is nothing that VyOS could undo.
	if undo := s.undoAfterError(context.Background(), err, 1, time.Now()); undo != nil {
		t.Errorf("undo = %+v, want none", undo)
	}
}
