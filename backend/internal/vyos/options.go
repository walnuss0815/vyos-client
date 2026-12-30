package vyos

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// OptionsFile is where VyOS keeps the list of its own configuration options.
const OptionsFile = "/usr/lib/python3/dist-packages/vyos/xml_ref/cache.py"

// minOptions is far below what any version has (more than 12,000). A shorter
// list would make nearly everything look missing.
const minOptions = 1000

// OptionTree has the options below a node by their name. The content of a list
// is below the name "*", which stands for the names of its entries.
type OptionTree map[string]OptionTree

// Len counts the options at all levels.
func (t OptionTree) Len() int {
	count := 0
	for name, below := range t {
		if name != "*" {
			count++
		}
		count += below.Len()
	}
	return count
}

var errUnknownOptions = errors.New("vyos: the list of options has an unexpected form")

// ShowOptions returns all configuration options that this version of VyOS has.
// Its errors never contain anything of the file.
func (c *Client) ShowOptions(ctx context.Context) (OptionTree, error) {
	out, err := c.ShowWithTimeout(ctx, []string{"file", OptionsFile}, fileShowTimeout)
	var apiErr *APIError
	if errors.As(err, &apiErr) {
		return nil, fmt.Errorf("vyos: no list of options, the API answered with status %d", apiErr.StatusCode)
	}
	if err != nil {
		return nil, err
	}
	return parseOptions(out)
}

func parseOptions(out string) (OptionTree, error) {
	// Not with ParseShowFile, which cuts off files not much larger than this one.
	info, data, found := strings.Cut(out, fileDataHeader+"\n")
	if !found || !strings.HasPrefix(info, fileInfoHeader) {
		return nil, errors.New("vyos: the router has no readable list of options")
	}
	literal, found := strings.CutPrefix(data, "reference = ")
	if !found {
		return nil, errUnknownOptions
	}
	asJSON, ok := pythonToJSON(literal)
	if !ok {
		return nil, errUnknownOptions
	}
	var reference map[string]any
	if json.Unmarshal(asJSON, &reference) != nil {
		return nil, errUnknownOptions
	}
	tree, ok := optionsBelow(reference)
	if !ok {
		return nil, errUnknownOptions
	}
	if count := tree.Len(); count < minOptions {
		return nil, fmt.Errorf("vyos: the list of options has only %d entries", count)
	}
	return tree, nil
}

func optionsBelow(node map[string]any) (OptionTree, bool) {
	tree := OptionTree{}
	for name, value := range node {
		if name == "node_data" || name == "component_version" {
			continue
		}
		child, _ := value.(map[string]any)
		data, _ := child["node_data"].(map[string]any)
		below, ok := optionsBelow(child)
		if !ok {
			return nil, false
		}
		switch data["node_type"] {
		case "tag":
			tree[name] = OptionTree{"*": below}
		case "other", "leaf":
			tree[name] = below
		default:
			return nil, false
		}
	}
	return tree, true
}
