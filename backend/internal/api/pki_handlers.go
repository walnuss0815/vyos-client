package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type pkiExpiryEntry struct {
	Name string `json:"name"`
	// NotBefore/NotAfter are nil (and Error is set instead) when the
	// stored certificate couldn't be parsed - e.g. no certificate PEM
	// has been pasted in for this entry yet (this app's PKI area
	// allows creating a name with no certificate at all - see
	// pkiTypes.ts) or it's genuinely malformed.
	NotBefore *time.Time `json:"notBefore,omitempty"`
	NotAfter  *time.Time `json:"notAfter,omitempty"`
	Error     string     `json:"error,omitempty"`
	// CantSign is only for a CA, and says why it can't sign anything.
	CantSign string `json:"cantSign,omitempty"`
	// SignsCAs reports whether a CA can also sign other CAs.
	SignsCAs bool `json:"signsCAs,omitempty"`
}

type pkiExpiryResponse struct {
	Certificates []pkiExpiryEntry `json:"certificates"`
	CAs          []pkiExpiryEntry `json:"cas"`
}

// handlePKIExpiry serves GET /api/pki/expiry - validity windows for
// every configured `pki certificate <name>` and `pki ca <name>`,
// parsed server-side (vyos.ParsePKICertificateExpiry) from the same
// certificate PEM the generic GET /api/config/tree?path=pki endpoint
// already exposes unmasked (see pkiTypes.ts's doc comment on
// certificates deliberately not being masked). A dedicated endpoint
// rather than folding this into the config-tree response because it
// needs real parsing logic (X.509 decoding), unlike every other field
// in that generic, purely-passthrough endpoint.
func (s *Server) handlePKIExpiry(w http.ResponseWriter, r *http.Request) {
	root, err := s.readPKI(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching PKI configuration", err)
		return
	}

	cas := parsePKIExpiryEntries(root["ca"])
	for i := range cas {
		issuer, err := pkiIssuer(root, cas[i].Name)
		if err != nil {
			cas[i].CantSign = err.Error()
			continue
		}
		cas[i].SignsCAs = issuer.SignsCAs()
	}
	writeJSON(w, http.StatusOK, pkiExpiryResponse{
		Certificates: parsePKIExpiryEntries(root["certificate"]),
		CAs:          cas,
	})
}

// readPKI returns the whole PKI with its private keys, or nil if it is empty.
// Its errors leave out what VyOS answered, because that can contain a key.
func (s *Server) readPKI(ctx context.Context) (map[string]any, error) {
	tree, err := s.VyOS.ShowConfig(ctx, []string{"pki"})
	if vyos.IsEmptyPath(err) {
		return nil, nil
	}
	var apiErr *vyos.APIError
	if errors.As(err, &apiErr) {
		return nil, &vyos.APIError{StatusCode: apiErr.StatusCode, Message: "VyOS can't show its certificates"}
	}
	if err != nil {
		return nil, err
	}
	root, _ := tree.(map[string]any)
	return root, nil
}

// pkiIssuer returns a CA of the router with its key. The error says why it
// can't sign anything, without anything of the key.
func pkiIssuer(root map[string]any, name string) (*pkigen.Issuer, error) {
	cas, _ := root["ca"].(map[string]any)
	ca, exists := cas[name].(map[string]any)
	if !exists {
		return nil, pkigen.InputError("There is no CA with this name on the router.")
	}
	if _, isRevoked := ca["revoke"]; isRevoked {
		return nil, pkigen.InputError("It is marked as revoked.")
	}
	private, _ := ca["private"].(map[string]any)
	if _, isProtected := private["password-protected"]; isProtected {
		return nil, pkigen.InputError("Its private key has a password.")
	}
	certificate, _ := ca["certificate"].(string)
	key, _ := private["key"].(string)
	return pkigen.ParseIssuer(certificate, key, time.Now())
}

type pkiGenerateRequest struct {
	Kind       pkigen.Kind    `json:"kind"`
	CommonName string         `json:"commonName"`
	AltNames   []string       `json:"altNames"`
	Days       int            `json:"days"`
	KeyType    pkigen.KeyType `json:"keyType"`
	// SignWith is the name of a CA on the router. Without it, the certificate
	// is self-signed.
	SignWith string `json:"signWith"`
}

type pkiGenerateResponse struct {
	Certificate string `json:"certificate"`
	PrivateKey  string `json:"privateKey"`
}

// handlePKIGenerate returns a new certificate with its key, which the browser
// queues like pasted ones. Nothing changes on the router. The key of the CA that
// signs it stays in the backend. Keys without a certificate only need a kind and
// a type.
func (s *Server) handlePKIGenerate(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var req pkiGenerateRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	if req.Kind == pkigen.KeyPair || req.Kind == pkigen.SSH {
		s.generateKeyPair(w, r, req.Kind, req.KeyType)
		return
	}
	var issuer *pkigen.Issuer
	if req.SignWith != "" {
		var ok bool
		if _, issuer, ok = s.readIssuer(w, r, req.SignWith); !ok {
			return
		}
	}
	certificate, key, err := pkigen.Generate(pkigen.Request{
		Kind: req.Kind, CommonName: req.CommonName, AltNames: req.AltNames, Days: req.Days, KeyType: req.KeyType,
	}, issuer, time.Now())
	if err != nil {
		s.handlePKIGenError(w, err)
		return
	}
	user, _ := auth.UserFromContext(r.Context())
	s.Logger.Info("certificate generated", "user", user, "kind", req.Kind, "signed_with", req.SignWith)
	writeJSON(w, http.StatusOK, pkiGenerateResponse{Certificate: certificate, PrivateKey: key})
}

type pkiCRLRequest struct {
	CA string `json:"ca"`
}

type pkiCRLResponse struct {
	CRL string `json:"crl"`
	// Replaces has the revocation lists on the router that are from the same CA.
	Replaces []string `json:"replaces"`
}

// handlePKICRL returns a new revocation list of a CA, from what is marked as
// revoked on the router. The browser queues it.
func (s *Server) handlePKICRL(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var req pkiCRLRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	root, issuer, ok := s.readIssuer(w, r, req.CA)
	if !ok {
		return
	}

	var certificates []pkigen.Certificate
	for _, kind := range []string{"ca", "certificate"} {
		entries, _ := root[kind].(map[string]any)
		for name, raw := range entries {
			entry, _ := raw.(map[string]any)
			certificate, _ := entry["certificate"].(string)
			_, isRevoked := entry["revoke"]
			certificates = append(certificates, pkigen.Certificate{Name: name, Certificate: certificate, Revoked: isRevoked})
		}
	}
	// VyOS returns a list with one value like a single value.
	var previous []string
	stored := root["ca"].(map[string]any)[req.CA].(map[string]any)["crl"]
	values, isList := stored.([]any)
	if !isList {
		values = []any{stored}
	}
	for _, value := range values {
		if text, ok := value.(string); ok {
			previous = append(previous, text)
		}
	}

	crl, replaces, err := issuer.RevocationList(certificates, previous, time.Now())
	if errors.Is(err, pkigen.ErrNothingRevoked) && len(replaces) > 0 {
		writeError(w, http.StatusConflict,
			"No certificate of this CA is marked as revoked any more, but services still refuse those in its older revocation list. Remove that list above and commit to make them valid again.")
		return
	}
	if errors.Is(err, pkigen.ErrNothingRevoked) {
		writeError(w, http.StatusConflict,
			"No certificate of this CA is marked as revoked on the router. Mark one and commit that first.")
		return
	}
	if err != nil {
		s.handlePKIGenError(w, err)
		return
	}
	user, _ := auth.UserFromContext(r.Context())
	s.Logger.Info("revocation list generated", "user", user, "ca", req.CA)
	writeJSON(w, http.StatusOK, pkiCRLResponse{CRL: crl, Replaces: append([]string{}, replaces...)})
}

// readIssuer returns the PKI and the CA with this name, or answers the request
// and returns false.
func (s *Server) readIssuer(w http.ResponseWriter, r *http.Request, name string) (map[string]any, *pkigen.Issuer, bool) {
	root, err := s.readPKI(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching PKI configuration", err)
		return nil, nil, false
	}
	issuer, err := pkiIssuer(root, name)
	if err != nil {
		writeError(w, http.StatusConflict, fmt.Sprintf("The CA %s can't sign anything: %s", name, err))
		return nil, nil, false
	}
	return root, issuer, true
}

func (s *Server) handlePKIGenError(w http.ResponseWriter, err error) {
	var inputError pkigen.InputError
	if errors.As(err, &inputError) {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	s.Logger.Error("generating for the PKI failed", "error", err)
	writeError(w, http.StatusInternalServerError, "The app couldn't generate it. Its log says why.")
}

// parsePKIExpiryEntries walks one of `pki`'s "certificate" or "ca"
// tagNode maps (name -> {certificate: "<base64>", ...}), sorted by
// name for a stable response order (Go map iteration order is
// randomized, and this is a plain JSON array with no other ordering
// signal).
func parsePKIExpiryEntries(node any) []pkiExpiryEntry {
	m, ok := node.(map[string]any)
	if !ok {
		return []pkiExpiryEntry{}
	}
	names := make([]string, 0, len(m))
	for name := range m {
		names = append(names, name)
	}
	sort.Strings(names)

	out := make([]pkiExpiryEntry, 0, len(names))
	for _, name := range names {
		entry := pkiExpiryEntry{Name: name}
		raw, _ := m[name].(map[string]any)
		certBase64, _ := raw["certificate"].(string)
		if certBase64 == "" {
			entry.Error = "no certificate stored"
			out = append(out, entry)
			continue
		}
		notBefore, notAfter, err := vyos.ParsePKICertificateExpiry(certBase64)
		if err != nil {
			entry.Error = "could not parse certificate"
		} else {
			entry.NotBefore = &notBefore
			entry.NotAfter = &notAfter
		}
		out = append(out, entry)
	}
	return out
}
