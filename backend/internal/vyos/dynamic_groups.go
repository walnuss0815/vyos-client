package vyos

import (
	"context"
	"errors"
	"strconv"
	"strings"
)

// DynamicGroupMember is an address that a firewall rule has added to a
// dynamic group. This is personal data: don't log it.
type DynamicGroupMember struct {
	Group   string `json:"group"`
	Address string `json:"address"`
	// ExpiresSeconds is missing if the address stays in the group.
	ExpiresSeconds *int `json:"expiresSeconds,omitempty"`
}

var errUnknownFirewallGroups = errors.New("vyos: unexpected answer for the firewall groups")

// ShowDynamicGroupMembers returns the members of all dynamic firewall groups.
func (c *Client) ShowDynamicGroupMembers(ctx context.Context) ([]DynamicGroupMember, error) {
	out, err := c.Show(ctx, []string{"firewall", "group"})
	if err != nil {
		return nil, withoutOutput(err, "the firewall groups")
	}
	members := []DynamicGroupMember{}
	// VyOS prints nothing at all without any groups.
	if strings.TrimSpace(out) == "" {
		return members, nil
	}
	rows, ok := parseKnownTable(out, "Name", "Type", "Members")
	if !ok {
		return nil, errUnknownFirewallGroups
	}
	group, dynamic := "", false
	for _, row := range rows {
		// Further members and references of a group have lines without a name.
		if row["Name"] != "" {
			group, dynamic = row["Name"], strings.HasSuffix(row["Type"], "(dynamic)")
		}
		if !dynamic || row["Members"] == "" || row["Members"] == "N/D" {
			continue
		}
		member := DynamicGroupMember{Group: group, Address: row["Members"]}
		if seconds, err := strconv.Atoi(row["Expires"]); err == nil {
			member.ExpiresSeconds = &seconds
		}
		members = append(members, member)
	}
	return members, nil
}
