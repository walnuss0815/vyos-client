package vyos

import (
	"context"
	"errors"
	"strings"
)

// ErrNothingToConfirm is returned if no commit-confirm timer is running.
var ErrNothingToConfirm = errors.New("vyos: nothing to confirm")

// ErrConfirmPending is returned if nothing was saved, because a commit waits for
// its confirmation.
var ErrConfirmPending = errors.New("vyos: a commit waits for its confirmation")

// ConfigFileSave persists the current running configuration to disk.
// If file is empty, VyOS saves to /config/config.boot. This is the
// app's "Save" action.
//
// It fails with ErrConfirmPending if a commit waits for its confirmation, no
// matter whose it is: once saved, it would stay after the reboot that undoes it.
// The check is part of the commit, so that no other one can come between.
func (c *Client) ConfigFileSave(ctx context.Context, file string) error {
	_, err := c.commit(ctx, "/config-file", func(ctx context.Context) (string, error) {
		if pending, err := c.ConfirmPending(ctx); err != nil {
			return "", err
		} else if pending {
			return "", ErrConfirmPending
		}
		return "", c.doConfig(ctx, "/config-file", configFileOp{Op: "save", File: file}, nil)
	})
	return err
}

// ConfigFileMerge merges the given configuration text into the running
// configuration and commits it. This is not used by the interactive
// pending-changes flow (which uses Configure for that), but is useful
// for bulk import / restore-from-backup style operations exposed
// elsewhere in the UI. Additive only: nodes not present in configText
// are left untouched (VyOS's own "destructive" merge flag - which
// would also remove those - is deliberately not exposed here; see
// ConfigFileLoad for a full-replace alternative).
//
// If confirmTime > 0, a commit-confirm timer is started (see Configure, also
// for the returned text).
func (c *Client) ConfigFileMerge(ctx context.Context, configText string, confirmTime int) (string, error) {
	return c.loadConfig(ctx, configFileOp{Op: "merge", String: configText, ConfirmTime: confirmTime})
}

// ConfigFileLoad replaces the entire candidate configuration with
// configText (VyOS's own `load` semantics - equivalent to running
// `configure` then `load <file>` at the CLI) and commits it. Unlike
// ConfigFileMerge, nodes not present in configText are removed - most
// notably, if configText doesn't include a working `service https`
// setup, this can lock the caller out of the HTTPS API (and therefore
// this app) entirely. Callers should surface that risk prominently
// before invoking this.
//
// If confirmTime > 0, a commit-confirm timer is started (see Configure)
// - strongly recommended here given the lockout risk above, since it
// gives an operator a window to notice and let VyOS auto-revert.
func (c *Client) ConfigFileLoad(ctx context.Context, configText string, confirmTime int) (string, error) {
	return c.loadConfig(ctx, configFileOp{Op: "load", String: configText, ConfirmTime: confirmTime})
}

// ConfigFileConfirm confirms a pending commit-confirm started via
// ConfigFileMerge(..., confirmTime > 0). It fails with ErrNothingToConfirm if
// there is none. That can also be too early: VyOS commits a change of
// `service https` after it has answered, and starts the timer after that.
func (c *Client) ConfigFileConfirm(ctx context.Context) error {
	var out string
	// Without commit, so that nothing can hold it up.
	if err := c.doConfig(ctx, "/config-file", confirmOp{Op: "confirm"}, &out); err != nil {
		return err
	}
	// VyOS reports this as a success.
	if strings.Contains(out, "No confirm pending") {
		return ErrNothingToConfirm
	}
	c.timerDueUntil.Store(0)
	return nil
}

// ConfigFileLoadFile replaces the entire candidate configuration with
// the contents of file (VyOS reads and parses it itself, unlike
// ConfigFileLoad's inline-text variant) and commits it - same
// full-replace semantics and lockout risk as ConfigFileLoad, see its
// own doc comment. Used for "rollback to the last saved configuration"
// (internal/api/config_handlers.go's handleRollback), pointed at
// /config/config.boot: this app never fetches or reformats that
// file's content itself, since it doesn't have (and doesn't need) a
// parser for VyOS's own config-file syntax - VyOS already has one.
//
// If confirmTime > 0, a commit-confirm timer is started (see
// Configure) - strongly recommended here too: the saved configuration
// being rolled back to isn't automatically risk-free just because it
// was saved before (it may be exactly what an operator committed a
// fix over), so the same auto-revert safety net applies.
func (c *Client) ConfigFileLoadFile(ctx context.Context, file string, confirmTime int) (string, error) {
	return c.loadConfig(ctx, configFileOp{Op: "load", File: file, ConfirmTime: confirmTime})
}

// loadConfig sends a load or a merge. If VyOS rejects it, it keeps the loaded
// configuration in the session that all requests share, and the next commit
// would apply it. /configure has no way to discard it, but does so when it
// gets an operation that it doesn't know.
func (c *Client) loadConfig(ctx context.Context, op configFileOp) (string, error) {
	return c.commitChange(ctx, "/config-file", func(ctx context.Context) (string, error) {
		return c.loadOrDiscard(ctx, op)
	})
}

// loadOrDiscard is loadConfig for the inside of a commit.
func (c *Client) loadOrDiscard(ctx context.Context, op configFileOp) (string, error) {
	message, err := c.sendChange(ctx, "/config-file", op, op.ConfirmTime)
	var apiErr *APIError
	if errors.As(err, &apiErr) {
		_ = c.doConfig(ctx, "/configure", configureSingle{Op: "discard", Path: []string{"system"}}, nil)
	}
	return message, err
}
