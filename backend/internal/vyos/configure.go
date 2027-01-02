package vyos

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"time"
)

// Configure applies a batch of set/delete/comment operations to the
// running configuration as a single atomic transaction (VyOS validates
// and commits all of them together; if any operation fails, nothing in
// that transaction is committed). This is the config-mutation half of
// the app's "Commit" action — it does NOT persist to disk (see
// ConfigFileSave for that). It returns what VyOS says to the commit, such as a
// warning, or "".
//
// If confirmTime > 0, VyOS starts a commit-confirm timer (in minutes):
// unless ConfigureConfirm is called before it expires, VyOS
// automatically reverts. This is the "safe apply" mechanism.
//
// ops must be non-empty; every op's Path must be non-empty (VyOS
// rejects set/delete with an empty path at /configure specifically).
func (c *Client) Configure(ctx context.Context, ops []ConfigOp, confirmTime int) (string, error) {
	if len(ops) == 0 {
		return "", &APIError{StatusCode: 400, Message: "no operations to apply"}
	}

	return c.commitChange(ctx, "/configure", func(ctx context.Context) (string, error) {
		return c.configureRepairing(ctx, ops, confirmTime)
	})
}

func (c *Client) configureRepairing(ctx context.Context, ops []ConfigOp, confirmTime int) (string, error) {
	message, err := c.configure(ctx, ops, confirmTime)
	var apiErr *APIError
	if !errors.As(err, &apiErr) || strings.TrimSpace(apiErr.Message) != "Set failed" {
		return message, err
	}
	// After a set that VyOS rejected, older versions also reject valid ones,
	// without a reason, until any request succeeds. This one changes nothing.
	noOp := configureSingle{Op: "delete", Path: []string{"system", "static-host-mapping", "host-name", "vyos-client-no-such-host"}}
	if c.doConfig(ctx, "/configure", noOp, nil) != nil {
		return "", err
	}
	return c.configure(ctx, ops, confirmTime)
}

func (c *Client) configure(ctx context.Context, ops []ConfigOp, confirmTime int) (string, error) {
	if len(ops) == 1 {
		payload := configureSingle{
			Op:          ops[0].Op,
			Path:        ops[0].Path,
			Value:       ops[0].Value,
			ConfirmTime: confirmTime,
		}
		return c.sendChange(ctx, "/configure", payload, confirmTime)
	}

	payload := configureList{Commands: ops, ConfirmTime: confirmTime}
	return c.sendChange(ctx, "/configure", payload, confirmTime)
}

// commitNoise is what VyOS says to every commit of some kind: that a timer was
// started, which the caller has asked for, that it applies a change of
// `service https` after the answer, and that the uploads of the commit archive
// worked. Only newer versions end these with "OK". The reason of one that failed
// is in the same line.
var commitNoise = regexp.MustCompile(
	`(?m)^Initialized commit-confirm; \d+ minutes to confirm before (reload|reboot)$|` +
		`(?m)^Archiving config\.\.\.\n(?:(?:  \S+: \S+ OK\n)+|(?:  \S+ )+$)|` +
		backgroundCommit)

const backgroundCommit = `Requested HTTP API server configuration change; commit will be called in the background`

// sendChange is doConfig for a request with a commit. It returns what VyOS says
// to it.
func (c *Client) sendChange(ctx context.Context, endpoint string, payload any, confirmTime int) (string, error) {
	var message string
	err := c.doConfig(ctx, endpoint, payload, &message)
	if confirmTime > 0 && strings.Contains(message, backgroundCommit) {
		c.timerDueUntil.Store(time.Now().Add(backgroundCommitTime).UnixNano())
	}
	return strings.TrimSpace(commitNoise.ReplaceAllString(message, "")), err
}

// Confirming a pending commit-confirm started via Configure(...,
// confirmTime > 0) is done through ConfigFileConfirm (POSTs to
// /config-file, not /configure) - see that method's doc comment for
// why. There is deliberately no /configure-based confirm method here:
// real VyOS's /configure endpoint requires a non-empty 'path' on every
// command with no exception for the confirm pseudo-op, so a pathless
// {"op":"confirm"} sent there is rejected outright.
