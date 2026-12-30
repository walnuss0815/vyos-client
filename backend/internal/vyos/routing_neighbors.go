package vyos

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/netip"
	"slices"
	"strings"
	"time"
)

// BGPNeighbor is the live state of one BGP neighbor.
type BGPNeighbor struct {
	// VRF is empty for the router itself.
	VRF string `json:"vrf"`
	// Name is the address, or the interface of a neighbor that is
	// configured by its interface.
	Name     string `json:"name"`
	RemoteAS int64  `json:"remoteAs"`
	// State is FRR's own word, such as "Established" or "Active".
	State    string `json:"state"`
	ShutDown bool   `json:"shutDown"`
	// UpFor is how long the session has been established, as the router
	// writes it: "00:01:38", "1d02h33m" or "02w3d04h".
	UpFor string `json:"upFor,omitempty"`
	// LastReset is why the session went down. Empty while it is
	// established or shut down.
	LastReset string `json:"lastReset,omitempty"`
	// Families are the prefixes of an established session.
	Families []BGPNeighborFamily `json:"families"`
}

// BGPNeighborFamily counts the prefixes of one address family.
type BGPNeighborFamily struct {
	// Name is FRR's own, such as "ipv4Unicast".
	Name     string `json:"name"`
	Received int64  `json:"received"`
	// Sent is nil if nothing is exchanged in this family.
	Sent *int64 `json:"sent,omitempty"`
}

// bgpNeighborJSON is what FRR writes about a neighbor.
type bgpNeighborJSON struct {
	RemoteAS  int64  `json:"remoteAs"`
	State     string `json:"bgpState"`
	ShutDown  bool   `json:"adminShutDown"`
	UpFor     string `json:"bgpTimerUpString"`
	LastReset string `json:"lastResetDueTo"`
	Families  map[string]struct {
		Received int64  `json:"acceptedPrefixCounter"`
		Sent     *int64 `json:"sentPrefixCounter"`
	} `json:"addressFamilyInfo"`
}

// ShowBGPNeighbors returns all neighbors that FRR knows in all VRFs, also those
// that connected from a listen range. Without BGP there are none.
func (c *Client) ShowBGPNeighbors(ctx context.Context) ([]BGPNeighbor, error) {
	text, err := c.Show(ctx, []string{"bgp", "vrf", "all", "neighbors", "json"})
	if err != nil {
		return nil, err
	}
	var vrfs map[string]map[string]json.RawMessage
	if err := json.Unmarshal([]byte(text), &vrfs); err != nil {
		return nil, fmt.Errorf("vyos: decoding BGP neighbors: %w", err)
	}

	neighbors := []BGPNeighbor{}
	for _, vrf := range slices.Sorted(maps.Keys(vrfs)) {
		for _, name := range slices.Sorted(maps.Keys(vrfs[vrf])) {
			if name == "vrfId" || name == "vrfName" {
				continue // They are next to the neighbors.
			}
			var raw bgpNeighborJSON
			if err := json.Unmarshal(vrfs[vrf][name], &raw); err != nil {
				return nil, fmt.Errorf("vyos: decoding the BGP neighbor %s: %w", name, err)
			}
			neighbors = append(neighbors, newBGPNeighbor(vrf, name, raw))
		}
	}
	return neighbors, nil
}

func newBGPNeighbor(vrf, name string, raw bgpNeighborJSON) BGPNeighbor {
	if vrf == "default" {
		vrf = ""
	}
	neighbor := BGPNeighbor{
		VRF: vrf, Name: name, RemoteAS: raw.RemoteAS, State: raw.State, ShutDown: raw.ShutDown,
		Families: []BGPNeighborFamily{},
	}
	if raw.State == "Established" {
		neighbor.UpFor = raw.UpFor
		for _, family := range slices.Sorted(maps.Keys(raw.Families)) {
			counters := raw.Families[family]
			neighbor.Families = append(neighbor.Families,
				BGPNeighborFamily{Name: family, Received: counters.Received, Sent: counters.Sent})
		}
	} else if !raw.ShutDown {
		neighbor.LastReset = raw.LastReset
	}
	return neighbor
}

// OSPFNeighbor is the live state of one neighbor of OSPF or OSPFv3. A router
// has several if it is on several interfaces.
type OSPFNeighbor struct {
	// RouterID is empty for a configured neighbor that hasn't answered yet.
	RouterID  string `json:"routerId"`
	Interface string `json:"interface"`
	// State is the state as OSPFv2 writes it, such as "Full" or "2-Way".
	State string `json:"state"`
	// Role is "DR", "BDR" or "DROther", or empty on links without these roles.
	Role string `json:"role,omitempty"`
	// StateFor is how long the neighbor has been in the state, as the router
	// writes it for OSPFv3: "00:01:38" or "1d02:33:04".
	StateFor string `json:"stateFor,omitempty"`
}

// ospfNeighborCommand asks for the neighbors in a VRF, or with "" for those of
// the router itself.
func ospfNeighborCommand(vrf string, protocol ...string) ([]string, error) {
	if vrf == "" {
		return append(protocol, "neighbor"), nil
	}
	if !IsVRFName(vrf) {
		return nil, fmt.Errorf("vyos: invalid VRF name %q", vrf)
	}
	return append(protocol, "vrf", vrf, "neighbor"), nil
}

// ShowOSPFNeighbors returns ErrNotConfigured if OSPF doesn't run in the VRF.
func (c *Client) ShowOSPFNeighbors(ctx context.Context, vrf string) ([]OSPFNeighbor, error) {
	command, err := ospfNeighborCommand(vrf, "ip", "ospf")
	if err != nil {
		return nil, err
	}
	text, err := c.Show(ctx, append(command, "json"))
	if err != nil {
		return nil, err
	}
	type answer struct {
		Neighbors map[string][]struct {
			// State is the state and the role, such as "Full/DR" or "Full/-".
			State     string `json:"nbrState"`
			UpTime    *int64 `json:"upTimeInMsec"`
			Interface string `json:"ifaceName"`
		} `json:"neighbors"`
	}
	var raw answer
	if vrf == "" {
		err = json.Unmarshal([]byte(text), &raw)
	} else {
		var vrfs map[string]answer
		err = json.Unmarshal([]byte(text), &vrfs)
		raw = vrfs[vrf]
	}
	if err != nil {
		return nil, fmt.Errorf("vyos: decoding OSPF neighbors: %w", err)
	}
	if raw.Neighbors == nil {
		return nil, ErrNotConfigured
	}

	neighbors := []OSPFNeighbor{}
	for _, id := range slices.Sorted(maps.Keys(raw.Neighbors)) {
		for _, r := range raw.Neighbors[id] {
			neighbor := newOSPFNeighbor(id, r.Interface, r.State)
			if r.UpTime != nil {
				neighbor.StateFor = formatUpTime(time.Duration(*r.UpTime) * time.Millisecond)
			}
			neighbors = append(neighbors, neighbor)
		}
	}
	return neighbors, nil
}

// ShowOSPFv3Neighbors returns ErrNotConfigured if OSPFv3 doesn't run in the
// VRF. VyOS has no JSON for this command.
func (c *Client) ShowOSPFv3Neighbors(ctx context.Context, vrf string) ([]OSPFNeighbor, error) {
	command, err := ospfNeighborCommand(vrf, "ipv6", "ospfv3")
	if err != nil {
		return nil, err
	}
	text, err := c.Show(ctx, command)
	if err != nil {
		return nil, err
	}
	text = strings.TrimSpace(text)
	if text == "% OSPFv3 instance not found" {
		return nil, ErrNotConfigured
	}

	// Neighbor ID     Pri    DeadTime    State/IfState         Duration I/F[State]
	// 10.0.0.2          1    00:00:33     Full/DR              00:00:41 eth1[BDR]
	header, rows, _ := strings.Cut(text, "\n")
	if strings.Join(strings.Fields(header), " ") != "Neighbor ID Pri DeadTime State/IfState Duration I/F[State]" {
		return nil, fmt.Errorf("vyos: unexpected OSPFv3 neighbors: %q", header)
	}
	neighbors := []OSPFNeighbor{}
	for line := range strings.Lines(rows) {
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		if len(fields) != 6 {
			return nil, fmt.Errorf("vyos: unexpected OSPFv3 neighbor: %q", line)
		}
		iface, _, _ := strings.Cut(fields[5], "[")
		neighbor := newOSPFNeighbor(fields[0], iface, fields[3])
		neighbor.StateFor = fields[4]
		neighbors = append(neighbors, neighbor)
	}
	return neighbors, nil
}

// The two daemons have different words for the same.
var (
	ospfv3States = map[string]string{"Twoway": "2-Way", "ExChange": "Exchange"}
	ospfRoles    = map[string]string{"DR": "DR", "BDR": "BDR", "Backup": "BDR", "DROther": "DROther"}
)

func newOSPFNeighbor(id, iface, stateAndRole string) OSPFNeighbor {
	if _, err := netip.ParseAddr(id); err != nil {
		id = "" // FRR writes "neighbor" until it knows the router ID.
	}
	iface, _, _ = strings.Cut(iface, ":") // "eth1:192.0.2.1"
	state, role, _ := strings.Cut(stateAndRole, "/")
	if word, ok := ospfv3States[state]; ok {
		state = word
	}
	return OSPFNeighbor{RouterID: id, Interface: iface, State: state, Role: ospfRoles[role]}
}

// formatUpTime writes a duration like FRR does for OSPFv3.
func formatUpTime(d time.Duration) string {
	seconds := int64(d.Seconds())
	text := fmt.Sprintf("%02d:%02d:%02d", seconds/3600%24, seconds/60%60, seconds%60)
	if days := seconds / 86400; days > 0 {
		return fmt.Sprintf("%dd%s", days, text)
	}
	return text
}
