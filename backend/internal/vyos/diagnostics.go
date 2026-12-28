package vyos

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/netip"
	"regexp"
	"strings"
	"time"
)

// Who is pinged and traced is personal data: errors here never contain the
// target or what VyOS printed, because they are logged.
var (
	// ErrPingUnavailable is returned by versions of VyOS without /ping. It
	// is missing on 2026.03 and older.
	ErrPingUnavailable = errors.New("vyos: this version has no ping in its API")
	// ErrUnknownHost is returned if the router can't resolve a name.
	ErrUnknownHost = errors.New("vyos: unknown host")

	errUnknownPing       = errors.New("vyos: unexpected answer for a ping")
	errUnknownTraceroute = errors.New("vyos: unexpected answer for a traceroute")

	hostNamePattern = regexp.MustCompile(`^[A-Za-z0-9_]([A-Za-z0-9_-]*[A-Za-z0-9_])?(\.[A-Za-z0-9_]([A-Za-z0-9_-]*[A-Za-z0-9_])?)*\.?$`)
)

const (
	// MaxPingCount is the limit of VyOS.
	MaxPingCount = 10

	// PingTimeout is for ten packets without an answer, which take 20
	// seconds, and 10 more if no DNS server answers.
	PingTimeout = time.Minute
	// TracerouteTimeout is long because VyOS looks up the name of each hop.
	// If no DNS server answers, 23 hops took almost 3 minutes.
	TracerouteTimeout = 4 * time.Minute

	maxHostNameLength = 253
)

// IsDiagnosticsTarget reports whether target is an address or can be the name
// of a host. VyOS puts it into a command line, so nothing else may get there.
func IsDiagnosticsTarget(target string) bool {
	if address, err := netip.ParseAddr(target); err == nil {
		// A zone can contain anything.
		return address.Zone() == ""
	}
	return len(target) <= maxHostNameLength && hostNamePattern.MatchString(target)
}

type pingOp struct {
	Op    string `json:"op"`
	Host  string `json:"host"`
	Count int    `json:"count"`
}

// Ping returns what ping prints, also if the target doesn't answer. The target
// must be an IsDiagnosticsTarget.
func (c *Client) Ping(ctx context.Context, target string, count int) (string, error) {
	var out string
	err := c.doWithClient(ctx, c.withTimeout(PingTimeout), "/ping", pingOp{Op: "ping", Host: target, Count: count}, &out)
	var apiErr *APIError
	if errors.As(err, &apiErr) && apiErr.StatusCode == http.StatusNotFound {
		return "", ErrPingUnavailable
	}
	if err != nil {
		return "", withMessage(err, "VyOS could not ping this target.")
	}
	if strings.HasPrefix(out, "ping: Unknown host") {
		return "", ErrUnknownHost
	}
	if strings.TrimSpace(out) == "" || strings.HasPrefix(out, "Traceback") {
		return "", errUnknownPing
	}
	return out, nil
}

// Hop is a router on the way to the target of a traceroute, or the target.
type Hop struct {
	Number int `json:"number"`
	// Host is empty if the hop didn't answer.
	Host string `json:"host"`
	// Milliseconds is missing if the hop didn't answer. There is only one
	// time, because VyOS sends one packet to each hop.
	Milliseconds *float64 `json:"milliseconds,omitempty"`
}

type tracerouteOp struct {
	Op   string `json:"op"`
	Host string `json:"host"`
}

// Traceroute returns the hops to target, which must be an IsDiagnosticsTarget.
// There are none if nothing answered.
func (c *Client) Traceroute(ctx context.Context, target string) ([]Hop, error) {
	var out string
	err := c.doWithClient(ctx, c.withTimeout(TracerouteTimeout), "/traceroute", tracerouteOp{Op: "traceroute", Host: target}, &out)
	var apiErr *APIError
	if errors.As(err, &apiErr) && strings.HasPrefix(apiErr.Message, "Unknown host") {
		return nil, ErrUnknownHost
	}
	if err != nil {
		// VyOS answers with a traceback, which doesn't name the reason.
		return nil, withMessage(err, "VyOS could not trace the way to this target. Check whether the router has a route to it.")
	}
	return parseTraceroute(out)
}

func parseTraceroute(text string) ([]Hop, error) {
	asJSON, ok := pythonToJSON(text)
	if !ok {
		return nil, errUnknownTraceroute
	}
	var answer struct {
		Report *struct {
			Hubs *[]struct {
				Count *int     `json:"count"`
				Host  *string  `json:"host"`
				Last  *float64 `json:"Last"`
			} `json:"hubs"`
		} `json:"report"`
	}
	if json.Unmarshal(asJSON, &answer) != nil || answer.Report == nil || answer.Report.Hubs == nil {
		return nil, errUnknownTraceroute
	}
	hops := []Hop{}
	for _, hub := range *answer.Report.Hubs {
		if hub.Count == nil || hub.Host == nil || hub.Last == nil {
			return nil, errUnknownTraceroute
		}
		hop := Hop{Number: *hub.Count}
		if *hub.Host != "???" {
			hop.Host = *hub.Host
			hop.Milliseconds = hub.Last
		}
		hops = append(hops, hop)
	}
	return hops, nil
}

// withMessage replaces what VyOS answered.
func withMessage(err error, message string) error {
	var apiErr *APIError
	if errors.As(err, &apiErr) {
		return &APIError{StatusCode: apiErr.StatusCode, Message: message}
	}
	return err
}
