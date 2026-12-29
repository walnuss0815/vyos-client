package vyos

import (
	"context"
	"strings"
)

// WebproxyLists are the lists of websites that the router has downloaded for
// the URL filter of the web proxy.
type WebproxyLists struct {
	Categories []string `json:"categories"`
	// Modified is when they were downloaded, see DownloadedFile.
	Modified string `json:"modified,omitempty"`
}

const webproxyListDir = "/config/url-filtering/squidguard/db"

// ShowWebproxyLists looks for the downloaded lists. `show webproxy blacklist
// categories` doesn't tell their date, and also has the user's own lists.
func (c *Client) ShowWebproxyLists(ctx context.Context) (*WebproxyLists, error) {
	out, err := c.Show(ctx, []string{"file", webproxyListDir})
	if err != nil {
		return nil, err
	}
	lists := &WebproxyLists{Categories: []string{}}
	if strings.HasSuffix(strings.TrimSpace(out), "not found.") {
		return lists, nil
	}
	listing, _, err := ParseShowFile(webproxyListDir, out)
	if err != nil || listing == nil {
		return nil, errUnknownListing
	}
	for _, entry := range listing.Entries {
		name := strings.TrimSuffix(entry.Name, "/")
		// VyOS keeps the lists of the configuration in local-block-default and so on.
		if !entry.IsDir || name == "local" || strings.HasPrefix(name, "local-") {
			continue
		}
		if len(lists.Categories) == 0 {
			lists.Modified = entry.Modified
		}
		lists.Categories = append(lists.Categories, name)
	}
	return lists, nil
}
