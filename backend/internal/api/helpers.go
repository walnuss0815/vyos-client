package api

import (
	"encoding/json"
	"net/http"
)

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

type errorBody struct {
	Error string       `json:"error"`
	Undo  *pendingUndo `json:"undo,omitempty"`
	// OTPRequired tells the login page that the password was right, but the
	// user needs a one-time code too.
	OTPRequired bool `json:"otpRequired,omitempty"`
	// Restarted is set if nothing was done, because the request is from before
	// the app has started.
	Restarted *restarted `json:"restarted,omitempty"`
}

// restarted tells the frontend whether it sent the request before or after that.
type restarted struct {
	SecondsAgo float64 `json:"secondsAgo"`
}

// pendingUndo tells the frontend that VyOS will undo a change that failed, or
// can do so if Certain is false.
type pendingUndo struct {
	Seconds int  `json:"seconds"`
	Certain bool `json:"certain"`
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, errorBody{Error: msg})
}

// maxRequestBodyBytes bounds every JSON request body this BFF accepts.
// Generous enough for the largest legitimate request (a full commit
// batch for a large firewall ruleset), while preventing an
// authenticated client from making the server buffer an arbitrarily
// large body before any size-based rejection - VyOS's own
// request-body-size-limit is a separate, downstream concern the BFF
// shouldn't rely on as its only defense.
const maxRequestBodyBytes = 2 << 20 // 2 MiB

// maxLoginBodyBytes is for the only body that anybody can send without a
// session. Many at once must not use up the memory of the container. The longest
// user name and password fit, even if JSON escapes each character.
const maxLoginBodyBytes = 4 << 10

// decodeJSON reads and decodes a JSON request body, rejecting unknown
// fields to catch client/server contract drift early, and capping the
// body size at maxRequestBodyBytes.
func decodeJSON(w http.ResponseWriter, r *http.Request, v any) error {
	return decodeJSONUpTo(maxRequestBodyBytes, w, r, v)
}

func decodeJSONUpTo(maxBytes int64, w http.ResponseWriter, r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	return dec.Decode(v)
}
