package api

import (
	"fmt"
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
)

type pkiExportRequest struct {
	Name     string `json:"name"`
	Password string `json:"password"`
}

// handlePKIExport returns a certificate of the router with its chain and its
// private key. Like handleBackup, it asks for the password of the login again
// and logs who has it. The check comes before anything about the certificate,
// so that the answer to a wrong one doesn't tell whether it exists or has a key.
func (s *Server) handlePKIExport(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var req pkiExportRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	user, _ := auth.UserFromContext(r.Context())
	// Not 401, which the frontend takes for the end of the session.
	if !s.verifyPassword(w, r, user, req.Password, http.StatusForbidden, "Wrong password.") {
		return
	}

	root, err := s.readPKI(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching PKI configuration", err)
		return
	}
	content, err := pkiPEM(root, req.Name)
	if err != nil {
		writeError(w, http.StatusConflict, fmt.Sprintf("The certificate can't be downloaded. %s", err))
		return
	}
	s.Logger.Warn("certificate and key downloaded", "user", user, "certificate", req.Name)
	writeJSON(w, http.StatusOK, downloadResponse{FileName: req.Name + ".pem", Content: content})
}

// pkiPEM returns the file for a certificate of the router. The error says why
// there is none, without anything of the key.
func pkiPEM(root map[string]any, name string) (string, error) {
	certificates, _ := root["certificate"].(map[string]any)
	entry, exists := certificates[name].(map[string]any)
	if !exists {
		return "", pkigen.InputError("There is no certificate with this name on the router.")
	}
	if _, isACME := entry["acme"]; isACME {
		return "", pkigen.InputError("It was requested with ACME, and VyOS keeps the key of those outside of its configuration.")
	}
	var chain []string
	cas, _ := root["ca"].(map[string]any)
	for _, raw := range cas {
		ca, _ := raw.(map[string]any)
		certificate, _ := ca["certificate"].(string)
		chain = append(chain, certificate)
	}
	certificate, _ := entry["certificate"].(string)
	private, _ := entry["private"].(map[string]any)
	key, _ := private["key"].(string)
	return pkigen.PEM(certificate, key, chain)
}
