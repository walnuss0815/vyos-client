package vyos

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"strings"
)

// VendorsFile is the list of the IEEE that systemd ships. It is the same on
// all versions of VyOS.
const VendorsFile = "/usr/lib/udev/hwdb.d/20-OUI.hwdb"

// PrivateAddress is what Vendors.Lookup returns for an address that a device
// made up itself.
const PrivateAddress = "Private address"

// ieeeRegistrationAuthority is the "owner" of a block that it has split into
// smaller ones, which have their own entries.
const ieeeRegistrationAuthority = "IEEE Registration Authority"

var (
	errUnknownVendors = errors.New("vyos: the list of vendors has an unexpected form")

	macPattern = regexp.MustCompile(`^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$`)
)

// Vendors tells who made a network device by the start of its MAC address.
// It doesn't change after ParseVendors. Its methods are safe for concurrent use.
type Vendors struct {
	// names has the vendor by the 6, 7 or 9 hex digits in capitals of an entry.
	names map[string]string
}

// ShowVendors reads the list of vendors. Its errors never contain anything of
// the file.
func (c *Client) ShowVendors(ctx context.Context) (*Vendors, error) {
	out, err := c.ShowWithTimeout(ctx, []string{"file", VendorsFile}, fileShowTimeout)
	if err != nil {
		return nil, withoutOutput(err, "the vendors")
	}
	// Not with ParseShowFile, which cuts off files not much larger than this one.
	info, data, found := strings.Cut(out, fileDataHeader+"\n")
	if !found || !strings.HasPrefix(info, fileInfoHeader) {
		return nil, errors.New("vyos: the router has no readable list of vendors")
	}
	return ParseVendors(data)
}

// ParseVendors reads the data of the file, with entries such as
//
//	OUI:000000*
//	 ID_OUI_FROM_DATABASE=XEROX CORPORATION
//
// and ignores the rest.
func ParseVendors(data string) (*Vendors, error) {
	names := map[string]string{}
	// Many prefixes have the same vendor. Names are copied, so that they don't
	// keep all of data alive.
	known := map[string]string{}
	prefix := ""
	for line := range strings.Lines(data) {
		line = strings.TrimRight(line, "\r\n")
		if rest, ok := strings.CutPrefix(line, "OUI:"); ok {
			prefix, _ = strings.CutSuffix(rest, "*")
			if !isVendorPrefix(prefix) {
				prefix = ""
			}
			continue
		}
		name, ok := strings.CutPrefix(line, " ID_OUI_FROM_DATABASE=")
		if !ok || prefix == "" {
			continue
		}
		name = strings.TrimSpace(name)
		if name != "" && name != ieeeRegistrationAuthority {
			if _, seen := known[name]; !seen {
				known[name] = strings.Clone(name)
			}
			names[strings.Clone(prefix)] = known[name]
		}
		prefix = ""
	}
	if len(names) == 0 {
		return nil, errUnknownVendors
	}
	return &Vendors{names: names}, nil
}

func isVendorPrefix(prefix string) bool {
	if len(prefix) != 6 && len(prefix) != 7 && len(prefix) != 9 {
		return false
	}
	for _, r := range prefix {
		if (r < '0' || r > '9') && (r < 'A' || r > 'F') {
			return false
		}
	}
	return true
}

// Len is the number of entries.
func (v *Vendors) Len() int { return len(v.names) }

// Lookup returns the vendor of a MAC address such as 00:50:79:66:68:09, the
// longest entry winning. It returns PrivateAddress for one that a device made
// up itself, and "" for an unknown one, a group address or something that isn't
// a MAC address.
func (v *Vendors) Lookup(mac string) string {
	if v == nil || !macPattern.MatchString(mac) {
		return ""
	}
	digits := strings.ToUpper(strings.ReplaceAll(mac, ":", ""))
	first, _ := strconv.ParseUint(digits[:2], 16, 8)
	switch {
	case first&1 != 0:
		// A group address belongs to no device.
		return ""
	case first&2 != 0:
		return PrivateAddress
	}
	for _, n := range []int{9, 7, 6} {
		if name, ok := v.names[digits[:n]]; ok {
			return name
		}
	}
	return ""
}
