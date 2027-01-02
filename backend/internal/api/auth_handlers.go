package api

import (
	"context"
	"errors"
	"net"
	"net/http"
	"strconv"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
)

type loginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
	// OTPCode is empty in the first step, see errorBody.OTPRequired.
	OTPCode string `json:"otpCode"`
}

// Upper bounds on login input, far above any real account's
// credentials (bcrypt itself only looks at the first 72 bytes).
const (
	maxLoginUsernameBytes = 256
	maxLoginPasswordBytes = 128
)

// loginVerifySlots bounds concurrent password verifications: each one
// is a CPU-heavy crypt computation, and rate limiting is per source,
// so distributed requests could otherwise saturate every core.
var loginVerifySlots = make(chan struct{}, 2)

type loginResponse struct {
	User string `json:"user"`
	// StaticLogin mirrors Server.StaticLogin: the user is none of VyOS's.
	StaticLogin bool `json:"staticLogin,omitempty"`
}

// clientAddress is the address of the connecting peer for the log, which can be
// a proxy, see sourceKey.
func clientAddress(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// sourceKey extracts a rate-limiting key for the request, preferring
// the connecting peer's address. In host-networking deployments (this
// app's recommended default) the peer address is the real client, not
// a proxy hop, so we deliberately don't trust X-Forwarded-For here
// (which would let a client spoof its own rate-limit bucket). IPv6
// addresses are reduced to their /64, since a single host typically
// controls a whole /64 and could otherwise rotate through addresses.
func sourceKey(r *http.Request) string {
	host := clientAddress(r)
	ip := net.ParseIP(host)
	if ip == nil {
		return host
	}
	if v4 := ip.To4(); v4 != nil {
		return v4.String()
	}
	return ip.Mask(net.CIDRMask(64, 128)).String()
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if err := decodeJSONUpTo(maxLoginBodyBytes, w, r, &req); err != nil {
		s.logFailedLogin(r, "", nil)
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	var result error
	verify := func(ctx context.Context, sourceKey, username, password string) error {
		result = s.Verifier.VerifyLogin(ctx, sourceKey, username, password, req.OTPCode)
		return result
	}
	if !s.verifyCredentials(w, r, req.Username, req.Password, http.StatusUnauthorized, "invalid credentials", verify) {
		s.logFailedLogin(r, req.Username, result)
		return
	}

	token, exp, err := s.Sessions.Issue(req.Username)
	if err != nil {
		s.Logger.Error("failed to issue session token", "error", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if err := auth.SetSessionCookies(w, token, exp, s.CookiesSecure); err != nil {
		s.Logger.Error("failed to set session cookies", "error", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	s.Logger.Info("signed in", "address", clientAddress(r), "user", req.Username)
	writeJSON(w, http.StatusOK, loginResponse{User: req.Username, StaticLogin: s.StaticLogin})
}

// logFailedLogin only logs the name if the password was right. Otherwise, it
// can be a password that was typed into the wrong field. Without an error, the
// password wasn't checked: there were too many failed logins before, or
// something is missing. The status in the log of requests tells which.
func (s *Server) logFailedLogin(r *http.Request, username string, err error) {
	address := clientAddress(r)
	switch {
	case errors.Is(err, auth.ErrOTPRequired):
		s.Logger.Info("login waits for the one-time code", "address", address, "user", username)
	case errors.Is(err, auth.ErrOTPWrong):
		s.Logger.Warn("login failed", "address", address, "user", username, "reason", "wrong one-time code")
	case errors.Is(err, auth.ErrOTPUsed):
		s.Logger.Warn("login failed", "address", address, "user", username, "reason", "one-time code already used")
	case errors.Is(err, auth.ErrInvalidCredentials):
		s.Logger.Warn("login failed", "address", address, "reason", "wrong user name or password")
	case errors.Is(err, auth.ErrAuthBackendUnavailable):
		s.Logger.Warn("login failed", "address", address, "reason", "VyOS can't be asked")
	default:
		s.Logger.Warn("login failed", "address", address, "reason", "not checked")
	}
}

// verifyPassword checks a password with everything that protects the login:
// limits on length, concurrent checks and failed attempts, which all callers
// share. If it isn't right, it writes an error, with the given status and
// message if the password is wrong, and returns false. It never asks for a
// one-time code, because each code only works once.
func (s *Server) verifyPassword(w http.ResponseWriter, r *http.Request, username, password string, wrongStatus int, wrongMessage string) bool {
	return s.verifyCredentials(w, r, username, password, wrongStatus, wrongMessage, s.Verifier.Verify)
}

var otpMessages = map[error]string{
	auth.ErrOTPRequired: "Enter the one-time code that your authenticator app shows now.",
	auth.ErrOTPWrong:    "This one-time code is wrong. Enter the one that the app shows now. If that doesn't help, the clock of your phone or of the router may be wrong.",
	auth.ErrOTPUsed:     "This one-time code was already used. Wait until the app shows the next one.",
}

// verifyCredentials is verifyPassword with the check to use.
func (s *Server) verifyCredentials(w http.ResponseWriter, r *http.Request, username, password string, wrongStatus int, wrongMessage string,
	verify func(ctx context.Context, sourceKey, username, password string) error,
) bool {
	if username == "" || password == "" {
		writeError(w, http.StatusBadRequest, "username and password are required")
		return false
	}
	// sha512-crypt's cost grows linearly with the password length, and
	// the check runs even for usernames that don't exist, so without a
	// bound a single unauthenticated request could burn seconds of CPU.
	if len(username) > maxLoginUsernameBytes || len(password) > maxLoginPasswordBytes {
		writeError(w, http.StatusBadRequest, "username or password too long")
		return false
	}

	key := sourceKey(r)
	if allowed, wait := s.Limiter.Allow(key); !allowed {
		writeTooManyAttempts(w, wait)
		return false
	}

	select {
	case loginVerifySlots <- struct{}{}:
		defer func() { <-loginVerifySlots }()
	case <-r.Context().Done():
		writeError(w, http.StatusServiceUnavailable, "unable to verify credentials right now, try again shortly")
		return false
	}

	if err := verify(r.Context(), key, username, password); err != nil {
		if errors.Is(err, auth.ErrAuthBackendUnavailable) {
			// Distinct from "invalid credentials" - the user likely
			// didn't mistype anything, VyOS's API itself couldn't be
			// reached to check. Logged with the underlying cause;
			// the client only gets a generic-but-honest message.
			s.Logger.Error("auth backend unavailable during login", "error", err)
			writeError(w, http.StatusServiceUnavailable, "unable to verify credentials right now, try again shortly")
			return false
		}
		if errors.Is(err, auth.ErrTooManyAttempts) {
			// Another attempt used up the last one while this one waited for its turn.
			_, wait := s.Limiter.Allow(key)
			writeTooManyAttempts(w, wait)
			return false
		}
		if message, ok := otpMessages[err]; ok {
			writeJSON(w, http.StatusUnauthorized, errorBody{Error: message, OTPRequired: true})
			return false
		}
		writeError(w, wrongStatus, wrongMessage)
		return false
	}
	return true
}

func writeTooManyAttempts(w http.ResponseWriter, wait time.Duration) {
	w.Header().Set("Retry-After", strconv.Itoa(max(1, int(wait.Seconds()))))
	writeError(w, http.StatusTooManyRequests, "too many failed login attempts, try again later")
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	if cookie, err := r.Cookie(auth.SessionCookieName); err == nil {
		s.Sessions.SignOut(cookie.Value)
	}
	auth.ClearSessionCookies(w, s.CookiesSecure)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleSessionInfo(w http.ResponseWriter, r *http.Request) {
	user, _ := auth.UserFromContext(r.Context())
	writeJSON(w, http.StatusOK, loginResponse{User: user, StaticLogin: s.StaticLogin})
}
