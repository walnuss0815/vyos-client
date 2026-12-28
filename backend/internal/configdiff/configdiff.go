// Package configdiff compares configuration files of VyOS. Everything it
// returns has its secrets masked, and its errors never quote the files.
package configdiff

import (
	"cmp"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"

	"github.com/walnuss0815/vyos-client/backend/internal/mask"
)

// Line is a setting that only one of two configurations has: the words of
// its path, and its value as the last one.
type Line struct {
	Added bool     `json:"added"`
	Words []string `json:"words"`
}

// Diff returns what has to be removed from and added to one configuration to
// get another one. It compares the real values, so a changed secret is there
// as a removed and an added line. Comments and the order of values don't
// count.
func Diff(from, to string) ([]Line, error) {
	old, err := parse(from)
	if err != nil {
		return nil, err
	}
	updated, err := parse(to)
	if err != nil {
		return nil, err
	}

	lines := append(missingIn(updated, old, false), missingIn(old, updated, true)...)
	// Before sorting, since the order would say something about the secrets.
	for i := range lines {
		lines[i].Words = mask.Words(lines[i].Words)
	}
	slices.SortFunc(lines, func(a, b Line) int {
		lastA, lastB := len(a.Words)-1, len(b.Words)-1
		if c := slices.CompareFunc(a.Words[:lastA], b.Words[:lastB], compareWords); c != 0 {
			return c
		}
		if a.Added != b.Added {
			if b.Added {
				return -1
			}
			return 1
		}
		return compareWords(a.Words[lastA], b.Words[lastB])
	})
	return lines, nil
}

// Matches reports whether a configuration has the same settings as a tree in
// the form of VyOS's showConfig. Comments don't count.
func Matches(text string, tree any) (bool, error) {
	parsed, err := parse(text)
	if err != nil {
		return false, err
	}
	settings := map[string]bool{}
	addSettings(settings, tree, nil)
	if len(settings) != len(parsed.settings) {
		return false, nil
	}
	for key := range parsed.settings {
		if !settings[key] {
			return false, nil
		}
	}
	return true, nil
}

func addSettings(settings map[string]bool, node any, path []string) {
	switch value := node.(type) {
	case map[string]any:
		if len(value) == 0 {
			settings[key(path)] = true
		}
		for name, child := range value {
			addSettings(settings, child, append(path, name))
		}
	case []any:
		for _, v := range value {
			addSettings(settings, v, path)
		}
	default:
		// VyOS writes a tab like this into its files.
		text := strings.ReplaceAll(fmt.Sprint(value), "\t", `\t`)
		settings[key(append(path, text))] = true
	}
}

// Redact masks the secrets of the given configurations in a text about them,
// such as an error of VyOS.
func Redact(text string, configs ...string) (string, error) {
	secrets := map[string]bool{}
	for _, config := range configs {
		parsed, err := parse(config)
		if err != nil {
			return "", err
		}
		for _, words := range parsed.settings {
			for i, word := range mask.Words(words) {
				if word != words[i] && words[i] != "" {
					secrets[words[i]] = true
					// As Python quotes it.
					secrets[strings.ReplaceAll(words[i], `\`, `\\`)] = true
				}
			}
		}
	}
	// The longest first, because a secret can contain another one.
	for _, secret := range slices.SortedFunc(maps.Keys(secrets), func(a, b string) int {
		return cmp.Compare(len(b), len(a))
	}) {
		text = strings.ReplaceAll(text, secret, mask.MaskPlaceholder)
	}
	return text, nil
}

func missingIn(other, config *config, added bool) []Line {
	lines := []Line{}
	for key, words := range config.settings {
		// An empty node that has settings in the other one isn't missing there.
		if _, ok := other.settings[key]; !ok && !other.nodes[key] {
			lines = append(lines, Line{Added: added, Words: words})
		}
	}
	return lines
}

// compareWords puts numbers first, in their own order, for the numbers of rules.
func compareWords(a, b string) int {
	numA, errA := strconv.Atoi(a)
	numB, errB := strconv.Atoi(b)
	switch {
	case errA == nil && errB == nil:
		return cmp.Or(cmp.Compare(numA, numB), cmp.Compare(a, b))
	case errA == nil:
		return -1
	case errB == nil:
		return 1
	}
	return cmp.Compare(a, b)
}

// config is a parsed configuration, by the joined words.
type config struct {
	// settings are the leaves with each of their values, and the empty nodes.
	settings map[string][]string
	nodes    map[string]bool
}

func key(words []string) string { return strings.Join(words, "\x00") }

// parse reads the format of /config/config.boot. VyOS writes one node or value
// per line and doesn't escape quotes, so a value ends with the line. Whatever
// doesn't fit this is an error, since it couldn't be masked reliably.
func parse(text string) (*config, error) {
	parsed := &config{settings: map[string][]string{}, nodes: map[string]bool{}}
	var path []string
	// The length of path outside of each open node, and whether it is empty.
	type node struct {
		outside int
		empty   bool
	}
	var open []node
	inComment := false

	for i, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		unreadable := fmt.Errorf("line %d of the configuration can't be read", i+1)
		switch {
		case inComment || strings.HasPrefix(line, "/*"):
			inComment = !strings.HasSuffix(line, "*/")
			continue
		case line == "" || strings.HasPrefix(line, "//"):
			continue
		case line == "}":
			if len(open) == 0 {
				return nil, unreadable
			}
			closed := open[len(open)-1]
			if closed.empty {
				parsed.settings[key(path)] = slices.Clone(path)
			}
			path, open = path[:closed.outside], open[:len(open)-1]
			continue
		}

		if len(open) > 0 {
			open[len(open)-1].empty = false
		}
		head, isNode := strings.CutSuffix(line, " {")
		name, rest, hasRest := strings.Cut(head, " ")
		if name == "" || strings.ContainsAny(name, `"'{}`) {
			return nil, unreadable
		}
		words := append(slices.Clone(path), name)
		if hasRest {
			// Only the names of nodes are written without quotes if they have spaces.
			value, ok := unquote(rest)
			if !ok && (!isNode || strings.ContainsAny(rest, `"'{}`)) {
				return nil, unreadable
			}
			words = append(words, value)
		}
		if !isNode {
			if len(open) == 0 {
				return nil, unreadable
			}
			parsed.settings[key(words)] = words
			continue
		}
		open = append(open, node{outside: len(path), empty: true})
		path = words
		parsed.nodes[key(path)] = true
	}
	if len(open) > 0 || inComment {
		return nil, fmt.Errorf("the configuration is incomplete")
	}
	return parsed, nil
}

// unquote returns the value and whether it is a single one. Without quotes, it
// must not contain anything that would need them.
func unquote(value string) (string, bool) {
	for _, quote := range []string{`"`, `'`} {
		if inner, ok := strings.CutPrefix(value, quote); ok {
			return strings.CutSuffix(inner, quote)
		}
	}
	return value, value != "" && !strings.ContainsAny(value, " \t\"'{}")
}
