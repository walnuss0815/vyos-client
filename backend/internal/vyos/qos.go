package vyos

import (
	"context"
	"fmt"
	"regexp"
	"strings"
)

// QosShaperClassStats is one row of `show qos shaper interface
// <ifname>`'s per-class stats table. Bandwidth/MaxBW/Bytes are kept
// exactly as VyOS's own op-mode script already formatted them (e.g.
// "1.000 Mb", "0  B" - see src/op_mode/qos.py's format_data_type())
// rather than re-parsed into numbers.
//
// IMPORTANT SCOPE NOTE: this command is only useful for interfaces
// whose egress policy is specifically of type `shaper` - confirmed
// directly against src/op_mode/qos.py's get_tc_info(), which is
// hardcoded to look up `qos policy shaper <name>` and only ever reads
// an interface's `egress` binding, never `ingress`. For every other
// policy type (shaper-hfsc, limiter, cake, fq-codel, priority-queue,
// round-robin, rate-control), this command silently returns an empty
// class list rather than an error - VyOS's own op-mode script has no
// equivalent stats view for those types at all, except for cake: see
// ParseQosCakeStatus.
type QosShaperClassStats struct {
	Class     string
	Type      string
	Bandwidth string
	MaxBW     string
	Bytes     string
	Packets   string
	Drops     string
	Queued    string
	// Delay is how long packets wait on average. Only for cake.
	Delay string
}

// QosShaperStatus is a parsed `show qos shaper interface <ifname>`.
type QosShaperStatus struct {
	Interface  string
	PolicyName string
	Classes    []QosShaperClassStats
}

// ParseQosShaperStatus parses `show qos shaper interface <ifname>`'s
// text output: an "Interface: <name>" line, a "Policy Name: <name>"
// line, then a tabulate-formatted class stats table - reusing the
// shared parseTabulateTable helper (see tabulate.go) for the table
// itself. The leading `'-' * 80` divider line VyOS prints above
// "Interface:" is deliberately skipped over (by starting the search
// for the table's own header/separator only after "Policy Name:"),
// since it would otherwise itself look like a tabulate separator line
// to parseTabulateTable and produce garbage.
func ParseQosShaperStatus(raw string) (*QosShaperStatus, error) {
	lines := strings.Split(raw, "\n")
	status := &QosShaperStatus{}
	tableStart := -1

	for i, line := range lines {
		trimmed := strings.TrimSpace(line)
		switch {
		case strings.HasPrefix(trimmed, "Interface:"):
			status.Interface = strings.TrimSpace(strings.TrimPrefix(trimmed, "Interface:"))
		case strings.HasPrefix(trimmed, "Policy Name:"):
			status.PolicyName = strings.TrimSpace(strings.TrimPrefix(trimmed, "Policy Name:"))
			tableStart = i + 1
		}
	}
	if status.Interface == "" || tableStart == -1 || tableStart > len(lines) {
		return nil, fmt.Errorf("vyos: unrecognized 'show qos shaper' output")
	}

	tableText := strings.Join(lines[tableStart:], "\n")
	parsed := parseTabulateTable(tableText)
	status.Classes = make([]QosShaperClassStats, 0, len(parsed))
	for _, v := range parsed {
		status.Classes = append(status.Classes, QosShaperClassStats{
			Class:     v["Class"],
			Type:      v["Type"],
			Bandwidth: v["Bandwidth"],
			MaxBW:     v["Max. BW"],
			Bytes:     v["Bytes"],
			Packets:   v["Pkts"],
			Drops:     v["Drops"],
			Queued:    v["Queued"],
		})
	}
	return status, nil
}

// ShowQosShaperStatus runs `show qos shaper interface <ifname>` and
// parses its per-class stats table - see ParseQosShaperStatus's own
// doc comment for the important "shaper policy type only" scope note.
func (c *Client) ShowQosShaperStatus(ctx context.Context, ifname string) (*QosShaperStatus, error) {
	raw, err := c.Show(ctx, []string{"qos", "shaper", "interface", ifname})
	if err != nil {
		return nil, err
	}
	return ParseQosShaperStatus(raw)
}

var (
	qosCakeSentPattern    = regexp.MustCompile(`^Sent (\d+) bytes (\d+) pkt \(dropped (\d+),`)
	qosCakeBacklogPattern = regexp.MustCompile(`^backlog (\d+)b `)
	qosCakeColumnGap      = regexp.MustCompile(`\s{2,}`)
)

// ParseQosCakeStatus parses `show qos cake interface <ifname>`: the text of
// `tc -s qdisc`, with the totals first and then a table with a column for each
// of the classes that CAKE sorts packets into by their DSCP. The first row of
// the result, "root", are the totals. Bytes are plain numbers here.
//
// VyOS answers with nothing if the interface has no cake policy.
func ParseQosCakeStatus(raw string) ([]QosShaperClassStats, error) {
	if strings.TrimSpace(raw) == "" {
		return []QosShaperClassStats{}, nil
	}
	if !strings.HasPrefix(strings.TrimSpace(raw), "qdisc cake") {
		return nil, fmt.Errorf("vyos: unrecognized 'show qos cake' output")
	}

	classes := []QosShaperClassStats{{Class: "root", Type: "cake"}}
	previous := ""
	for _, line := range strings.Split(raw, "\n") {
		trimmed := strings.TrimSpace(line)
		fields := strings.Fields(trimmed)
		if m := qosCakeSentPattern.FindStringSubmatch(trimmed); m != nil {
			classes[0].Bytes, classes[0].Packets, classes[0].Drops = m[1], m[2], m[3]
		} else if m := qosCakeBacklogPattern.FindStringSubmatch(trimmed); m != nil && len(classes) == 1 {
			classes[0].Queued = m[1]
		} else if len(fields) > 1 && fields[0] == "thresh" {
			for _, name := range qosCakeColumnGap.Split(previous, -1) {
				classes = append(classes, QosShaperClassStats{Class: name, Type: "cake"})
			}
		}
		// The names contain spaces, but the values don't.
		if len(classes) > 1 && len(fields) == len(classes) {
			for i, value := range fields[1:] {
				class := &classes[i+1]
				switch fields[0] {
				case "thresh":
					class.Bandwidth = value
				case "av_delay":
					class.Delay = value
				case "backlog":
					class.Queued = strings.TrimSuffix(value, "b")
				case "pkts":
					class.Packets = value
				case "bytes":
					class.Bytes = value
				case "drops":
					class.Drops = value
				}
			}
		}
		previous = trimmed
	}
	return classes, nil
}

// ShowQosCakeStatus runs `show qos cake interface <ifname>`, see
// ParseQosCakeStatus.
func (c *Client) ShowQosCakeStatus(ctx context.Context, ifname string) ([]QosShaperClassStats, error) {
	raw, err := c.Show(ctx, []string{"qos", "cake", "interface", ifname})
	if err != nil {
		return nil, err
	}
	return ParseQosCakeStatus(raw)
}
