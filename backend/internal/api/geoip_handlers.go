package api

import "net/http"

func (s *Server) handleGeoIPDatabase(w http.ResponseWriter, r *http.Request) {
	database, err := s.VyOS.ShowGeoIPDatabase(r.Context())
	if err != nil {
		s.handleVyOSError(w, "looking for the GeoIP database", err)
		return
	}
	writeJSON(w, http.StatusOK, database)
}
