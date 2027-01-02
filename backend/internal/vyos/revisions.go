package vyos

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// Revision is a configuration that VyOS keeps in its archive. The newest one,
// number 0, is the running configuration. All numbers shift with each commit.
type Revision struct {
	Number int `json:"number"`
	// Time is when it was committed, by the clock of the router.
	Time string `json:"time"`
	User string `json:"user"`
	// Via is VyOS's word for the way, such as "vyos-http-api", "cli" or "init".
	Via string `json:"via"`
}

// A comment on a commit has a line of its own, without a number.
var revisionPattern = regexp.MustCompile(
	`(?m)^ *(\d+) +(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) +by (\S.*?) +via (\S.*?) *$`)

// ShowRevisions returns the revisions, newest first. It fails with
// ErrNotConfigured if VyOS doesn't keep any at the moment: the list is
// outdated then.
//
// After the number of revisions was lowered, VyOS still lists all of them, but
// the files above the limit are gone or belong to other commits.
func (c *Client) ShowRevisions(ctx context.Context) ([]Revision, error) {
	text, err := c.Show(ctx, []string{"system", "commit"})
	if err != nil {
		return nil, err
	}
	if strings.HasPrefix(strings.TrimSpace(text), "commit-revisions is not configured") {
		return nil, ErrNotConfigured
	}
	revisions := []Revision{}
	for _, m := range revisionPattern.FindAllStringSubmatch(text, -1) {
		if number, err := strconv.Atoi(m[1]); err == nil && number == len(revisions) {
			revisions = append(revisions, Revision{Number: number, Time: m[2], User: m[3], Via: m[4]})
		}
	}
	limit, err := c.ReturnValue(ctx, []string{"system", "config-management", "commit-revisions"})
	if err != nil && !IsEmptyPath(err) {
		return nil, err
	}
	if n, err := strconv.Atoi(limit); err == nil && n > 0 && n < len(revisions) {
		revisions = revisions[:n]
	}
	return revisions, nil
}

// ShowRevision returns the whole configuration of a revision, with all secrets
// in plain text. Its errors don't contain anything of what VyOS answered.
func (c *Client) ShowRevision(ctx context.Context, number int) (string, error) {
	text, err := c.Show(ctx, []string{"system", "commit", "file", strconv.Itoa(number)})
	var apiErr *APIError
	if errors.As(err, &apiErr) {
		return "", fmt.Errorf("vyos: revision %d can't be read (http %d)", number, apiErr.StatusCode)
	}
	if err != nil {
		return "", err
	}
	// VyOS answers with a success and an error text if there is no such
	// revision. Each configuration ends with its version.
	if !strings.Contains(text, "config-version:") {
		return "", fmt.Errorf("vyos: revision %d has no configuration", number)
	}
	return text, nil
}

// NotLoadedError is why LoadRevision has stopped before the load.
type NotLoadedError struct{ Err error }

func (e *NotLoadedError) Error() string { return "vyos: revision not loaded: " + e.Err.Error() }
func (e *NotLoadedError) Unwrap() error { return e.Err }

// LoadRevision replaces the running configuration with a revision, like
// ConfigFileLoad. Before that, check gets the text of the revision and the
// current list, and can refuse with an error.
//
// It loads that text and not the file of the revision: any commit, such as from
// the command line, can shift the numbers until VyOS opens the file. The list is
// read after the text, so if its numbers are still right, the text is too.
func (c *Client) LoadRevision(ctx context.Context, number, confirmTime int, check func(text string, revisions []Revision) error) (string, error) {
	return c.commitChange(ctx, "/config-file", func(work context.Context) (string, error) {
		text, textErr := c.ShowRevision(work, number)
		revisions, err := c.ShowRevisions(work)
		if err == nil {
			err = check(text, revisions)
		}
		if err == nil {
			err = textErr
		}
		if err == nil {
			// Nobody waits for the answer any more.
			err = ctx.Err()
		}
		if err != nil {
			return "", &NotLoadedError{err}
		}
		message, err := c.loadOrDiscard(work, configFileOp{Op: "load", String: text, ConfirmTime: confirmTime})
		if IsTooLarge(err) {
			file := fmt.Sprintf("/config/archive/config.boot.%d.gz", number)
			return c.loadOrDiscard(work, configFileOp{Op: "load", File: file, ConfirmTime: confirmTime})
		}
		return message, err
	})
}
