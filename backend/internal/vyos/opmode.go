package vyos

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// Show runs the given operational-mode "show ..." command and returns
// its raw text output, exactly as it would appear on the CLI. Notably,
// path []string{"configuration", "commands"} returns the running
// configuration as flat `set` commands (equivalent to
// `show configuration commands`), which the Config Tree editor's
// "view as set commands" mode uses.
func (c *Client) Show(ctx context.Context, path []string) (string, error) {
	var out string
	if err := c.do(ctx, "/show", pathOp{Op: "show", Path: path}, &out); err != nil {
		return "", err
	}
	return checkRefused(path, out)
}

// ErrRefused is returned if VyOS refuses to run a command for its API. A few
// commands of 2025.11 to 2026.11 run through vyos-sudo.py, which only lets
// users of the group sudo pass. The API runs as root, who isn't one, so VyOS
// answers with a success and the text below. Repeating doesn't help.
var ErrRefused = errors.New("vyos: this version of VyOS refuses the command for its API")

const refusal = "This account is not authorized to run this command"

// checkRefused is the one place that knows the text. Only the whole output
// counts, so that a command that prints it among other things isn't refused.
func checkRefused(path []string, out string) (string, error) {
	if strings.TrimSpace(out) == refusal {
		return "", fmt.Errorf("%w: show %s", ErrRefused, strings.Join(path, " "))
	}
	return out, nil
}

// The whole output, such as "Haproxy is not configured".
var notConfiguredPattern = regexp.MustCompile(`(?i)^[^\n]* not configured( for VRF \S+)?[.!]?$`)

// showService is Show for the state of a service. It returns
// ErrNotConfigured if VyOS says that the service isn't configured, which
// it does with a success and that text as the output.
func (c *Client) showService(ctx context.Context, path []string) (string, error) {
	out, err := c.Show(ctx, path)
	text := out
	var apiErr *APIError
	if errors.As(err, &apiErr) {
		text = apiErr.Message
	}
	if notConfiguredPattern.MatchString(strings.TrimSpace(text)) {
		return "", ErrNotConfigured
	}
	return out, err
}

// ShowWithTimeout is Show, but with timeout used in place of this
// Client's own default (Config.Timeout, 30s if unset) for this one
// call - everything else (base URL, API key, TLS settings) is shared
// with the Client's normal *http.Client via the same underlying
// Transport, just a different Timeout value.
//
// This exists for log-fetching (vyos.ShowLogTail/ShowLogTailBounded):
// unlike every other op-mode command this app calls (all fast and
// effectively bounded in size), a log fetch's duration depends on how
// much matching journal history exists on the router, which varies
// enormously and isn't something this backend can predict or cap for
// most log sources. The default 30s timeout is tuned for this app's
// other, well-bounded calls and is too tight a ceiling for that one -
// a real production incident (a router with substantial log history
// timing out on the default/"system" log source) motivated this.
func (c *Client) ShowWithTimeout(ctx context.Context, path []string, timeout time.Duration) (string, error) {
	client := c.withTimeout(timeout)

	var out string
	if err := c.doWithClient(ctx, client, "/show", pathOp{Op: "show", Path: path}, &out); err != nil {
		return "", err
	}
	return checkRefused(path, out)
}

// Generate runs an operational-mode "generate ..." command.
func (c *Client) Generate(ctx context.Context, path []string) (string, error) {
	var out string
	if err := c.do(ctx, "/generate", pathOp{Op: "generate", Path: path}, &out); err != nil {
		return "", err
	}
	return out, nil
}

// Reset runs an operational-mode "reset ..." command.
func (c *Client) Reset(ctx context.Context, path []string) (string, error) {
	var out string
	if err := c.do(ctx, "/reset", pathOp{Op: "reset", Path: path}, &out); err != nil {
		return "", err
	}
	return out, nil
}

// Reboot reboots the system. path is typically []string{"now"}.
func (c *Client) Reboot(ctx context.Context, path []string) error {
	return c.do(ctx, "/reboot", pathOp{Op: "reboot", Path: path}, nil)
}

// Poweroff powers off the system. path is typically []string{"now"}.
func (c *Client) Poweroff(ctx context.Context, path []string) error {
	return c.do(ctx, "/poweroff", pathOp{Op: "poweroff", Path: path}, nil)
}

// Info calls the unauthenticated GET /info endpoint, which returns
// general system information (version, hostname, banner). Unlike every
// other method on Client, this does not send the API key and can be
// used to power the pre-login screen (e.g. showing the router's
// hostname/banner) or as a lightweight reachability check.
func (c *Client) Info(ctx context.Context) (*InfoResponse, error) {
	return c.infoWith(ctx, c.sendRead)
}

type sender func(httpClient *http.Client, req *http.Request, endpoint string) ([]byte, int, error)

// infoWith is Info with one of the ways to send a request. The gate learns the
// version from every answer, because the router can be upgraded meanwhile.
func (c *Client) infoWith(ctx context.Context, send sender) (*InfoResponse, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/info", nil)
	if err != nil {
		return nil, fmt.Errorf("vyos: building request: %w", err)
	}

	respBody, statusCode, err := send(c.httpClient, req, "/info")
	if err != nil {
		return nil, err
	}

	var info InfoResponse
	if err := decodeEnvelope(respBody, statusCode, &info); err != nil {
		return nil, err
	}
	c.gate.setVersion(info.Version)
	return &info, nil
}
