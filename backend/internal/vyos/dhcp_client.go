package vyos

import (
	"context"
	"errors"
	"strings"
)

// DHCPClientLease is what a DHCP server has given to an interface of the
// router. It has the public address of the user: don't log it.
type DHCPClientLease struct {
	Interface string `json:"interface"`
	Address   string `json:"address"`
	// Active is whether the interface has the address at the moment.
	Active      bool     `json:"active"`
	Routers     []string `json:"routers"`
	NameServers []string `json:"nameServers"`
	Server      string   `json:"server"`
	// Expiry is as VyOS prints it, with the time zone of the router.
	Expiry string `json:"expiry"`
}

var errUnknownDHCPClientLeases = errors.New("vyos: unexpected answer for the leases of the DHCP client")

// ShowDHCPClientLeases returns the leases of all interfaces. One that never got
// an answer is not in the list. The time of the last update is left out, because
// VyOS prints a wrong one after a change of the time zone.
func (c *Client) ShowDHCPClientLeases(ctx context.Context) ([]DHCPClientLease, error) {
	out, err := c.Show(ctx, []string{"dhcp", "client", "leases"})
	if err != nil {
		return nil, withoutOutput(err, "the leases of the DHCP client")
	}
	leases := []DHCPClientLease{}
	for _, line := range strings.Split(out, "\n") {
		if strings.TrimSpace(line) == "" {
			continue
		}
		if name, ok := strings.CutPrefix(line, "Interface "); ok {
			leases = append(leases, DHCPClientLease{
				Interface: strings.TrimSpace(name), Routers: []string{}, NameServers: []string{},
			})
			continue
		}
		if len(leases) == 0 {
			return nil, errUnknownDHCPClientLeases
		}
		lease := &leases[len(leases)-1]
		if value, ok := strings.CutPrefix(line, "IP address "); ok {
			if fields := strings.Fields(value); len(fields) > 0 {
				lease.Address = fields[0]
				lease.Active = fields[len(fields)-1] == "[Active]"
			}
		} else if value, ok := strings.CutPrefix(line, "Router "); ok {
			lease.Routers = strings.Fields(value)
		} else if value, ok := strings.CutPrefix(line, "Name Server "); ok {
			lease.NameServers = strings.Fields(value)
		} else if value, ok := strings.CutPrefix(line, "DHCP Server "); ok {
			lease.Server = strings.TrimSpace(value)
		} else if value, ok := strings.CutPrefix(line, "Expiry "); ok {
			lease.Expiry = strings.TrimSpace(value)
		}
	}
	return leases, nil
}
