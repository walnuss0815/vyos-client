package vyos

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"strings"
)

// LinkChanges is how often the link of an interface went up and down since
// the routing service of the router started. Commits count too.
type LinkChanges struct {
	Ups   int `json:"ups"`
	Downs int `json:"downs"`
	// LastChange is by the clock of the router, which gives no time zone:
	// "2026-12-27 23:28:26". It is empty if there is none.
	LastChange string `json:"lastChange,omitempty"`
	// UpSince is when the link came up, in the same form. It is empty if the
	// link went down after that, or if the time isn't known.
	UpSince string `json:"upSince,omitempty"`
}

var (
	errUnknownLinkChanges = errors.New("vyos: unexpected answer for the link changes")

	// The names of the kernel have up to 15 characters.
	interfaceNamePattern = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9._-]{0,14}$`)

	linkUpsPattern    = regexp.MustCompile(`(?m)^\s*Link ups:\s+(\d+)\s+last: (.*)$`)
	linkDownsPattern  = regexp.MustCompile(`(?m)^\s*Link downs:\s+(\d+)\s+last: (.*)$`)
	linkChangePattern = regexp.MustCompile(`^\d{4}/\d{2}/\d{2} \d{2}:\d{2}:\d{2}`)
)

// IsInterfaceName reports whether name can be the name of an interface. VyOS
// puts it into the command line of a shell, so nothing else may get there.
func IsInterfaceName(name string) bool {
	return interfaceNamePattern.MatchString(name)
}

// ShowLinkChanges asks for one interface, whose name must be an
// IsInterfaceName. The command is one for bridges, but VyOS passes any name on
// to the routing service, which knows all interfaces.
func (c *Client) ShowLinkChanges(ctx context.Context, name string) (LinkChanges, error) {
	out, err := c.Show(ctx, []string{"bridge", name, "detail"})
	if err != nil {
		return LinkChanges{}, err
	}
	ups, downs := linkUpsPattern.FindStringSubmatch(out), linkDownsPattern.FindStringSubmatch(out)
	if ups == nil || downs == nil {
		return LinkChanges{}, errUnknownLinkChanges
	}
	var changes LinkChanges
	changes.Ups, _ = strconv.Atoi(ups[1])
	changes.Downs, _ = strconv.Atoi(downs[1])
	// In this form, the later time is also the greater text. It is "(never)"
	// without a change.
	up, down := linkChangePattern.FindString(ups[2]), linkChangePattern.FindString(downs[2])
	changes.LastChange = strings.ReplaceAll(max(up, down), "/", "-")
	if up >= down {
		changes.UpSince = strings.ReplaceAll(up, "/", "-")
	}
	return changes, nil
}
