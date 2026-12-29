package vyos

import (
	"context"
	"errors"
	"regexp"
	"strings"
)

// VPPInterface is an interface in the VPP dataplane.
type VPPInterface struct {
	// Name is the one from the configuration.
	Name string `json:"name"`
	Up   bool   `json:"up"`
}

// VPPStatus says whether VPP runs. Without a problem, it does.
type VPPStatus struct {
	// Problem is VyOS's own text, such as why VPP doesn't run.
	Problem    string         `json:"problem,omitempty"`
	Interfaces []VPPInterface `json:"interfaces"`
}

var (
	errUnknownVPPStatus = errors.New("vyos: unexpected answer for the state of VPP")

	vppProblemPattern = regexp.MustCompile(`^VPP (is not running|is restarting|configuration failed)`)
	// VPP has names of its own for the interfaces that aren't network cards.
	vppNamePattern = regexp.MustCompile(`^(BondEthernet|loop|gre|ipip|vxlan_tunnel)(\d+(?:\.\d+)?)$`)
	vppNames       = map[string]string{
		"BondEthernet": "vppbond", "loop": "vpplo", "gre": "vppgre", "ipip": "vppipip", "vxlan_tunnel": "vppvxlan",
	}
)

// ShowVPPStatus returns the interfaces of VPP and what is wrong with it. VyOS
// also has `show vpp status`, but only in versions after 2026.11.
func (c *Client) ShowVPPStatus(ctx context.Context) (*VPPStatus, error) {
	out, err := c.showService(ctx, []string{"interfaces", "vpp"})
	if err != nil {
		var apiErr *APIError
		if !errors.As(err, &apiErr) || !vppProblemPattern.MatchString(strings.TrimSpace(apiErr.Message)) {
			return nil, withoutOutput(err, "the interfaces of VPP")
		}
		out = apiErr.Message
	}
	out = strings.TrimSpace(out)
	status := &VPPStatus{Interfaces: []VPPInterface{}}
	if vppProblemPattern.MatchString(out) {
		status.Problem = out
		return status, nil
	}

	rows, ok := parseKnownTable(out, "Kernel", "Dataplane", "Type")
	if !ok {
		return nil, errUnknownVPPStatus
	}
	if strings.HasPrefix(out, "Failed to load at boot:") {
		status.Problem, _, _ = strings.Cut(out, "\n\n")
	}
	for _, row := range rows {
		name := row["Dataplane"]
		// Further addresses of the row above, the other end of an interface in
		// the kernel, or VPP's own placeholder.
		if name == "" || row["Kernel"] != "" || row["Type"] == "local" {
			continue
		}
		if match := vppNamePattern.FindStringSubmatch(name); match != nil {
			name = vppNames[match[1]] + match[2]
		}
		up := row["S/L"] == "u/u" || row["State"] == "up"
		status.Interfaces = append(status.Interfaces, VPPInterface{Name: name, Up: up})
	}
	return status, nil
}
