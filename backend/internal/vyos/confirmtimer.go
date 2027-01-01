package vyos

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"time"
)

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
