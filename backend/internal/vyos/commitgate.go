package vyos

import (
	"context"
	"errors"
	"regexp"
	"slices"
	"sync"
	"time"
)

// VyOS rejects a commit while another one is running, so commitGate lets them
// take turns. Some versions also crash if the API reads something while it
// applies a change (https://vyos.dev/T9307). On these, it keeps the two apart.

const (
	// commitQueueWait is how long a request waits for a running commit. Most
	// take a few seconds, the longest of the end-to-end tests about 20.
	commitQueueWait = 25 * time.Second
	// commitDrainWait is how long a commit waits for reads. Those that take
	// longer, such as a ping, wait for a command. That doesn't harm.
	commitDrainWait = 5 * time.Second
	// maxCommitTime is how long a commit can keep reads away. After its start,
	// VyOS runs it in a process of its own.
	maxCommitTime = 2 * time.Minute
)

// ErrCommitRunning is returned for a request that wasn't sent, because VyOS was
// busy with a commit for too long.
var ErrCommitRunning = errors.New("vyos: another commit is still running")

// T9307 came on 2026-02-03 and was fixed on 2026-09-22. Rolling releases are
// built in the night after.
const firstCrashing, lastCrashing = "2026.02.04", "2026.09.22"

var datedVersion = regexp.MustCompile(`^(\d{4}\.\d{2})(\.\d{2})?\b`)

// crashesDuringCommit reports whether a version has the bug. What isn't certain,
// such as an LTS release, counts as if it had.
func crashesDuringCommit(version string) bool {
	date := datedVersion.FindStringSubmatch(version)
	if date == nil {
		return true
	}
	if date[2] == "" {
		return date[1] >= firstCrashing[:7] && date[1] <= lastCrashing[:7]
	}
	return date[1]+date[2] >= firstCrashing && date[1]+date[2] <= lastCrashing
}

// commitGate lets either reads or one commit through, in the order in which
// they come. So neither can starve the other. Reads only enter it if they have to
// be kept apart from commits.
type commitGate struct {
	mu sync.Mutex
	// version is that of the router, or empty as long as it isn't known.
	version    string
	reads      int
	committing bool
	queue      []*gateTicket
}

type gateTicket struct {
	isCommit bool
	admitted chan struct{}
	// Only for a commit that waits for reads.
	drain   *time.Timer
	drained bool
}

func (g *commitGate) setVersion(version string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.version = version
}

func (g *commitGate) isVersionKnown() bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.version != ""
}

// readsHaveToWait reports whether reads have to enter the gate too.
func (g *commitGate) readsHaveToWait() bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	return crashesDuringCommit(g.version)
}

// enter waits for its turn, at most for the given time. The caller has to call
// leave when VyOS has answered.
func (g *commitGate) enter(ctx context.Context, isCommit bool, wait time.Duration) (leave func(), err error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	ticket := &gateTicket{isCommit: isCommit, admitted: make(chan struct{})}
	g.mu.Lock()
	g.queue = append(g.queue, ticket)
	g.admit()
	g.mu.Unlock()

	timer := time.NewTimer(wait)
	defer timer.Stop()
	select {
	case <-ticket.admitted:
		return sync.OnceFunc(func() { g.leave(isCommit) }), nil
	case <-ctx.Done():
		if err = ctx.Err(); errors.Is(err, context.DeadlineExceeded) {
			err = ErrCommitRunning
		}
	case <-timer.C:
		err = ErrCommitRunning
	}
	g.withdraw(ticket)
	return nil, err
}

func (g *commitGate) leave(isCommit bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if isCommit {
		g.committing = false
	} else {
		g.reads--
	}
	g.admit()
}

func (g *commitGate) withdraw(ticket *gateTicket) {
	g.mu.Lock()
	defer g.mu.Unlock()
	index := slices.Index(g.queue, ticket)
	if index < 0 {
		// It got its turn at the same moment.
		if ticket.isCommit {
			g.committing = false
		} else {
			g.reads--
		}
	} else {
		g.queue = slices.Delete(g.queue, index, index+1)
	}
	if ticket.drain != nil {
		ticket.drain.Stop()
	}
	g.admit()
}

// admit lets in whose turn it is. The caller holds the lock.
func (g *commitGate) admit() {
	for len(g.queue) > 0 && !g.committing {
		next := g.queue[0]
		// Reads from before the version was known don't matter if it is a good one.
		if next.isCommit && g.reads > 0 && !next.drained && crashesDuringCommit(g.version) {
			if next.drain == nil {
				next.drain = time.AfterFunc(commitDrainWait, func() {
					g.mu.Lock()
					defer g.mu.Unlock()
					next.drained = true
					g.admit()
				})
			}
			return
		}
		if next.drain != nil {
			next.drain.Stop()
		}
		g.queue = g.queue[1:]
		if next.isCommit {
			g.committing = true
		} else {
			g.reads++
		}
		close(next.admitted)
	}
}
