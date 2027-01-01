package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
)

type pkiKeyPairResponse struct {
	PublicKey  string `json:"publicKey"`
	PrivateKey string `json:"privateKey"`
}

// generateKeyPair answers a request for a key without a certificate.
func (s *Server) generateKeyPair(w http.ResponseWriter, r *http.Request, kind pkigen.Kind, keyType pkigen.KeyType) {
	public, private, err := pkigen.GenerateKeyPair(kind, keyType)
	if err != nil {
		s.handlePKIGenError(w, err)
		return
	}
	user, _ := auth.UserFromContext(r.Context())
	s.Logger.Info("key generated", "user", user, "kind", kind)
	writeJSON(w, http.StatusOK, pkiKeyPairResponse{PublicKey: public, PrivateKey: private})
}
