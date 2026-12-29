package vyos

import (
	"context"
	"errors"
	"regexp"
	"strings"
)

// OpenVPNServer has the connected clients of an OpenVPN server.
type OpenVPNServer struct {
	Name    string          `json:"name"`
	Clients []OpenVPNClient `json:"clients"`
}

// OpenVPNClient is a client that is connected to a server of this router. This
// is personal data: don't log it.
type OpenVPNClient struct {
	// Name is the common name of its certificate. Several can have the same.
	Name          string `json:"name"`
	Address       string `json:"address"`
	RemoteAddress string `json:"remoteAddress"`
	// The sizes are as VyOS rounds them, such as "2.1 KB".
	Received string `json:"received"`
	Sent     string `json:"sent"`
	// ConnectedSince is by the clock of the router: "2026-12-28 23:57:04".
	ConnectedSince string `json:"connectedSince"`
}

var (
	errUnknownOpenVPN = errors.New("vyos: unexpected answer for the OpenVPN clients")

	openVPNStatusPattern = regexp.MustCompile(`(?m)^OpenVPN status on (vtun\d+)$`)
	// Newer versions put the protocol in front of the address.
	openVPNProtocol = regexp.MustCompile(`^(udp|tcp)[46]?(-server)?:`)
)

// ShowOpenVPNServers returns the servers and who is connected. OpenVPN writes
// the list every 30 seconds.
func (c *Client) ShowOpenVPNServers(ctx context.Context) ([]OpenVPNServer, error) {
	out, err := c.Show(ctx, []string{"interfaces", "openvpn", "server"})
	if err == nil && strings.TrimSpace(out) == "" {
		// Older versions have another command, and say nothing to this one.
		out, err = c.Show(ctx, []string{"openvpn", "server"})
	}
	if err != nil {
		return nil, withoutOutput(err, "the OpenVPN clients")
	}
	return parseOpenVPNServers(out)
}

func parseOpenVPNServers(out string) ([]OpenVPNServer, error) {
	servers := []OpenVPNServer{}
	if strings.TrimSpace(out) == "No OpenVPN interfaces configured" {
		return servers, nil
	}
	titles := openVPNStatusPattern.FindAllStringSubmatchIndex(out, -1)
	if len(titles) == 0 {
		return nil, errUnknownOpenVPN
	}
	for i, title := range titles {
		end := len(out)
		if i+1 < len(titles) {
			end = titles[i+1][0]
		}
		rows, ok := parseKnownTable(out[title[1]:end],
			"Client CN", "Remote Host", "Tunnel IP", "TX bytes", "RX bytes", "Connected Since")
		if !ok {
			return nil, errUnknownOpenVPN
		}
		server := OpenVPNServer{Name: out[title[2]:title[3]], Clients: []OpenVPNClient{}}
		for _, row := range rows {
			// Still signing in.
			if row["Client CN"] == "UNDEF" {
				continue
			}
			address := shownValue(row["Tunnel IP"])
			if address == "n/a" {
				address = ""
			}
			server.Clients = append(server.Clients, OpenVPNClient{
				Name:           row["Client CN"],
				Address:        address,
				RemoteAddress:  openVPNProtocol.ReplaceAllString(shownValue(row["Remote Host"]), ""),
				Received:       shownValue(row["RX bytes"]),
				Sent:           shownValue(row["TX bytes"]),
				ConnectedSince: shownValue(row["Connected Since"]),
			})
		}
		servers = append(servers, server)
	}
	return servers, nil
}
