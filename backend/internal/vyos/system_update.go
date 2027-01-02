package vyos

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/url"
	"regexp"
)

// SystemUpdate is the version that the configured address offers. VyOS only
// compares whether it differs from the installed one, not which is newer.
type SystemUpdate struct {
	Installed string `json:"installed"`
	Offered   string `json:"offered"`
	// URL is that of the image. It is left out if the versions are the same,
	// or if it contains a password.
	URL string `json:"url,omitempty"`
}

var (
	errUnknownUpdate = errors.New("vyos: unexpected answer for the available updates")

	updateInstalledPattern = regexp.MustCompile(`(?mi)^current version: *(\S+)\s*$`)
	updateOfferedPattern   = regexp.MustCompile(`(?mi)^(?:update available|remote version): *(\S+)\s*$`)
	updateURLPattern       = regexp.MustCompile(`(?m)^Update URL: *(\S+)\s*$`)
	updateHTTPErrorPattern = regexp.MustCompile(`(?m)^HTTP Error: *(\d{3})\b`)
	updateNoAnswerPattern  = regexp.MustCompile(`(?m)^(Connecting|Timeout) error:`)
	updateNotFoundPattern  = regexp.MustCompile(`(?m)^Update not found\s*$`)
)

// CheckSystemUpdate makes the router ask the address in `system update-check
// url`. What VyOS prints can contain that address, and with it a password, so
// none of it gets into an error.
func (c *Client) CheckSystemUpdate(ctx context.Context) (*SystemUpdate, error) {
	out, err := c.showService(ctx, []string{"system", "updates"})
	if err != nil {
		var netErr net.Error
		if errors.As(err, &netErr) && netErr.Timeout() {
			return nil, updateError("VyOS did not answer in time. The router may not be able to reach the update address.")
		}
		return nil, withoutOutput(err, "the available updates")
	}

	if match := updateHTTPErrorPattern.FindStringSubmatch(out); match != nil {
		if match[1] == "404" {
			return nil, updateError("There is no file at the update address (HTTP error 404). Check the address, or try again later.")
		}
		return nil, updateError("The update address answered with the HTTP error " + match[1] + ".")
	}
	if updateNoAnswerPattern.MatchString(out) {
		return nil, updateError("The router could not reach the update address. Check the address, and the router's DNS and internet connection.")
	}
	installed := updateInstalledPattern.FindStringSubmatch(out)
	offered := updateOfferedPattern.FindStringSubmatch(out)
	if updateNotFoundPattern.MatchString(out) || (offered != nil && offered[1] == "None") {
		return nil, updateError("The update address did not name a version. Check whether it is the right one.")
	}
	if installed == nil || offered == nil {
		return nil, errUnknownUpdate
	}

	update := &SystemUpdate{Installed: installed[1], Offered: offered[1]}
	if match := updateURLPattern.FindStringSubmatch(out); match != nil {
		if u, err := url.Parse(match[1]); err == nil && u.Host != "" && u.User == nil {
			update.URL = match[1]
		}
	}
	return update, nil
}

func updateError(message string) error {
	return &APIError{StatusCode: http.StatusUnprocessableEntity, Message: message}
}
