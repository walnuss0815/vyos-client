package vyos

import (
	"context"
	"net/netip"
	"slices"
	"strconv"
	"strings"
)

// NATTranslation is a connection whose source or destination the router
// translates now, for IPv4. This is personal data: don't log it.
type NATTranslation struct {
	AddressConnection
	// Sent is from the source, Received the answers. Both are missing if the
	// router doesn't count for this connection.
	Sent     *Traffic `json:"sent,omitempty"`
	Received *Traffic `json:"received,omitempty"`
	// ExpiresSeconds is the time until the router forgets the connection if
	// it stays quiet. It is missing for one that a flowtable has taken over.
	ExpiresSeconds *int `json:"expiresSeconds,omitempty"`
}

// Traffic is what a connection has transferred in one direction.
type Traffic struct {
	Packets int64 `json:"packets"`
	Bytes   int64 `json:"bytes"`
}

// NATKind is which end of a connection is translated.
type NATKind string

const (
	SourceNAT      NATKind = "source"
	DestinationNAT NATKind = "destination"
)

// NATFilter selects translations. Its zero value selects all of them.
type NATFilter struct {
	Kind NATKind
	// Address is one before or after NAT, of either end.
	Address netip.Addr
	// Port is likewise, and doesn't have to be the one of Address: this way,
	// the address of a client and the port of a server find its connections.
	Port uint16
	// Protocol is the name as VyOS writes it, such as "tcp", in any case.
	Protocol string
}

// NATTranslations are the active ones.
type NATTranslations struct {
	// Tracked is how many IPv4 connections the router tracks altogether, also
	// without NAT.
	Tracked int `json:"tracked"`
	// Total is how many translations match the filter. Translations has only
	// the first.
	Total        int              `json:"total"`
	Translations []NATTranslation `json:"translations"`
	// ListsTraffic is whether this version of VyOS lists the traffic of
	// connections, if the router counts it. 2025.11 doesn't.
	ListsTraffic bool `json:"listsTraffic"`
	// CountsTraffic is whether the router counted the traffic of any
	// translation, also of those that the filter leaves out.
	CountsTraffic bool `json:"countsTraffic"`
}

// ShowNATTranslations returns up to limit active translations for IPv4,
// whatever makes them: source, destination and static rules, but also the port
// mappings of containers. VyOS doesn't know which rule it was, and can only
// list all connections.
//
// `show nat source translations` reads the same table, but leaves out the
// other end of the connection, its state and its traffic.
func (c *Client) ShowNATTranslations(ctx context.Context, filter NATFilter, limit int) (*NATTranslations, error) {
	rows, err := c.showConnectionTable(ctx, "ipv4")
	if err != nil {
		return nil, err
	}
	result := &NATTranslations{Tracked: len(rows), Translations: []NATTranslation{}}
	for _, row := range rows {
		_, result.ListsTraffic = row["Original packets"]
		translation, ok := natTranslation(row)
		if !ok {
			continue
		}
		result.CountsTraffic = result.CountsTraffic || translation.Sent != nil
		if !filter.matches(translation) {
			continue
		}
		result.Total++
		if len(result.Translations) < limit {
			result.Translations = append(result.Translations, translation)
		}
	}
	return result, nil
}

func (f NATFilter) matches(t NATTranslation) bool {
	if f.Kind == SourceNAT && t.TranslatedSource == "" || f.Kind == DestinationNAT && t.TranslatedDestination == "" {
		return false
	}
	if f.Protocol != "" && !strings.EqualFold(f.Protocol, t.Protocol) {
		return false
	}
	ends := []string{t.Source, t.Destination, t.TranslatedSource, t.TranslatedDestination}
	if f.Address.IsValid() {
		address := f.Address.Unmap()
		if !slices.ContainsFunc(ends, func(end string) bool {
			_, ok := connectionEnd(end, t.Protocol, address)
			return ok
		}) {
			return false
		}
	}
	if f.Port != 0 {
		port := ":" + strconv.Itoa(int(f.Port))
		return slices.ContainsFunc(ends, func(end string) bool { return strings.HasSuffix(end, port) })
	}
	return true
}

// natTranslation reports whether the connection is translated: without NAT,
// the answers come from where it was opened to, and go to who opened it.
func natTranslation(row map[string]string) (NATTranslation, bool) {
	t := NATTranslation{
		AddressConnection: AddressConnection{
			Protocol:    row["Protocol"],
			State:       row["State"],
			Source:      row["Original src"],
			Destination: row["Original dst"],
		},
	}
	if row["Reply dst"] != t.Source {
		t.TranslatedSource = row["Reply dst"]
	}
	if row["Reply src"] != t.Destination {
		t.TranslatedDestination = row["Reply src"]
	}
	if t.TranslatedSource == "" && t.TranslatedDestination == "" {
		return t, false
	}
	// VyOS prints 0 if it doesn't count. A connection has at least the packet
	// that opened it.
	if sent := traffic(row, "Original"); sent != nil && sent.Packets > 0 {
		t.Sent, t.Received = sent, traffic(row, "Reply")
	}
	if seconds, err := strconv.Atoi(row["Timeout"]); err == nil {
		t.ExpiresSeconds = &seconds
	}
	return t, true
}

func traffic(row map[string]string, direction string) *Traffic {
	packets, packetsErr := strconv.ParseInt(row[direction+" packets"], 10, 64)
	bytes, bytesErr := strconv.ParseInt(row[direction+" bytes"], 10, 64)
	if packetsErr != nil || bytesErr != nil {
		return nil
	}
	return &Traffic{Packets: packets, Bytes: bytes}
}
