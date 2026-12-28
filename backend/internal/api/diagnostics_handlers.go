package api

import (
	"errors"
	"net"
	"net/http"
	"net/netip"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// Targets and addresses show who talks to whom. They come in the body of a
// POST request and not in the address, which other servers on the way may log,
// and must not be logged here either.

const (
	maxConnections = 200
	maxProcesses   = 20

	// For the answer after the timeouts of the VyOS client, so that those end
	// with a message instead of a cut connection.
	diagnosticsWriteMargin = 30 * time.Second

	tracingAction = "tracing the route"

	invalidTargetMessage = "Enter an IP address or a host name."
)

type pingRequest struct {
	Target string `json:"target"`
	Count  int    `json:"count"`
}

type pingResponse struct {
	// Available is false if this version of VyOS has no ping in its API.
	Available bool   `json:"available"`
	Output    string `json:"output"`
}

func (s *Server) handlePing(w http.ResponseWriter, r *http.Request) {
	s.extendWriteDeadline(w, vyos.PingTimeout+diagnosticsWriteMargin)
	var body pingRequest
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if !vyos.IsDiagnosticsTarget(body.Target) {
		writeError(w, http.StatusBadRequest, invalidTargetMessage)
		return
	}
	if body.Count < 1 || body.Count > vyos.MaxPingCount {
		writeError(w, http.StatusBadRequest, "Send 1 to 10 packets.")
		return
	}
	output, err := s.VyOS.Ping(r.Context(), body.Target, body.Count)
	if errors.Is(err, vyos.ErrPingUnavailable) {
		writeJSON(w, http.StatusOK, pingResponse{})
		return
	}
	if err != nil {
		s.handleDiagnosticsError(w, "pinging", err)
		return
	}
	writeJSON(w, http.StatusOK, pingResponse{Available: true, Output: output})
}

type tracerouteRequest struct {
	Target string `json:"target"`
}

type tracerouteResponse struct {
	Hops []vyos.Hop `json:"hops"`
}

func (s *Server) handleTraceroute(w http.ResponseWriter, r *http.Request) {
	s.extendWriteDeadline(w, vyos.TracerouteTimeout+diagnosticsWriteMargin)
	var body tracerouteRequest
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if !vyos.IsDiagnosticsTarget(body.Target) {
		writeError(w, http.StatusBadRequest, invalidTargetMessage)
		return
	}
	hops, err := s.VyOS.Traceroute(r.Context(), body.Target)
	if err != nil {
		s.handleDiagnosticsError(w, tracingAction, err)
		return
	}
	writeJSON(w, http.StatusOK, tracerouteResponse{Hops: hops})
}

type addressConnectionsRequest struct {
	Address string `json:"address"`
}

func (s *Server) handleAddressConnections(w http.ResponseWriter, r *http.Request) {
	var body addressConnectionsRequest
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	address, err := netip.ParseAddr(body.Address)
	if err != nil || address.Zone() != "" {
		writeError(w, http.StatusBadRequest, "Enter an IP address.")
		return
	}
	connections, err := s.VyOS.ShowConnectionsOf(r.Context(), address, maxConnections)
	if err != nil {
		s.handleDiagnosticsError(w, "fetching the connections", err)
		return
	}
	writeJSON(w, http.StatusOK, connections)
}

type processesResponse struct {
	Processes []vyos.Process `json:"processes"`
}

func (s *Server) handleProcesses(w http.ResponseWriter, r *http.Request) {
	processes, err := s.VyOS.ShowLargestProcesses(r.Context(), maxProcesses)
	if err != nil {
		s.handleDiagnosticsError(w, "fetching the processes", err)
		return
	}
	writeJSON(w, http.StatusOK, processesResponse{Processes: processes})
}

// handleDiagnosticsError is handleVyOSError with messages for what is part of
// a diagnosis: names that don't resolve and commands that take too long.
func (s *Server) handleDiagnosticsError(w http.ResponseWriter, action string, err error) {
	var netErr net.Error
	switch {
	case errors.Is(err, vyos.ErrUnknownHost):
		writeError(w, http.StatusUnprocessableEntity,
			"The router can't find this name. Check the name, and the name servers of the router.")
	case errors.As(err, &netErr) && netErr.Timeout():
		s.Logger.Warn("vyos api call timed out", "action", action)
		message := "VyOS did not answer in time."
		if action == tracingAction {
			message += " This can happen if the name servers of the router don't answer."
		}
		writeError(w, http.StatusGatewayTimeout, message)
	default:
		s.handleVyOSError(w, action, err)
	}
}

func (s *Server) extendWriteDeadline(w http.ResponseWriter, d time.Duration) {
	if err := http.NewResponseController(w).SetWriteDeadline(time.Now().Add(d)); err != nil {
		s.Logger.Warn("could not extend write deadline for diagnostics", "error", err)
	}
}
