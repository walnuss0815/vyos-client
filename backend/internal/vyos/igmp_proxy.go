package vyos

import (
	"context"
	"errors"
	"strconv"
	"strings"
)

// IGMPProxyStatus is what the IGMP proxy forwards now.
type IGMPProxyStatus struct {
	// Running is false if the proxy is paused or has given up, such as
	// without an address on the upstream interface.
	Running    bool                 `json:"running"`
	Interfaces []IGMPProxyInterface `json:"interfaces"`
	Groups     []MulticastGroup     `json:"groups"`
}

// IGMPProxyInterface counts the multicast traffic of an interface since the
// proxy was started.
type IGMPProxyInterface struct {
	Name       string `json:"name"`
	PacketsIn  int64  `json:"packetsIn"`
	PacketsOut int64  `json:"packetsOut"`
	// BytesIn and BytesOut are as VyOS prints them: "998.00 B".
	BytesIn  string `json:"bytesIn"`
	BytesOut string `json:"bytesOut"`
}

// MulticastGroup is a group that the router receives on an interface, or with
// PIM one that a device there wants. On the upstream interface of the proxy,
// these are what the devices behind it watch.
type MulticastGroup struct {
	Interface string `json:"interface"`
	Address   string `json:"address"`
}

var errUnknownIGMPProxy = errors.New("vyos: unexpected answer for the IGMP proxy")

// ShowIGMPProxy returns ErrNotConfigured without an IGMP proxy.
func (c *Client) ShowIGMPProxy(ctx context.Context) (*IGMPProxyStatus, error) {
	out, err := c.showService(ctx, []string{"ip", "multicast", "interface"})
	if err != nil {
		return nil, err
	}
	status := &IGMPProxyStatus{Interfaces: []IGMPProxyInterface{}, Groups: []MulticastGroup{}}
	switch strings.TrimSpace(out) {
	case "IGMP proxy is not running.":
		return status, nil
	case "":
		// It runs, but has no interface yet.
		status.Running = true
		return status, nil
	}
	rows, ok := parseKnownTable(out, "Interface", "PktsIn", "PktsOut", "BytesIn", "BytesOut")
	if !ok {
		return nil, errUnknownIGMPProxy
	}
	status.Running = true
	for _, row := range rows {
		in, inErr := strconv.ParseInt(row["PktsIn"], 10, 64)
		sent, sentErr := strconv.ParseInt(row["PktsOut"], 10, 64)
		if inErr != nil || sentErr != nil {
			return nil, errUnknownIGMPProxy
		}
		status.Interfaces = append(status.Interfaces, IGMPProxyInterface{
			Name: row["Interface"], PacketsIn: in, PacketsOut: sent, BytesIn: row["BytesIn"], BytesOut: row["BytesOut"],
		})
	}

	out, err = c.Show(ctx, []string{"ip", "multicast", "group"})
	if err != nil {
		return nil, err
	}
	rows, ok = parseKnownTable(out, "Interface", "Address")
	if !ok {
		return nil, errUnknownIGMPProxy
	}
	for _, row := range rows {
		if isRoutedGroup(row["Address"]) {
			status.Groups = append(status.Groups, MulticastGroup{Interface: row["Interface"], Address: row["Address"]})
		}
	}
	return status, nil
}
