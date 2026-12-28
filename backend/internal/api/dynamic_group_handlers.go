package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type dynamicGroupMembersResponse struct {
	Members []vyos.DynamicGroupMember `json:"members"`
}

func (s *Server) handleDynamicGroupMembers(w http.ResponseWriter, r *http.Request) {
	members, err := s.VyOS.ShowDynamicGroupMembers(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the members of the dynamic groups", err)
		return
	}
	writeJSON(w, http.StatusOK, dynamicGroupMembersResponse{Members: members})
}
