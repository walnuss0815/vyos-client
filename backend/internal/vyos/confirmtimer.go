package vyos

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"time"
)

// ErrUnconfirmed is returned for a change that wasn't sent, because another one
// waits for its confirmation.
var ErrUnconfirmed = errors.New("vyos: another change waits for its confirmation")

// backgroundCommitTime is how long VyOS can take to start the timer after it has
// answered, if it commits in the background. Measured were about 40 seconds.
const backgroundCommitTime = 2 * time.Minute

// confirmCheckTimeout is long, because some versions crash if they get a commit
// while they still read. A var only so tests can shorten it.
var confirmCheckTimeout = 10 * time.Second

// RefuseUnconfirmed returns ErrUnconfirmed while a commit-confirm is pending, no
// matter who has started it, and until VyOS has undone it. VyOS accepts other
// commits meanwhile. But if the time is up, its reboot loses them, and a reload
// goes back to the newest revision, which then has the unconfirmed change in it.
//
// If VyOS can't tell, this returns nil: otherwise, a router that can't show the
// file could never be changed again.
func (c *Client) RefuseUnconfirmed(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, confirmCheckTimeout)
	defer cancel()
	pending, _ := c.ConfirmPending(ctx)
	if pending {
		// From now on, the file tells.
		c.timerDueUntil.Store(0)
	}
	if pending || time.Now().UnixNano() < c.timerDueUntil.Load() {
		return ErrUnconfirmed
	}
	return nil
}

// commitChange is commit for what must not run while another change waits for its
// confirmation. It checks that when its turn has come.
func (c *Client) commitChange(ctx context.Context, endpoint string, change func(context.Context) (string, error)) (string, error) {
	return c.commit(ctx, endpoint, func(ctx context.Context) (string, error) {
		if err := c.RefuseUnconfirmed(ctx); err != nil {
			return "", err
		}
		return change(ctx)
	})
}

// lastLateTimer is the last Stream release that starts the timer after the commit.
// The next one, 2026.11, starts it before if the action is "reboot", and with
// "reload" before the scripts at the end of the commit, such as the upload of the
// archive.
const lastLateTimer = "2026.03"

// StartsTimerEarly reports whether the timer of a commit-confirm can run already
// while VyOS still commits. What isn't certain counts as if it did.
func (c *Client) StartsTimerEarly() bool {
	c.gate.mu.Lock()
	defer c.gate.mu.Unlock()
	date := datedVersion.FindStringSubmatch(c.gate.version)
	return date == nil || date[1]+date[2] > lastLateTimer
}

const (
	timerLogLines   = 3000
	timerLogTimeout = 3 * time.Second
)

// timerEventPattern matches what systemd logs about the timer of a
// commit-confirm. Anchored, because other programs log what users enter.
var timerEventPattern = regexp.MustCompile(`^.{15} \S+ systemd\[1\]: (Started|Stopped) .*config-mgmt revert`)

// ConfirmTimerStarted reports whether VyOS has started a commit-confirm timer
// within the given time, and not stopped it since. It fails if that is unclear.
//
// After a commit that failed, only the log tells: 2026.12 starts the timer
// before the commit or despite the error, 2025.11 doesn't, with the same
// answer. Asking VyOS with "confirm" would stop the timer.
func (c *Client) ConfirmTimerStarted(ctx context.Context, within time.Duration) (bool, error) {
	text, err := c.ShowWithTimeout(ctx, []string{"log", "tail", strconv.Itoa(timerLogLines)}, timerLogTimeout)
	if err != nil {
		return false, err
	}
	// Newest first. That line is from this request, so it has the current time
	// of the router.
	var newest time.Time
	for _, line := range splitLogLines(text) {
		if len(line) < len(time.Stamp) {
			continue
		}
		at, err := time.Parse(time.Stamp, line[:len(time.Stamp)])
		if err != nil {
			continue
		}
		if newest.IsZero() {
			newest = at
		}
		// The log has no year, so December looks later than January.
		if at.Sub(newest) > 180*24*time.Hour {
			at = at.AddDate(-1, 0, 0)
		}
		// The log has only whole seconds.
		if newest.Sub(at) > within+2*time.Second {
			return false, nil
		}
		if event := timerEventPattern.FindStringSubmatch(line); event != nil {
			return event[1] == "Started", nil
		}
	}
	return false, errors.New("vyos: the log doesn't reach back to the start of the commit")
}
