package vyos

import (
	"context"
	"errors"
	"strings"
)

// GeoIPDatabase tells whether the router has the database with the addresses
// of all countries.
type GeoIPDatabase struct {
	Present bool `json:"present"`
	// Modified is when it was last changed, as VyOS lists it, such as
	// "Dec 24 00:15" or "Nov 11 2025".
	Modified string `json:"modified,omitempty"`
}

// Where versions of VyOS keep the database, the newest first.
var geoIPDatabaseFiles = [][2]string{
	{"/var/cache/vyos", "geoip-lookup.db"},
	{"/usr/share/vyos-geoip", "dbip-country-lite.csv.gz"},
}

// VyOS creates an empty database of 16 kB if there is none. Real ones have
// several MB.
const minGeoIPDatabaseBytes = 1024 * 1024

var errUnknownGeoIPDatabase = errors.New("vyos: unexpected answer for the directory of the GeoIP database")

// ShowGeoIPDatabase looks for the GeoIP database. No command of VyOS tells
// anything about it, so this lists the directories that it can be in.
func (c *Client) ShowGeoIPDatabase(ctx context.Context) (*GeoIPDatabase, error) {
	for _, file := range geoIPDatabaseFiles {
		out, err := c.Show(ctx, []string{"file", file[0]})
		if err != nil {
			return nil, err
		}
		if strings.HasSuffix(strings.TrimSpace(out), "not found.") {
			continue
		}
		listing, _, err := ParseShowFile(file[0], out)
		if err != nil || listing == nil {
			return nil, errUnknownGeoIPDatabase
		}
		for _, entry := range listing.Entries {
			size, ok := parseHumanBytes(entry.Size)
			if entry.Name == file[1] && ok && size >= minGeoIPDatabaseBytes {
				return &GeoIPDatabase{Present: true, Modified: entry.Modified}, nil
			}
		}
	}
	return &GeoIPDatabase{}, nil
}
