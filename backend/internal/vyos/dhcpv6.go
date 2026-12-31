package vyos

import (
	"context"
	"errors"
	"strings"
)

// DHCPv6Lease is an address or a prefix that the DHCPv6 server has given to
// a device. This is personal data: don't log it.
type DHCPv6Lease struct {
	// Address is a prefix such as 2001:db8::/56 if Delegated is set.
	Address   string `json:"address"`
	Delegated bool   `json:"delegated"`
	// Pool is the shared-network-name.
	Pool     string `json:"pool"`
	Hostname string `json:"hostname"`
	// Device is the MAC address, or the DUID if VyOS doesn't know it.
	Device string `json:"device"`
	// Vendor is set by the API from the list of vendors, only for a MAC address.
	Vendor string `json:"vendor,omitempty"`
	// DUID identifies the device in a reservation, unlike the MAC address also
	// if it uses several network cards.
	DUID      string `json:"duid"`
	State     string `json:"state"`
	Remaining string `json:"remaining"`
}

var errUnknownDHCPv6Leases = errors.New("vyos: unexpected answer for the DHCPv6 leases")

// ShowDHCPv6Leases returns the current leases of the DHCPv6 server in a VRF, or
// with "" of the router's own. Its statistics are not used: they count delegated prefixes as addresses.
func (c *Client) ShowDHCPv6Leases(ctx context.Context, vrf string) ([]DHCPv6Lease, error) {
	command, err := dhcpLeasesCommand("dhcpv6", vrf)
	if err != nil {
		return nil, err
	}
	out, err := c.showService(ctx, command)
	if err != nil {
		return nil, withoutOutput(err, "the DHCPv6 leases")
	}
	rows, ok := parseKnownTable(out, "IPv6 address", "MAC address", "State", "Remaining", "Pool", "Hostname", "Type", "DUID")
	if !ok {
		return nil, errUnknownDHCPv6Leases
	}
	leases := make([]DHCPv6Lease, 0, len(rows))
	for _, row := range rows {
		device := withoutDash(row["MAC address"])
		if device == "" {
			device = withoutDash(row["DUID"])
		}
		leases = append(leases, DHCPv6Lease{
			Address:   row["IPv6 address"],
			Delegated: row["Type"] == "IA_PD" || strings.Contains(row["IPv6 address"], "/"),
			Pool:      row["Pool"],
			Hostname:  withoutDash(row["Hostname"]),
			Device:    device,
			DUID:      withoutDash(row["DUID"]),
			State:     row["State"],
			Remaining: withoutDash(row["Remaining"]),
		})
	}
	return leases, nil
}

// withoutDash is empty for the dash that VyOS prints without a value.
func withoutDash(value string) string {
	if value == "-" {
		return ""
	}
	return value
}
