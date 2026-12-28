package vyos

import (
	"encoding/json"
	"strings"
)

// Bond is what a bond says about itself. Its members have a BondPort.
type Bond struct {
	// Mode is as the kernel calls it, such as "802.3ad" or "balance-rr".
	Mode string `json:"mode"`
}

// BondPort is the state of an interface as a member of a bond.
type BondPort struct {
	Bond string `json:"bond"`
	// State is "active" or "backup", and Link "up", "down", "going_down" or
	// "going_back", as the kernel calls them.
	State string `json:"state"`
	Link  string `json:"link"`
	// Partner is only set in the mode 802.3ad: "ready", "negotiating" or
	// "none". The link is up in all three.
	Partner  string `json:"partner,omitempty"`
	Failures int    `json:"failures"`
}

// Bridge is what a bridge says about itself. Its members have a BridgePort.
type Bridge struct {
	STP bool `json:"stp"`
	// Root is whether this router is the root bridge. It means nothing without
	// STP.
	Root bool `json:"root"`
}

// BridgePort is the state of an interface as a member of a bridge.
type BridgePort struct {
	Bridge string `json:"bridge"`
	// State is as the kernel calls it, such as "forwarding".
	State string `json:"state"`
}

// kernelLinkInfoJSON is the "linkinfo" of an interface. What the data looks
// like depends on the kind, so it is only decoded for the known ones.
type kernelLinkInfoJSON struct {
	Kind     string          `json:"info_kind"`
	Data     json.RawMessage `json:"info_data"`
	PortKind string          `json:"info_slave_kind"`
	PortData json.RawMessage `json:"info_slave_data"`
}

// addTo sets what is known about bonds and bridges. master is the name of the
// bond or bridge that the interface is a member of. Data in an unknown form is
// left out: the rest of the interface is still right.
func (l kernelLinkInfoJSON) addTo(iface *Interface, master string) {
	switch l.Kind {
	case "bond":
		var data Bond
		if json.Unmarshal(l.Data, &data) == nil {
			iface.Bond = &data
		}
	case "bridge":
		var data struct {
			STPState int    `json:"stp_state"`
			RootID   string `json:"root_id"`
			BridgeID string `json:"bridge_id"`
		}
		if json.Unmarshal(l.Data, &data) == nil {
			iface.Bridge = &Bridge{STP: data.STPState != 0, Root: data.RootID != "" && data.RootID == data.BridgeID}
		}
	}

	switch l.PortKind {
	case "bond":
		var data struct {
			State        string `json:"state"`
			MIIStatus    string `json:"mii_status"`
			Failures     int    `json:"link_failure_count"`
			PartnerState *int   `json:"ad_partner_oper_port_state"`
		}
		if json.Unmarshal(l.PortData, &data) == nil {
			iface.BondPort = &BondPort{
				Bond:     master,
				State:    strings.ToLower(data.State),
				Link:     strings.ToLower(data.MIIStatus),
				Partner:  lacpPartner(data.PartnerState),
				Failures: data.Failures,
			}
		}
	case "bridge":
		var data struct {
			State string `json:"state"`
		}
		if json.Unmarshal(l.PortData, &data) == nil {
			iface.BridgePort = &BridgePort{Bridge: master, State: strings.ToLower(data.State)}
		}
	}
}

// lacpPartner explains the port state that the other side has sent, with the
// bits of IEEE 802.1AX. The kernel clears it when the other side is silent.
func lacpPartner(state *int) string {
	const (
		activity                        = 0x01 // older kernels start with it
		inSyncCollectingAndDistributing = 0x08 | 0x10 | 0x20
	)
	switch {
	case state == nil:
		return ""
	case *state&inSyncCollectingAndDistributing == inSyncCollectingAndDistributing:
		return "ready"
	case *state&^activity == 0:
		return "none"
	default:
		return "negotiating"
	}
}
