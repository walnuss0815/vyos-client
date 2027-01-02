package vyos_test

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// slowVyOS notes when requests start and end. Each one lasts until it is
// released, except for /info. It doesn't note the check of each commit for a
// timer.
type slowVyOS struct {
	*httptest.Server
	version string

	mu       sync.Mutex
	events   []string
	released map[string]chan struct{}
}

const noTimer = `{"success":true,"data":"File or directory /run/systemd/transient/commit-confirm.timer not found."}`

func isTimerCheck(r *http.Request) bool {
	return strings.Contains(r.FormValue("data"), "commit-confirm.timer")
}

func newSlowVyOS(t *testing.T, version string) (*slowVyOS, *vyos.Client) {
	t.Helper()
	s := &slowVyOS{version: version, released: map[string]chan struct{}{}}
	s.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// A save asks for this inside of its turn, so nothing has to wait for it.
		if strings.Contains(r.FormValue("data"), "commit-confirm.timer") {
			_, _ = fmt.Fprint(w, `{"success":true,"data":"File or directory x not found.\n"}`)
			return
		}
		// Like VyOS, it goes on if the client goes away.
		name := r.URL.Path
		if isTimerCheck(r) {
			_, _ = fmt.Fprint(w, noTimer)
			return
		}
		if strings.Contains(r.FormValue("data"), `"confirm"`) {
			name = "confirm"
		}
		s.note(name)
		if name == "/info" {
			_, _ = fmt.Fprintf(w, `{"success":true,"data":{"version":%q}}`, s.version)
			return
		}
		<-s.gateOf(name)
		s.note(name + " done")
		_, _ = fmt.Fprint(w, `{"success":true,"data":null}`)
	}))
	t.Cleanup(s.Close)
	client, err := vyos.New(vyos.Config{BaseURL: s.URL, APIKey: "key"})
	if err != nil {
		t.Fatal(err)
	}
	return s, client
}

func (s *slowVyOS) note(event string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.events = append(s.events, event)
}

func (s *slowVyOS) gateOf(name string) chan struct{} {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.released[name] == nil {
		s.released[name] = make(chan struct{})
	}
	return s.released[name]
}

func (s *slowVyOS) release(name string) { close(s.gateOf(name)) }

func (s *slowVyOS) has(event string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Contains(s.events, event)
}

func (s *slowVyOS) waitFor(t *testing.T, event string) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); !s.has(event); time.Sleep(time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("%q never happened, only %v", event, s.events)
		}
	}
}

// neverYet gives something time to happen that must not happen.
func (s *slowVyOS) neverYet(t *testing.T, event string) {
	t.Helper()
	time.Sleep(50 * time.Millisecond)
	if s.has(event) {
		t.Fatalf("%q happened too early: %v", event, s.events)
	}
}

func commit(ctx context.Context, c *vyos.Client) chan error {
	done := make(chan error, 1)
	go func() {
		_, err := c.Configure(ctx, []vyos.ConfigOp{{Op: vyos.OpSet, Path: []string{"system", "host-name"}, Value: "a"}}, 1)
		done <- err
	}()
	return done
}

func read(ctx context.Context, c *vyos.Client) chan error {
	done := make(chan error, 1)
	go func() {
		_, err := c.Show(ctx, []string{"version"})
		done <- err
	}()
	return done
}

func TestCommit_KeepsReadsAwayOnAffectedVersions(t *testing.T) {
	s, c := newSlowVyOS(t, "2026.03")
	ctx := context.Background()
	first := read(ctx, c)
	s.waitFor(t, "/show")
	committed := commit(ctx, c)
	s.neverYet(t, "/configure")
	s.release("/show")
	if err := <-first; err != nil {
		t.Fatal(err)
	}
	s.waitFor(t, "/configure")

	exists := make(chan error, 1)
	go func() { _, err := c.Exists(ctx, []string{"service"}); exists <- err }()
	s.neverYet(t, "/retrieve")

	// The confirmation of a commit doesn't wait for anything.
	s.release("confirm")
	if err := c.ConfigFileConfirm(ctx); err != nil {
		t.Fatal(err)
	}
	s.release("/configure")
	s.release("/retrieve")
	if err := errors.Join(<-committed, <-exists); err != nil {
		t.Fatal(err)
	}
	want := []string{"/show", "/info", "/show done", "/configure", "confirm", "confirm done", "/configure done", "/retrieve", "/retrieve done"}
	if !slices.Equal(s.events, want) {
		t.Errorf("events = %v, want %v", s.events, want)
	}
}

func TestCommit_LeavesReadsAloneOnOtherVersions(t *testing.T) {
	s, c := newSlowVyOS(t, "2026.11")
	ctx := context.Background()
	first := read(ctx, c)
	s.waitFor(t, "/show")
	committed := commit(ctx, c)
	s.waitFor(t, "/configure")
	go func() { _, _ = c.Exists(ctx, []string{"service"}) }()
	s.waitFor(t, "/retrieve")
	for _, name := range []string{"/show", "/configure", "/retrieve"} {
		s.release(name)
	}
	if err := errors.Join(<-first, <-committed); err != nil {
		t.Fatal(err)
	}
}

func TestCommit_WaitsForAnotherOneOnAllVersions(t *testing.T) {
	s, c := newSlowVyOS(t, "2026.12.24-0014-rolling")
	ctx := context.Background()
	first := commit(ctx, c)
	s.waitFor(t, "/configure")
	second := make(chan error, 1)
	go func() { second <- c.ConfigFileSave(ctx, "") }()
	s.neverYet(t, "/config-file")

	// Neither the running commit nor the waiting one holds these up.
	s.release("/retrieve")
	if _, err := c.Exists(ctx, []string{"service"}); err != nil {
		t.Fatal(err)
	}
	s.release("confirm")
	if err := c.ConfigFileConfirm(ctx); err != nil {
		t.Fatal(err)
	}
	if s.has("/configure done") || s.has("/config-file") {
		t.Fatalf("the commits went on too early: %v", s.events)
	}

	s.release("/configure")
	s.waitFor(t, "/config-file")
	s.release("/config-file")
	if err := errors.Join(<-first, <-second); err != nil {
		t.Fatal(err)
	}
}

// VyOS rejects a commit while another one is running.
func TestCommit_SessionsDoNotRejectEachOther(t *testing.T) {
	var committing atomic.Bool
	var commits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/info" {
			_, _ = fmt.Fprint(w, `{"success":true,"data":{"version":"2026.12.24-0014-rolling"}}`)
			return
		}
		if isTimerCheck(r) {
			_, _ = fmt.Fprint(w, noTimer)
			return
		}
		if !committing.CompareAndSwap(false, true) {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = fmt.Fprint(w, `{"success":false,"error":"Configuration system temporarily locked due to another commit in progress"}`)
			return
		}
		time.Sleep(5 * time.Millisecond)
		commits.Add(1)
		committing.Store(false)
		_, _ = fmt.Fprint(w, `{"success":true,"data":null}`)
	}))
	defer srv.Close()
	c, err := vyos.New(vyos.Config{BaseURL: srv.URL, APIKey: "key"})
	if err != nil {
		t.Fatal(err)
	}
	var waiting []chan error
	for range 30 {
		waiting = append(waiting, commit(context.Background(), c))
	}
	for _, done := range waiting {
		if err := <-done; err != nil {
			t.Error(err)
		}
	}
	if commits.Load() != 30 {
		t.Errorf("%d commits, want 30", commits.Load())
	}
}

func TestCommit_FollowsAnUpgradeOfTheRouter(t *testing.T) {
	s, c := newSlowVyOS(t, "2026.03")
	s.release("/configure")
	if err := <-commit(context.Background(), c); err != nil {
		t.Fatal(err)
	}
	s.version = "2026.11"
	if _, err := c.Info(context.Background()); err != nil {
		t.Fatal(err)
	}
	read(context.Background(), c)
	s.waitFor(t, "/show")
	if err := <-commit(context.Background(), c); err != nil {
		t.Fatal(err)
	}
	if s.has("/show done") {
		t.Fatal("the read ended too early for this test")
	}
	s.release("/show")
}

// VyOS goes on with both if the browser goes away, such as for another page.
func TestCommit_WaitsForReadsWithoutAClientAndIsWaitedFor(t *testing.T) {
	s, c := newSlowVyOS(t, "2026.03")
	leaving, leave := context.WithCancel(context.Background())
	abandoned := read(leaving, c)
	s.waitFor(t, "/show")
	leave()
	if err := <-abandoned; !errors.Is(err, context.Canceled) {
		t.Fatalf("the read = %v, want it to end with its client", err)
	}

	leaving, leave = context.WithCancel(context.Background())
	committed := commit(leaving, c)
	s.neverYet(t, "/configure")
	s.release("/show")
	s.waitFor(t, "/configure")
	leave()
	if err := <-committed; !errors.Is(err, context.Canceled) {
		t.Fatalf("the commit = %v, want it to end with its client", err)
	}
	go func() { _, _ = c.Exists(context.Background(), []string{"service"}) }()
	s.neverYet(t, "/retrieve")
	s.release("/configure")
	s.waitFor(t, "/retrieve")
	s.release("/retrieve")
}

func TestCommit_IsNotSentIfTheClientLeavesBefore(t *testing.T) {
	s, c := newSlowVyOS(t, "2026.03")
	read(context.Background(), c)
	s.waitFor(t, "/show")
	leaving, leave := context.WithCancel(context.Background())
	committed := commit(leaving, c)
	s.waitFor(t, "/info")
	leave()
	if err := <-committed; !errors.Is(err, context.Canceled) {
		t.Errorf("err = %v, want context.Canceled", err)
	}
	s.release("/show")
	s.waitFor(t, "/show done")
	s.neverYet(t, "/configure")
}

func TestRead_WaitsOnlyAsLongAsItsOwnTimeout(t *testing.T) {
	s, c := newSlowVyOS(t, "2026.03")
	committed := commit(context.Background(), c)
	s.waitFor(t, "/configure")
	_, err := c.ShowWithTimeout(context.Background(), []string{"log"}, 30*time.Millisecond)
	if !errors.Is(err, vyos.ErrCommitRunning) {
		t.Errorf("err = %v, want ErrCommitRunning", err)
	}
	s.release("/configure")
	if err := <-committed; err != nil {
		t.Errorf("commit: %v", err)
	}
}

// Otherwise the app would say that the change may have been applied.
func TestCommit_ThatWasNeverSentIsNotATimeout(t *testing.T) {
	for _, version := range []string{"2026.03", "2026.11"} {
		t.Run(version, func(t *testing.T) {
			s, c := newSlowVyOS(t, version)
			first := commit(context.Background(), c)
			s.waitFor(t, "/configure")
			short, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
			defer cancel()
			for _, when := range []string{"while it waits", "before"} {
				if err := <-commit(short, c); !errors.Is(err, vyos.ErrCommitRunning) {
					t.Errorf("deadline %s: err = %v, want ErrCommitRunning", when, err)
				}
			}
			s.release("/configure")
			if err := <-first; err != nil {
				t.Error(err)
			}
		})
	}
}

func TestSaveAndLoad_AreCommitsToo(t *testing.T) {
	for name, change := range map[string]func(*vyos.Client) error{
		"save":  func(c *vyos.Client) error { return c.ConfigFileSave(context.Background(), "") },
		"load":  func(c *vyos.Client) error { _, err := c.ConfigFileLoad(context.Background(), "x", 0); return err },
		"merge": func(c *vyos.Client) error { _, err := c.ConfigFileMerge(context.Background(), "x", 0); return err },
		"file":  func(c *vyos.Client) error { _, err := c.ConfigFileLoadFile(context.Background(), "x", 0); return err },
	} {
		t.Run(name, func(t *testing.T) {
			s, c := newSlowVyOS(t, "2026.02")
			done := make(chan error, 1)
			go func() { done <- change(c) }()
			s.waitFor(t, "/config-file")
			read(context.Background(), c)
			s.neverYet(t, "/show")
			s.release("/config-file")
			if err := <-done; err != nil {
				t.Fatal(err)
			}
			s.release("/show")
			s.waitFor(t, "/show done")
		})
	}
}
