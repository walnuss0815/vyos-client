package vyos

import (
	"context"
	"errors"
	"strings"
)

// DownloadedFile tells whether the router has a file that VyOS downloads.
type DownloadedFile struct {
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

var errUnknownListing = errors.New("vyos: unexpected answer for the directory of a downloaded file")

// ShowGeoIPDatabase looks for the GeoIP database. No command of VyOS tells
// anything about it, so this lists the directories that it can be in.
func (c *Client) ShowGeoIPDatabase(ctx context.Context) (*DownloadedFile, error) {
	return c.findDownloadedFile(ctx, geoIPDatabaseFiles, minGeoIPDatabaseBytes)
}

// ShowSuricataRules looks for the rules that Suricata has downloaded. Without
// internet, VyOS replaces them with a few hundred that come with Suricata: 72 kB
// instead of 45 MB. Those don't count.
func (c *Client) ShowSuricataRules(ctx context.Context) (*DownloadedFile, error) {
	return c.findDownloadedFile(ctx, [][2]string{{"/var/lib/suricata/rules", "suricata.rules"}}, 1024*1024)
}

// findDownloadedFile returns the first of files that exists and isn't smaller
// than minBytes.
func (c *Client) findDownloadedFile(ctx context.Context, files [][2]string, minBytes int64) (*DownloadedFile, error) {
	for _, file := range files {
		out, err := c.Show(ctx, []string{"file", file[0]})
		if err != nil {
			return nil, err
		}
		if strings.HasSuffix(strings.TrimSpace(out), "not found.") {
			continue
		}
		listing, _, err := ParseShowFile(file[0], out)
		if err != nil || listing == nil {
			return nil, errUnknownListing
		}
		for _, entry := range listing.Entries {
			size, ok := parseHumanBytes(entry.Size)
			if entry.Name == file[1] && ok && size >= minBytes {
				return &DownloadedFile{Present: true, Modified: entry.Modified}, nil
			}
		}
	}
	return &DownloadedFile{}, nil
}
