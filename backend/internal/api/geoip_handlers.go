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

func (s *Server) handleSuricataRules(w http.ResponseWriter, r *http.Request) {
	rules, err := s.VyOS.ShowSuricataRules(r.Context())
	if err != nil {
		s.handleVyOSError(w, "looking for the rules of Suricata", err)
		return
	}
	writeJSON(w, http.StatusOK, rules)
}

func (s *Server) handleWebproxyLists(w http.ResponseWriter, r *http.Request) {
	lists, err := s.VyOS.ShowWebproxyLists(r.Context())
	if err != nil {
		s.handleVyOSError(w, "looking for the lists of the web proxy", err)
		return
	}
	writeJSON(w, http.StatusOK, lists)
}
