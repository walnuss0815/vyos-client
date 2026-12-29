package vyos

import (
	"context"
	"errors"
	"regexp"
	"strings"
)

// IPsecTunnel is the live state of one tunnel of a site-to-site peer. The
// sizes are as VyOS rounds them, such as "1K". They and the time count from
// the last key change.
type IPsecTunnel struct {
	// Name is "<peer>-tunnel-<number>" or "<peer>-vti".
	Name string `json:"name"`
	// State is "up", "down", or empty if VyOS says anything else.
	State    string `json:"state"`
	UpFor    string `json:"upFor,omitempty"`
	Received string `json:"received,omitempty"`
	Sent     string `json:"sent,omitempty"`
}

// Leaves out remote access, L2TP, DMVPN and passthrough policies.
var peerTunnelPattern = regexp.MustCompile(`-(tunnel-\d+|vti)$`)

// ShowIPsecTunnels returns the tunnels of all active site-to-site peers. It
// returns none if IPsec isn't running or if VyOS answers with unknown text.
func (c *Client) ShowIPsecTunnels(ctx context.Context) ([]IPsecTunnel, error) {
	connections, err := c.Show(ctx, []string{"vpn", "ipsec", "connections"})
	if err != nil {
		return nil, err
	}
	sas, err := c.Show(ctx, []string{"vpn", "ipsec", "sa"})
	if err != nil {
		return nil, err
	}

	up := map[string]map[string]string{}
	for _, row := range parseTabulateTable(sas) {
		if row["State"] == "up" {
			up[row["Connection"]] = row
		}
	}

	tunnels := []IPsecTunnel{}
	peerState := ""
	for _, row := range parseTabulateTable(connections) {
		name, state := row["Connection"], row["State"]
		if name == "" {
			continue // more networks of the row above
		}
		// A peer can be called like the tunnel of another one.
		if row["Type"] != "IPsec" {
			peerState = state
			continue
		}
		if !peerTunnelPattern.MatchString(name) {
			continue
		}
		// VyOS leaves the state empty if only other peers are connected.
		if state == "" {
			state = peerState
			if state == "up" {
				state = ""
			}
		}
		if state != "up" && state != "down" {
			state = ""
		}
		tunnel := IPsecTunnel{Name: name, State: state}
		// VyOS looks at only one of several connections to the same peer.
		if sa, ok := up[name]; ok {
			tunnel.State = "up"
			tunnel.UpFor = shownValue(sa["Uptime"])
			tunnel.Received, tunnel.Sent = splitTraffic(sa["Bytes In/Out"])
		}
		tunnels = append(tunnels, tunnel)
	}
	return tunnels, nil
}

// VPNUser is a connected user of a remote access server. This is personal
// data: don't log it.
type VPNUser struct {
	Name          string `json:"name"`
	Address       string `json:"address"`
	RemoteAddress string `json:"remoteAddress"`
	// ConnectedFor and the sizes are as VyOS prints them, in different
	// forms for each server.
	ConnectedFor string `json:"connectedFor"`
	Received     string `json:"received"`
	Sent         string `json:"sent"`
}

var (
	// ErrNotRunning is returned if a service is configured, but doesn't run.
	ErrNotRunning = errors.New("not running")

	errUnknownVPNUsers = errors.New("vyos: unexpected answer for the connected users")

	vpnNotRunningPattern = regexp.MustCompile(`^(IPsec not initialized|IPsec process not running|\w+ server is not running)$`)

	vpnUserPaths = map[string][]string{
		"ipsec":       {"vpn", "ipsec", "remote-access", "summary"},
		"openconnect": {"openconnect-server", "sessions"},
		"l2tp":        {"l2tp-server", "sessions"},
		"pptp":        {"pptp-server", "sessions"},
		"sstp":        {"sstp-server", "sessions"},
		"pppoe":       {"pppoe-server", "sessions"},
		"ipoe":        {"ipoe-server", "sessions"},
	}
)

// IsVPNServer reports whether ShowVPNUsers knows the kind of server.
func IsVPNServer(kind string) bool {
	return vpnUserPaths[kind] != nil
}

// ShowVPNUsers returns the connected users of a kind of server. For IPsec,
// VyOS lists only clients that sign in with a user name.
func (c *Client) ShowVPNUsers(ctx context.Context, kind string) ([]VPNUser, error) {
	out, err := c.showService(ctx, vpnUserPaths[kind])
	if err != nil {
		return nil, withoutOutput(err, "the connected users")
	}
	text := strings.TrimSpace(out)
	if vpnNotRunningPattern.MatchString(text) {
		return nil, ErrNotRunning
	}

	users := []VPNUser{}
	switch kind {
	case "ipsec":
		if text == "No active connections found, aborting" {
			return users, nil
		}
		rows := parseTabulateTable(out)
		if len(rows) == 0 {
			return nil, errUnknownVPNUsers
		}
		sas, err := c.Show(ctx, []string{"vpn", "ipsec", "sa"})
		if err != nil {
			return nil, withoutOutput(err, "the connected users")
		}
		return ipsecUsers(rows, parseTabulateTable(sas))
	case "openconnect":
		if text == "No active openconnect sessions" {
			return users, nil
		}
		rows := parseTabulateTable(out)
		if len(rows) == 0 {
			return nil, errUnknownVPNUsers
		}
		for _, row := range rows {
			if !hasColumns(row, "Username", "IP", "Remote IP") {
				return nil, errUnknownVPNUsers
			}
			users = append(users, VPNUser{
				Name:          shownValue(row["Username"]),
				Address:       shownValue(row["IP"]),
				RemoteAddress: shownValue(row["Remote IP"]),
				ConnectedFor:  shownValue(row["Uptime"]),
				Received:      shownValue(row["RX"]),
				Sent:          shownValue(row["TX"]),
			})
		}
	default:
		rows, ok := parseAccelTable(out)
		if !ok {
			return nil, errUnknownVPNUsers
		}
		for _, row := range rows {
			// Still signing in, or already leaving.
			if strings.HasPrefix(row["state"], "start") || strings.HasPrefix(row["state"], "finish") {
				continue
			}
			addresses := strings.TrimSpace(row["ip"] + " " + row["ip6"])
			users = append(users, VPNUser{
				Name:          row["username"],
				Address:       strings.ReplaceAll(addresses, " ", ", "),
				RemoteAddress: row["calling-sid"],
				ConnectedFor:  row["uptime"],
				Received:      row["rx-bytes"],
				Sent:          row["tx-bytes"],
			})
		}
	}
	return users, nil
}

// ipsecUsers takes the traffic from the list of tunnels. That has no user
// names, and clients behind the same router can look the same there: then
// the traffic stays empty.
func ipsecUsers(rows, sas []map[string]string) ([]VPNUser, error) {
	type client struct{ address, id string }
	clientOf := func(row map[string]string) client { return client{row["Remote Host"], row["Remote ID"]} }

	sessions := map[client]int{}
	for _, row := range rows {
		if !hasColumns(row, "Username", "Tunnel IP", "Remote Host") {
			return nil, errUnknownVPNUsers
		}
		sessions[clientOf(row)]++
	}
	tunnels := map[client][]string{}
	for _, sa := range sas {
		key := client{sa["Remote address"], sa["Remote ID"]}
		tunnels[key] = append(tunnels[key], sa["Bytes In/Out"])
	}

	users := []VPNUser{}
	for _, row := range rows {
		// Signed in, but without a tunnel.
		if row["State"] == "DOWN" {
			continue
		}
		user := VPNUser{
			Name:          row["Username"],
			Address:       row["Tunnel IP"],
			RemoteAddress: row["Remote Host"],
			ConnectedFor:  row["Uptime"],
		}
		if key := clientOf(row); sessions[key] == 1 && len(tunnels[key]) == 1 {
			user.Received, user.Sent = splitTraffic(tunnels[key][0])
		}
		users = append(users, user)
	}
	return users, nil
}

// parseAccelTable parses the table of accel-ppp, with | between the columns
// and + in the line below the header. It reports whether there was one.
func parseAccelTable(text string) ([]map[string]string, bool) {
	lines := strings.Split(strings.TrimRight(text, "\n"), "\n")
	if len(lines) < 2 || !strings.Contains(lines[0], "|") || strings.Trim(lines[1], "-+ ") != "" {
		return nil, false
	}
	headers := splitAccelRow(lines[0], lines[1])
	row := map[string]string{}
	for _, header := range headers {
		row[header] = ""
	}
	if !hasColumns(row, "username", "ip", "calling-sid", "state") {
		return nil, false
	}

	var rows []map[string]string
	for _, line := range lines[2:] {
		if strings.TrimSpace(line) == "" {
			continue
		}
		cells := splitAccelRow(line, lines[1])
		if len(cells) != len(headers) {
			return nil, false
		}
		row := make(map[string]string, len(headers))
		for i, header := range headers {
			row[header] = cells[i]
		}
		rows = append(rows, row)
	}
	return rows, true
}

// splitAccelRow goes by the positions in the separator line only if a value,
// such as a user name, contains a | itself.
func splitAccelRow(line, separator string) []string {
	cells := strings.Split(line, "|")
	if columns := strings.Count(separator, "+") + 1; len(cells) > columns {
		cells = nil
		start := 0
		for i := range separator {
			if separator[i] == '+' && i <= len(line) {
				cells = append(cells, line[start:i])
				start = min(i+1, len(line))
			}
		}
		cells = append(cells, line[start:])
	}
	for i := range cells {
		cells[i] = strings.TrimSpace(cells[i])
	}
	return cells
}

func hasColumns(row map[string]string, names ...string) bool {
	for _, name := range names {
		if _, ok := row[name]; !ok {
			return false
		}
	}
	return true
}

// shownValue is empty for the words that VyOS prints without a value.
func shownValue(value string) string {
	if value == "N/A" || value == "(none)" {
		return ""
	}
	return value
}

func splitTraffic(inOut string) (received, sent string) {
	received, sent, ok := strings.Cut(inOut, "/")
	if !ok || inOut == "N/A" {
		return "", ""
	}
	return received, sent
}

// withoutOutput drops what VyOS printed, because errors are logged and the
// output can contain personal data, such as user names.
func withoutOutput(err error, what string) error {
	var apiErr *APIError
	if errors.As(err, &apiErr) {
		return &APIError{StatusCode: apiErr.StatusCode, Message: "VyOS could not list " + what}
	}
	return err
}
