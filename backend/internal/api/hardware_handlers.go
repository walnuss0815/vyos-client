package api

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func (s *Server) handleHardware(w http.ResponseWriter, r *http.Request) {
	hardware, err := s.VyOS.ShowHardware(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the hardware", err)
		return
	}
	writeJSON(w, http.StatusOK, hardware)
}

type sensorsResponse struct {
	Sensors []vyos.Sensor `json:"sensors"`
}

func (s *Server) handleSensors(w http.ResponseWriter, r *http.Request) {
	sensors, err := s.VyOS.ShowSensors(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the sensors", err)
		return
	}
	writeJSON(w, http.StatusOK, sensorsResponse{Sensors: sensors})
}

// diskCheckTimeout bounds the checks of all disks together, so that broken
// ones can't push the response past the server's 60s WriteTimeout.
const diskCheckTimeout = 45 * time.Second

type diskResponse struct {
	Name string `json:"name"`
	// CheckFailed is set if VyOS gave no answer for this disk.
	CheckFailed bool `json:"checkFailed"`
	vyos.DiskHealth
}

type disksResponse struct {
	Disks []diskResponse `json:"disks"`
}

// handleDisks checks one disk after the other. The names come from VyOS
// itself, never from the request. A disk whose check fails doesn't hide the
// others.
func (s *Server) handleDisks(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), diskCheckTimeout)
	defer cancel()
	names, err := s.VyOS.ListDisks(ctx)
	if err != nil {
		s.handleVyOSError(w, "fetching the disks", err)
		return
	}
	disks := make([]diskResponse, 0, len(names))
	for _, name := range names {
		disk := diskResponse{Name: name}
		health, err := s.VyOS.ShowDiskHealth(ctx, name)
		if errors.Is(err, vyos.ErrCommitRunning) {
			s.handleVyOSError(w, "checking the disks", err)
			return
		}
		if err != nil {
			s.Logger.Warn("checking a disk", "disk", name, "error", err)
			disk.CheckFailed = true
		} else {
			disk.DiskHealth = *health
		}
		disks = append(disks, disk)
	}
	writeJSON(w, http.StatusOK, disksResponse{Disks: disks})
}

type connectionsResponse struct {
	Count int `json:"count"`
}

func (s *Server) handleConnections(w http.ResponseWriter, r *http.Request) {
	count, err := s.VyOS.CountConnections(r.Context())
	if err != nil {
		s.handleVyOSError(w, "counting the connections", err)
		return
	}
	writeJSON(w, http.StatusOK, connectionsResponse{Count: count})
}
