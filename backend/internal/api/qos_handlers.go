package api

import (
	"net/http"
	"regexp"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// qosInterfacePattern bounds the interface name passed into the
// op-mode command, for the same defense-in-depth reason as
// containerImageNamePattern: VyOS interface names (eth0, bond0.10,
// wg-site) fit this allowlist, shell metacharacters and spaces don't.
var qosInterfacePattern = regexp.MustCompile(`^[a-zA-Z0-9._-]{1,32}$`)

// Traffic Policy / QoS's configuration (`qos policy <type> <name>`,
// `qos interface <name> {ingress,egress}`, `qos traffic-match-group
// <name>`) is handled entirely by the generic GET /api/config/tree and
// POST /api/config/commit endpoints, like every other config-tree area
// - no dedicated backend code is needed for that (see
// frontend/src/lib/qosTypes.ts/qosParse.ts/qos*Form.ts for the
// frontend-only typed modeling). The handlers below exist only
// because *status* has no JSON form reachable through this app's
// REST-only integration - see vyos.ParseQosShaperStatus's own doc
// comment, including its important scope note (only interfaces with an
// egress policy of the types `shaper` and `cake` have any stats).

type qosShaperClassStatsResponse struct {
	Class     string `json:"class"`
	Type      string `json:"type"`
	Bandwidth string `json:"bandwidth"`
	MaxBW     string `json:"maxBw"`
	Bytes     string `json:"bytes"`
	Packets   string `json:"packets"`
	Drops     string `json:"drops"`
	Queued    string `json:"queued"`
	Delay     string `json:"delay,omitempty"`
}

type qosShaperStatusResponse struct {
	Interface  string                        `json:"interface"`
	PolicyName string                        `json:"policyName"`
	Classes    []qosShaperClassStatsResponse `json:"classes"`
}

// handleQosShaperStatus serves GET /api/qos/shaper-status?interface=...
// - `show qos shaper interface <ifname>`'s per-class stats table.
func (s *Server) handleQosShaperStatus(w http.ResponseWriter, r *http.Request) {
	ifname, ok := qosInterfaceParam(w, r)
	if !ok {
		return
	}

	status, err := s.VyOS.ShowQosShaperStatus(r.Context(), ifname)
	if err != nil {
		s.handleVyOSError(w, "fetching QoS shaper status", err)
		return
	}

	writeJSON(w, http.StatusOK, qosShaperStatusResponse{
		Interface:  status.Interface,
		PolicyName: status.PolicyName,
		Classes:    qosClassStats(status.Classes),
	})
}

// handleQosCakeStatus serves GET /api/qos/cake-status?interface=... - the
// totals and the classes of `show qos cake interface <ifname>`.
func (s *Server) handleQosCakeStatus(w http.ResponseWriter, r *http.Request) {
	ifname, ok := qosInterfaceParam(w, r)
	if !ok {
		return
	}
	classes, err := s.VyOS.ShowQosCakeStatus(r.Context(), ifname)
	if err != nil {
		s.handleVyOSError(w, "fetching QoS cake status", err)
		return
	}
	writeJSON(w, http.StatusOK, qosShaperStatusResponse{Interface: ifname, Classes: qosClassStats(classes)})
}

// qosInterfaceParam returns the interface of the request, or answers with an
// error.
func qosInterfaceParam(w http.ResponseWriter, r *http.Request) (string, bool) {
	ifname := r.URL.Query().Get("interface")
	if ifname == "" {
		writeError(w, http.StatusBadRequest, "interface is required")
		return "", false
	}
	if !qosInterfacePattern.MatchString(ifname) {
		writeError(w, http.StatusBadRequest, "invalid interface name")
		return "", false
	}
	return ifname, true
}

func qosClassStats(stats []vyos.QosShaperClassStats) []qosShaperClassStatsResponse {
	classes := make([]qosShaperClassStatsResponse, 0, len(stats))
	for _, c := range stats {
		classes = append(classes, qosShaperClassStatsResponse{
			Class:     c.Class,
			Type:      c.Type,
			Bandwidth: c.Bandwidth,
			MaxBW:     c.MaxBW,
			Bytes:     c.Bytes,
			Packets:   c.Packets,
			Drops:     c.Drops,
			Queued:    c.Queued,
			Delay:     c.Delay,
		})
	}
	return classes
}
