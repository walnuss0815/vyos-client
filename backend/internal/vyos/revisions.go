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

// LoadRevision replaces the running configuration with a revision, like
// ConfigFileLoadFile.
func (c *Client) LoadRevision(ctx context.Context, number, confirmTime int) error {
	return c.ConfigFileLoadFile(ctx, fmt.Sprintf("/config/archive/config.boot.%d.gz", number), confirmTime)
}
