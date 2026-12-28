package vyos

import (
	"context"
	"strconv"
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
	// Mark is missing if it is 0. Zone is the table of the VRF, if any.
	Mark string `json:"mark,omitempty"`
	Zone string `json:"zone,omitempty"`
}

// Traffic is what a connection has transferred in one direction.
type Traffic struct {
	Packets int64 `json:"packets"`
	Bytes   int64 `json:"bytes"`
}

// NATTranslations are the active ones.
type NATTranslations struct {
	Translations []NATTranslation `json:"translations"`
	// ListsTraffic is whether this version of VyOS lists the traffic of
	// connections, if the router counts it. 2025.11 doesn't.
	ListsTraffic bool `json:"listsTraffic"`
}

// ShowNATTranslations returns the active translations for IPv4, whatever makes
// them: source, destination and static rules, but also the port mappings of
// containers. VyOS doesn't know which rule it was.
//
// `show nat source translations` reads the same table, but leaves out the
// other end of the connection, its state and its traffic.
func (c *Client) ShowNATTranslations(ctx context.Context) (*NATTranslations, error) {
	rows, err := c.showConnectionTable(ctx, "ipv4")
	if err != nil {
		return nil, err
	}
	result := &NATTranslations{Translations: []NATTranslation{}}
	for _, row := range rows {
		_, result.ListsTraffic = row["Original packets"]
		if translation, ok := natTranslation(row); ok {
			result.Translations = append(result.Translations, translation)
		}
	}
	return result, nil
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
		Zone: row["Zone"],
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
	if row["Mark"] != "0" {
		t.Mark = row["Mark"]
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
