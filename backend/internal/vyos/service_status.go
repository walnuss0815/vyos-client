package vyos

import (
	"context"
	"errors"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// NTPStatus says whether the clock of the router follows a time server.
type NTPStatus struct {
	// State is "synced", "unsynced", "local" while the router only follows its
	// own clock, or empty if VyOS doesn't say it clearly.
	State string `json:"state"`
	// Source is the full name of the server that the clock follows.
	Source  string      `json:"source,omitempty"`
	Sources []NTPSource `json:"sources"`
}

// NTPSource is a server that the router asks for the time. Its name comes
// from a reverse lookup, so it can differ from the one in the configuration.
type NTPSource struct {
	Name string `json:"name"`
	// Truncated is set if VyOS has cut the end of the name off.
	Truncated bool `json:"truncated,omitempty"`
	// State is one of ntpSourceStates, or empty.
	State string `json:"state"`
}

// DynamicDNSResult is what happened to one host name.
type DynamicDNSResult struct {
	// Hostname is empty on releases that don't say it.
	Hostname   string `json:"hostname"`
	IPv4       string `json:"ipv4"`
	IPv4Status string `json:"ipv4Status"`
	IPv6       string `json:"ipv6"`
	IPv6Status string `json:"ipv6Status"`
	// LastUpdate is in the time zone of the router. The start of 1970 means
	// that there was none.
	LastUpdate string `json:"lastUpdate"`
}

type DNSForwardingStatus struct {
	Entries    int `json:"entries"`
	MaxEntries int `json:"maxEntries"`
	// Size is as VyOS prints it: "8.14 kbytes".
	Size string `json:"size"`
}

type LLDPNeighbor struct {
	Device     string `json:"device"`
	LocalPort  string `json:"localPort"`
	RemotePort string `json:"remotePort"`
	// Platform is cut by VyOS after 37 characters.
	Platform string `json:"platform"`
}

// The ID that chrony gives the router's own clock.
const ntpLocalClock = "7F7F0101"

var (
	errUnknownNTPStatus           = errors.New("vyos: unexpected answer for the NTP status")
	errUnknownDynamicDNSStatus    = errors.New("vyos: unexpected answer for the dynamic DNS status")
	errUnknownDNSForwardingStatus = errors.New("vyos: unexpected answer for the DNS forwarding status")
	errUnknownLLDPNeighbors       = errors.New("vyos: unexpected answer for the LLDP neighbors")

	ntpReferencePattern = regexp.MustCompile(`(?m)^Reference ID\s*: ([0-9A-F]{8}) \((.*)\)\s*$`)
	ntpLeapPattern      = regexp.MustCompile(`(?m)^Leap status\s*: (.+?)\s*$`)
	ntpSourcePattern    = regexp.MustCompile(`^[\^=#](.)\s(\S+)\s+\d+\s`)

	ntpSourceStates = map[string]string{
		"*": "current", "+": "combined", "-": "notCombined", "?": "unusable", "x": "wrong", "~": "variable",
	}
)

// ShowNTPStatus returns whether the router's clock is in sync, and its sources.
func (c *Client) ShowNTPStatus(ctx context.Context) (*NTPStatus, error) {
	system, err := c.Show(ctx, []string{"ntp", "system"})
	if err != nil {
		return nil, withoutOutput(err, "the NTP status")
	}
	if strings.TrimSpace(system) == "NTP service is not enabled." {
		return nil, ErrNotConfigured
	}
	reference := ntpReferencePattern.FindStringSubmatch(system)
	leap := ntpLeapPattern.FindStringSubmatch(system)
	if reference == nil || leap == nil {
		return nil, errUnknownNTPStatus
	}
	out, err := c.Show(ctx, []string{"ntp", "sources"})
	if err != nil {
		return nil, withoutOutput(err, "the NTP sources")
	}
	sources, ok := parseNTPSources(out)
	if !ok {
		return nil, errUnknownNTPStatus
	}

	status := &NTPStatus{Sources: sources}
	switch leap[1] {
	case "Not synchronised":
		status.State = "unsynced"
	case "Normal", "Insert second", "Delete second":
		if reference[1] == ntpLocalClock {
			status.State = "local"
			break
		}
		status.State = "synced"
		status.Source = reference[2]
	}
	for i, source := range sources {
		if source.State == "current" && source.Truncated && strings.HasPrefix(status.Source, source.Name) {
			sources[i].Name, sources[i].Truncated = status.Source, false
		}
	}
	return status, nil
}

func parseNTPSources(text string) ([]NTPSource, bool) {
	legend, table, ok := strings.Cut(text, "\n====")
	if !ok || !strings.Contains(legend, "Name/IP address") {
		return nil, false
	}
	sources := []NTPSource{}
	for _, line := range strings.Split(table, "\n")[1:] {
		if strings.TrimSpace(line) == "" {
			continue
		}
		match := ntpSourcePattern.FindStringSubmatch(line)
		if match == nil {
			return nil, false
		}
		name, truncated := strings.CutSuffix(match[2], ">")
		sources = append(sources, NTPSource{Name: name, Truncated: truncated, State: ntpSourceStates[match[1]]})
	}
	return sources, true
}

// ShowDynamicDNSStatus returns the last result for each host name. Some
// releases print a blank row for a host without a result. These are kept,
// because their number tells whether a result can be assigned to a host.
func (c *Client) ShowDynamicDNSStatus(ctx context.Context) ([]DynamicDNSResult, error) {
	out, err := c.showService(ctx, []string{"dns", "dynamic", "status"})
	if err != nil {
		return nil, withoutOutput(err, "the dynamic DNS status")
	}
	rows, ok := parseKnownTable(out, "Hostname", "IPv4 address", "IPv4 status", "IPv6 address", "IPv6 status", "Last update")
	if !ok {
		return nil, errUnknownDynamicDNSStatus
	}
	results := make([]DynamicDNSResult, 0, len(rows))
	for _, row := range rows {
		results = append(results, DynamicDNSResult{
			Hostname:   row["Hostname"],
			IPv4:       row["IPv4 address"],
			IPv4Status: row["IPv4 status"],
			IPv6:       row["IPv6 address"],
			IPv6Status: row["IPv6 status"],
			LastUpdate: row["Last update"],
		})
	}
	lines := strings.Split(strings.TrimSuffix(out, "\n"), "\n")
	for _, line := range lines[slices.IndexFunc(lines, isTabulateSeparatorLine)+1:] {
		if strings.TrimSpace(line) == "" {
			results = append(results, DynamicDNSResult{})
		}
	}
	return results, nil
}

// ShowDNSForwardingStatus returns how full the cache is. VyOS prints no hits.
func (c *Client) ShowDNSForwardingStatus(ctx context.Context) (*DNSForwardingStatus, error) {
	out, err := c.showService(ctx, []string{"dns", "forwarding", "statistics"})
	if err != nil {
		return nil, withoutOutput(err, "the DNS forwarding status")
	}
	rows, ok := parseKnownTable(out, "Cache entries", "Max cache entries", "Cache size")
	if !ok || len(rows) != 1 {
		return nil, errUnknownDNSForwardingStatus
	}
	entries, entriesErr := strconv.Atoi(rows[0]["Cache entries"])
	maxEntries, maxErr := strconv.Atoi(rows[0]["Max cache entries"])
	if entriesErr != nil || maxErr != nil {
		return nil, errUnknownDNSForwardingStatus
	}
	return &DNSForwardingStatus{Entries: entries, MaxEntries: maxEntries, Size: rows[0]["Cache size"]}, nil
}

// ShowLLDPNeighbors returns the devices that have introduced themselves.
func (c *Client) ShowLLDPNeighbors(ctx context.Context) ([]LLDPNeighbor, error) {
	out, err := c.showService(ctx, []string{"lldp", "neighbors"})
	if err != nil {
		return nil, withoutOutput(err, "the LLDP neighbors")
	}
	neighbors := []LLDPNeighbor{}
	// VyOS prints nothing at all if there are none.
	if strings.TrimSpace(out) == "" {
		return neighbors, nil
	}
	rows, ok := parseKnownTable(out, "Device", "Local Port", "Platform", "Remote Port")
	if !ok {
		return nil, errUnknownLLDPNeighbors
	}
	for _, row := range rows {
		// The second line of a platform with a line break.
		if row["Local Port"] == "" && len(neighbors) > 0 {
			last := &neighbors[len(neighbors)-1]
			last.Platform = strings.TrimSpace(last.Platform + " " + row["Platform"])
			continue
		}
		neighbors = append(neighbors, LLDPNeighbor{
			Device:     row["Device"],
			LocalPort:  row["Local Port"],
			RemotePort: row["Remote Port"],
			Platform:   row["Platform"],
		})
	}
	return neighbors, nil
}
