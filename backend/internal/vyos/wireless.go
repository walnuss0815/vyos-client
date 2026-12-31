package vyos

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"strings"
)

// WirelessNetwork has the devices that are connected to a Wi-Fi interface.
type WirelessNetwork struct {
	Name    string           `json:"name"`
	Devices []WirelessDevice `json:"devices"`
}

// WirelessDevice is a connected device. Its address is personal data: don't
// log it.
type WirelessDevice struct {
	MAC string `json:"mac"`
	// Vendor is set by the API from the list of vendors, see Vendors.Lookup.
	Vendor string `json:"vendor,omitempty"`
	// Signal is in dBm. Nil if the card doesn't tell.
	Signal   *int  `json:"signal,omitempty"`
	Received int64 `json:"received"`
	Sent     int64 `json:"sent"`
}

// Modem is the reception of a mobile modem. What it doesn't tell is empty.
type Modem struct {
	Interface  string `json:"interface"`
	Technology string `json:"technology,omitempty"`
	Signal     string `json:"signal,omitempty"`
	Operator   string `json:"operator,omitempty"`
}

var (
	errUnknownWireless = errors.New("vyos: unexpected answer for the Wi-Fi devices")

	wirelessNamePattern = regexp.MustCompile(`^wlan\d+$`)
	modemNamePattern    = regexp.MustCompile(`^wwan\d+$`)
)

// IsWirelessName reports whether name can be a Wi-Fi interface, not a VLAN of
// one.
func IsWirelessName(name string) bool {
	return wirelessNamePattern.MatchString(name)
}

// IsModemName reports whether name can be the interface of a mobile modem.
func IsModemName(name string) bool {
	return modemNamePattern.MatchString(name)
}

// ShowWirelessDevices returns who is connected to a Wi-Fi interface. For a
// client of another network, that is the access point.
func (c *Client) ShowWirelessDevices(ctx context.Context, name string) ([]WirelessDevice, error) {
	out, err := c.Show(ctx, []string{"interfaces", "wireless", name, "stations"})
	if err != nil {
		return nil, withoutOutput(err, "the Wi-Fi devices")
	}
	rows, ok := parseKnownTable(out, "Station", "Signal", "RX bytes", "TX bytes")
	if !ok {
		return nil, errUnknownWireless
	}
	devices := []WirelessDevice{}
	for _, row := range rows {
		device := WirelessDevice{MAC: row["Station"]}
		if signal, err := strconv.Atoi(row["Signal"]); err == nil {
			device.Signal = &signal
		}
		device.Received, _ = strconv.ParseInt(row["RX bytes"], 10, 64)
		device.Sent, _ = strconv.ParseInt(row["TX bytes"], 10, 64)
		devices = append(devices, device)
	}
	return devices, nil
}

// ShowModem returns the reception of a modem, or nil if it doesn't answer.
// Older versions print what the modem says in a format of its own, which is
// left out.
func (c *Client) ShowModem(ctx context.Context, name string) (*Modem, error) {
	out, err := c.Show(ctx, []string{"interfaces", "wwan", name, "signal"})
	if err != nil {
		return nil, withoutOutput(err, "the state of the modem")
	}
	modem := Modem{Interface: name}
	for line := range strings.Lines(out) {
		label, value, _ := strings.Cut(line, ":")
		value = strings.TrimSpace(value)
		if value == "n/a" {
			continue
		}
		switch label {
		case "Access technology":
			modem.Technology = value
		case "Signal quality":
			modem.Signal = value
		case "Operator":
			modem.Operator = value
		}
	}
	if modem == (Modem{Interface: name}) {
		return nil, nil
	}
	return &modem, nil
}
