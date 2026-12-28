package vyos

import (
	"context"
	"errors"
	"strconv"
	"strings"
)

var errUnknownConnections = errors.New("vyos: unexpected answer for the number of connections")

// CountConnections returns how many connections the router tracks. VyOS has
// no command for it, but can show this file of the kernel. How many are
// possible can't be read this way.
func (c *Client) CountConnections(ctx context.Context) (int, error) {
	_, file, err := c.ShowFile(ctx, "/proc/net/stat/nf_conntrack")
	if err != nil {
		return 0, err
	}
	if file == nil {
		return 0, errUnknownConnections
	}
	// A line for each CPU, all with the same total in the first column.
	header, lines, _ := strings.Cut(file.Content, "\n")
	columns, values := strings.Fields(header), strings.Fields(lines)
	if len(columns) == 0 || columns[0] != "entries" || len(values) == 0 {
		return 0, errUnknownConnections
	}
	count, err := strconv.ParseInt(values[0], 16, 64)
	if err != nil {
		return 0, errUnknownConnections
	}
	return int(count), nil
}
