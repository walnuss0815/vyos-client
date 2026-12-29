package vyos

import (
	"context"
	"regexp"
	"strconv"
	"strings"
)

// Hits is what a rule has matched since its counter was last reset.
type Hits struct {
	Packets int64 `json:"packets"`
	Bytes   int64 `json:"bytes"`
}

// RuleHits has the hits by rule number. A firewall ruleset also has
// "default" for its default action. Disabled rules are missing.
type RuleHits map[string]Hits

// Such as `ipv4 Firewall "input filter"` or `ipv6 Firewall "name GUESTS"`.
var firewallHitsTitle = regexp.MustCompile(`^(ipv[46]) Firewall "([^"]+)"\n`)

// ShowFirewallHits returns the hits of all IPv4 and IPv6 rulesets by their
// path below `firewall`, such as "ipv4 input filter" or "ipv6 name GUESTS".
// Asking for a single one takes VyOS just as long. Without a firewall, there
// are none.
func (c *Client) ShowFirewallHits(ctx context.Context) (map[string]RuleHits, error) {
	text, err := c.Show(ctx, []string{"firewall"})
	if err != nil {
		return nil, err
	}
	rulesets := map[string]RuleHits{}
	for _, section := range strings.Split(text, "\n"+strings.Repeat("-", 33)+"\n") {
		if title := firewallHitsTitle.FindStringSubmatch(section); title != nil {
			rulesets[title[1]+" "+title[2]] = parseRuleHits(section)
		}
	}
	return rulesets, nil
}

// ShowNATHits returns the hits of the "source" or "destination" rules of "nat"
// or "nat66". Without any, there are none.
func (c *Client) ShowNATHits(ctx context.Context, nat, kind string) (RuleHits, error) {
	text, err := c.Show(ctx, []string{nat, kind, "statistics"})
	if err != nil {
		return nil, err
	}
	return parseRuleHits(text), nil
}

// parseRuleHits leaves out rows without readable numbers: no hits are
// something else than unknown ones.
func parseRuleHits(table string) RuleHits {
	hits := RuleHits{}
	for _, row := range parseTabulateTable(table) {
		packets, packetsErr := strconv.ParseInt(row["Packets"], 10, 64)
		bytes, bytesErr := strconv.ParseInt(row["Bytes"], 10, 64)
		if row["Rule"] == "" || packetsErr != nil || bytesErr != nil {
			continue
		}
		hits[row["Rule"]] = Hits{Packets: packets, Bytes: bytes}
	}
	return hits
}
