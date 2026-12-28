package vyos

import (
	"cmp"
	"context"
	"errors"
	"slices"
	"strconv"
	"strings"
)

// Process is a program that runs on the router.
type Process struct {
	ID int `json:"id"`
	// Name is cut off after a few characters, with a "+" at the end.
	Name          string  `json:"name"`
	User          string  `json:"user"`
	MemoryBytes   int64   `json:"memoryBytes"`
	MemoryPercent float64 `json:"memoryPercent"`
}

var errUnknownProcesses = errors.New("vyos: unexpected answer for the processes")

// ShowLargestProcesses returns the processes with the most memory, up to limit.
// It doesn't use "show system processes", whose command lines can contain
// passwords. The load on the CPU is always 0 in this output.
func (c *Client) ShowLargestProcesses(ctx context.Context, limit int) ([]Process, error) {
	out, err := c.Show(ctx, []string{"system", "processes", "extensive"})
	if err != nil {
		return nil, withoutOutput(err, "the processes")
	}
	var columns []string
	var processes []Process
	for line := range strings.Lines(out) {
		fields := strings.Fields(line)
		if columns == nil {
			if len(fields) > 0 && fields[0] == "PID" {
				columns = fields
			}
			continue
		}
		if len(fields) == 0 {
			continue
		}
		process, ok := parseProcess(columns, fields)
		if !ok {
			return nil, errUnknownProcesses
		}
		processes = append(processes, process)
	}
	if len(processes) == 0 {
		return nil, errUnknownProcesses
	}
	slices.SortStableFunc(processes, func(a, b Process) int { return cmp.Compare(b.MemoryBytes, a.MemoryBytes) })
	return processes[:min(limit, len(processes))], nil
}

func parseProcess(columns, fields []string) (Process, bool) {
	if len(fields) < len(columns) {
		return Process{}, false
	}
	value := map[string]string{}
	for i, column := range columns {
		// The rest of a line with more fields is never read: if VyOS printed
		// command lines here too, that would be their arguments.
		value[column] = fields[i]
	}
	id, idErr := strconv.Atoi(value["PID"])
	percent, percentErr := strconv.ParseFloat(value["%MEM"], 64)
	// In KiB, unless there is a unit.
	memory := value["RES"]
	if _, err := strconv.Atoi(memory); err == nil {
		memory += "K"
	}
	bytes, ok := parseHumanBytes(memory)
	if idErr != nil || percentErr != nil || !ok || value["USER"] == "" || value["COMMAND"] == "" {
		return Process{}, false
	}
	return Process{ID: id, Name: value["COMMAND"], User: value["USER"], MemoryBytes: bytes, MemoryPercent: percent}, true
}
