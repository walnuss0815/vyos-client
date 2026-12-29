package vyos

import (
	"context"
	"errors"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// BFDSession is the live state of one BFD session, in any VRF.
type BFDSession struct {
	Peer string `json:"peer"`
	// VRF is empty for the default one.
	VRF       string `json:"vrf,omitempty"`
	Interface string `json:"interface,omitempty"`
	// State is FRR's own word: "up", "down", "init" or "shutdown".
	State string `json:"state"`
	// StateFor is how long the session has been up or down, by the clock of
	// the router: "3 days, 2 hours".
	StateFor string `json:"stateFor,omitempty"`
	// Reason is why the session went down, or empty if FRR has none.
	Reason string `json:"reason,omitempty"`
	// DetectionTime is after how many milliseconds of silence the peer counts
	// as gone. Only known while the session is up, and not on VyOS 2025.11.
	DetectionTime int `json:"detectionTime,omitempty"`
	// Configured is false if a route or a routing protocol has started it.
	Configured bool `json:"configured"`
}

var (
	errUnknownBFDSessions = errors.New("vyos: unexpected answer for the BFD peers")

	bfdPeerPattern   = regexp.MustCompile(`^peer (\S+)(.*)$`)
	bfdOptionPattern = regexp.MustCompile(`(vrf|interface) (\S+)`)
	bfdUnitPattern   = regexp.MustCompile(`(\d+) (\w+)\(s\)`)
)

// ShowBFDSessions returns all sessions, also those that static routes, BGP
// and OSPF have started. VyOS has no JSON for this command.
func (c *Client) ShowBFDSessions(ctx context.Context) ([]BFDSession, error) {
	text, err := c.Show(ctx, []string{"bfd", "peers"})
	if err != nil {
		return nil, err
	}
	header, rest, _ := strings.Cut(strings.TrimSpace(text), "\n")
	if strings.TrimSpace(header) != "BFD Peers:" {
		return nil, errUnknownBFDSessions
	}

	sessions := []BFDSession{}
	for line := range strings.Lines(rest) {
		line = strings.TrimSpace(line)
		if match := bfdPeerPattern.FindStringSubmatch(line); match != nil {
			session := BFDSession{Peer: match[1]}
			for _, option := range bfdOptionPattern.FindAllStringSubmatch(match[2], -1) {
				if option[1] == "interface" {
					session.Interface = option[2]
				} else if option[2] != "default" {
					session.VRF = option[2]
				}
			}
			sessions = append(sessions, session)
			continue
		}
		key, value, ok := strings.Cut(line, ": ")
		if !ok || len(sessions) == 0 {
			continue
		}
		session := &sessions[len(sessions)-1]
		switch key {
		case "Status":
			session.State = value
		case "Uptime", "Downtime":
			session.StateFor = shortBFDTime(value)
		case "Diagnostics":
			if value != "ok" && session.State == "down" {
				session.Reason = value
			}
		case "Detection timeout":
			if ms, err := strconv.Atoi(strings.TrimSuffix(value, "ms")); err == nil && session.State == "up" {
				session.DetectionTime = ms
			}
		case "Peer Type":
			session.Configured = value == "configured"
		}
	}
	slices.SortFunc(sessions, func(a, b BFDSession) int {
		return strings.Compare(a.Peer+" "+a.VRF+" "+a.Interface, b.Peer+" "+b.VRF+" "+b.Interface)
	})
	return sessions, nil
}

// shortBFDTime turns "1 day(s), 2 hour(s), 0 minute(s), 4 second(s)" into
// "1 day, 2 hours".
func shortBFDTime(text string) string {
	var parts []string
	for _, match := range bfdUnitPattern.FindAllStringSubmatch(text, 2) {
		part := match[1] + " " + match[2]
		if match[1] != "1" {
			part += "s"
		}
		parts = append(parts, part)
	}
	return strings.Join(parts, ", ")
}
