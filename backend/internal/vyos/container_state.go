package vyos

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
)

// ContainerState is the live state of one container. VyOS also reports the
// command line and the labels, which can contain secrets: don't add those.
type ContainerState struct {
	Name string `json:"name"`
	// State is podman's own word, such as "running" or "exited".
	State string `json:"state"`
	// Health is "healthy", "unhealthy" or "starting", or empty without a
	// health check.
	Health string `json:"health,omitempty"`
	// UpFor is how long the container has been running, such as "3 days".
	// The router calculates it, so it doesn't depend on the clock of the
	// browser like the time of the start would.
	UpFor    string `json:"upFor,omitempty"`
	ExitCode int    `json:"exitCode"`
	Restarts int    `json:"restarts"`
}

// podman only has these two in a text for people, such as
// "Up 45 seconds (healthy)" or "Up About an hour".
var (
	containerUpForPattern  = regexp.MustCompile(`^Up ((?:\d+|About an?|Less than a) [a-z]+)\b`)
	containerHealthPattern = regexp.MustCompile(`\((healthy|unhealthy|starting)\)$`)
)

// ShowContainerStates returns the containers that podman has. VyOS removes
// a container when it stops, so a configured one can be missing.
func (c *Client) ShowContainerStates(ctx context.Context) ([]ContainerState, error) {
	text, err := c.Show(ctx, []string{"container", "json"})
	if err != nil {
		return nil, err
	}
	var raw []struct {
		Names    []string `json:"names"`
		State    string   `json:"state"`
		Status   string   `json:"status"`
		ExitCode int      `json:"exit_code"`
		Restarts int      `json:"restarts"`
	}
	if err := json.Unmarshal([]byte(text), &raw); err != nil {
		return nil, fmt.Errorf("vyos: decoding containers: %w", err)
	}

	states := make([]ContainerState, 0, len(raw))
	for _, r := range raw {
		if len(r.Names) == 0 {
			continue
		}
		state := ContainerState{Name: r.Names[0], State: r.State, ExitCode: r.ExitCode, Restarts: r.Restarts}
		if m := containerUpForPattern.FindStringSubmatch(r.Status); m != nil {
			state.UpFor = strings.ToLower(m[1])
		}
		if m := containerHealthPattern.FindStringSubmatch(r.Status); m != nil {
			state.Health = m[1]
		}
		states = append(states, state)
	}
	return states, nil
}
