package api

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/configdiff"
	"github.com/walnuss0815/vyos-client/backend/internal/mask"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// minConfirmSeconds / maxConfirmSeconds bound the commit-confirm
// countdown offered by the "Safe apply" toggle. Keep in sync with the
// min/max on the confirmSeconds <input> in PendingChangesBar.tsx.
const (
	minConfirmSeconds = 10
	maxConfirmSeconds = 600
)

// splitPath parses a comma-separated ?path= query parameter into a
// VyOS path segment list. An empty/missing parameter means "the whole
// configuration".
func splitPath(r *http.Request) []string {
	raw := r.URL.Query().Get("path")
	if raw == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p != "" {
			out = append(out, p)
		}
	}
	return out
}

type configTreeResponse struct {
	// Data is the (masked) configuration tree under the requested
	// path, or nil if nothing is configured there.
	Data any `json:"data"`
}

func (s *Server) handleGetConfigTree(w http.ResponseWriter, r *http.Request) {
	path := splitPath(r)

	tree, err := s.VyOS.ShowConfig(r.Context(), path)
	if err != nil {
		if vyos.IsEmptyPath(err) {
			writeJSON(w, http.StatusOK, configTreeResponse{Data: nil})
			return
		}
		s.handleVyOSError(w, "fetching configuration", err)
		return
	}

	writeJSON(w, http.StatusOK, configTreeResponse{Data: mask.Answer(tree, path)})
}

type setCommandsResponse struct {
	Text string `json:"text"`
}

func (s *Server) handleGetSetCommands(w http.ResponseWriter, r *http.Request) {
	text, err := s.VyOS.Show(r.Context(), []string{"configuration", "commands"})
	if err != nil {
		s.handleVyOSError(w, "fetching set-commands", err)
		return
	}
	writeJSON(w, http.StatusOK, setCommandsResponse{Text: mask.RedactSetCommands(text)})
}

type commitOpRequest struct {
	Op    string   `json:"op"`
	Path  []string `json:"path"`
	Value string   `json:"value,omitempty"`
}

type commitRequest struct {
	Ops            []commitOpRequest `json:"ops"`
	ConfirmSeconds int               `json:"confirmSeconds,omitempty"`
}

type commitResponse struct {
	PendingConfirm bool `json:"pendingConfirm"`
	// ConfirmSeconds is what is left of the confirm window VyOS actually
	// started (whole minutes), so the UI can count down the real deadline.
	ConfirmSeconds int `json:"confirmSeconds,omitempty"`
	// Message is what VyOS says to a commit that succeeded, such as a warning.
	Message string `json:"message,omitempty"`
}

// newCommitResponse is for a change that VyOS was asked for at started.
func (s *Server) newCommitResponse(confirmMinutes int, started time.Time, message string) commitResponse {
	response := commitResponse{Message: withoutTraceback(mask.RedactLog(message))}
	if confirmMinutes > 0 {
		response.PendingConfirm = true
		response.ConfirmSeconds = confirmMinutes * 60
		if s.VyOS.StartsTimerEarly() {
			response.ConfirmSeconds = secondsLeft(confirmMinutes, started)
		}
	}
	return response
}

// secondsLeft is for a timer that VyOS can have started as soon as it was asked.
// It is at least 1.
func secondsLeft(confirmMinutes int, started time.Time) int {
	return max(1, int((time.Duration(confirmMinutes)*time.Minute - time.Since(started)).Seconds()))
}

// redactLoaded masks the secrets of a loaded configuration in what VyOS says to
// it: unlike in a commit, the user didn't enter them.
func redactLoaded(message, config string) string {
	if message == "" {
		return ""
	}
	redacted, err := configdiff.Redact(message, config)
	if err != nil {
		return hiddenLoadMessage
	}
	return redacted
}

const hiddenLoadMessage = "VyOS has loaded the configuration, but with a message. It can contain secrets, so it isn't shown."

// confirmMinutesFromSeconds validates a request's confirmSeconds and
// converts it to the minutes VyOS's confirm_time expects, rounding up
// to at least one minute if any window was asked for (the UI works in
// seconds for a friendlier countdown). On an out-of-range value it
// writes a 400 and returns false.
//
// The bounds match the "Safe apply" input's min/max in
// PendingChangesBar.tsx. Those HTML attributes are advisory only
// (trivially bypassed by any direct API client), so the actual bound
// has to live here: a 1-second window is close to useless (network
// latency alone could exceed it), and an absurdly large value leaves
// the system in "pending confirm" limbo if the operator forgets to
// confirm. 0 (disabling safe apply entirely) is always valid.
//
// During an install of VyOS, it writes a 409: if nobody confirms the change, VyOS
// reboots in the middle of the install. Nor does an install start after it, until
// dropSafeApply is called with the change. So it comes right before the request.
func (s *Server) confirmMinutesFromSeconds(w http.ResponseWriter, seconds int) (minutes int, change *safeApply, ok bool) {
	if seconds == 0 {
		return 0, nil, true
	}
	if seconds < minConfirmSeconds || seconds > maxConfirmSeconds {
		writeError(w, http.StatusBadRequest, fmt.Sprintf(
			"confirmSeconds must be 0 (disabled) or between %d and %d", minConfirmSeconds, maxConfirmSeconds))
		return 0, nil, false
	}
	change = s.beginSafeApply()
	if change == nil {
		writeError(w, http.StatusConflict, "An image of VyOS is being installed. Without a confirmation, Safe apply could reboot the router in the middle of it. Wait until the install is finished, or commit without Safe apply.")
		return 0, nil, false
	}
	return (seconds + 59) / 60, change, true
}

func (s *Server) handleCommit(w http.ResponseWriter, r *http.Request) {
	var req commitRequest
	if err := decodeJSON(w, r, &req); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "The changes are too large: this app accepts about 2 MB at once. Commit fewer changes at once.")
			return
		}
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	if len(req.Ops) == 0 {
		writeError(w, http.StatusBadRequest, "no operations to apply")
		return
	}

	ops := make([]vyos.ConfigOp, 0, len(req.Ops))
	for _, o := range req.Ops {
		if len(o.Path) == 0 {
			writeError(w, http.StatusBadRequest, "every operation must have a non-empty path")
			return
		}
		switch o.Op {
		case vyos.OpSet, vyos.OpDelete, vyos.OpComment:
		default:
			writeError(w, http.StatusBadRequest, "op must be one of set, delete, comment")
			return
		}
		if strings.Contains(o.Value, mask.MaskPlaceholder) {
			if o.Op != vyos.OpDelete {
				writeError(w, http.StatusBadRequest, "value is a masked placeholder, not a real value")
				return
			}
			var ok bool
			if o.Value, ok = s.unmaskedValue(w, r, o.Path, o.Value); !ok {
				return
			}
		}
		ops = append(ops, vyos.ConfigOp{Op: o.Op, Path: o.Path, Value: o.Value})
	}

	if s.changesOwnContainer(ops) && s.imageInstallRunning() {
		writeError(w, http.StatusConflict, updateDuringInstallMessage)
		return
	}

	ops, err := s.expandCertificateToKeep(r.Context(), ops)
	if errors.Is(err, errNothingToKeep) {
		writeError(w, http.StatusConflict, "the certificate of this app stays the same without a PKI entry; discard that change")
		return
	}
	if errors.Is(err, vyos.ErrCommitRunning) {
		s.handleVyOSError(w, "applying configuration", err)
		return
	}
	if err != nil {
		s.Logger.Error("adding the certificate to the PKI", "error", err)
		writeError(w, http.StatusBadGateway, "can't add the certificate of this app to the PKI")
		return
	}

	confirmMinutes, change, ok := s.confirmMinutesFromSeconds(w, req.ConfirmSeconds)
	if !ok {
		return
	}
	started := time.Now()
	message, err := s.VyOS.Configure(r.Context(), ops, confirmMinutes)
	if vyos.IsTooLarge(err) {
		s.dropSafeApply(change)
		writeError(w, http.StatusRequestEntityTooLarge, "The changes are larger than VyOS accepts at once, by default 1 MB. Commit fewer changes at once.")
		return
	}
	if err != nil {
		s.handleChangeError(w, r, "applying configuration", err, change, confirmMinutes, started)
		return
	}

	writeJSON(w, http.StatusOK, s.newCommitResponse(confirmMinutes, started, message))
}

var errNothingToKeep = errors.New("api: no certificate to add to the PKI")

// expandCertificateToKeep fills in the certificate and key of this app where
// the frontend only asks for the PKI entry (`set pki certificate <name>`), so
// that the key never gets to the browser. An entry that exists by now, or that
// gets other content in the same commit, stays as it is. Without a certificate
// to add, it returns errNothingToKeep, because VyOS would create an empty entry.
func (s *Server) expandCertificateToKeep(ctx context.Context, ops []vyos.ConfigOp) ([]vyos.ConfigOp, error) {
	if s.Certificate == nil || s.Certificate.Name() == "" {
		return ops, nil
	}
	path := []string{"pki", "certificate", s.Certificate.Name()}
	isRequest := func(op vyos.ConfigOp) bool {
		return op.Op == vyos.OpSet && op.Value == "" && slices.Equal(op.Path, path)
	}
	index := slices.IndexFunc(ops, isRequest)
	hasContent := slices.ContainsFunc(ops, func(op vyos.ConfigOp) bool {
		return len(op.Path) >= len(path) && slices.Equal(op.Path[:len(path)], path) && !isRequest(op)
	})
	if index < 0 || hasContent {
		return ops, nil
	}
	exists, err := s.VyOS.Exists(ctx, path)
	if err != nil || exists {
		return ops, err
	}
	keep, err := s.Certificate.OpsToKeep()
	if err != nil {
		return nil, err
	}
	if len(keep) == 0 {
		return nil, errNothingToKeep
	}
	return slices.Insert(slices.DeleteFunc(ops, isRequest), index, keep...), nil
}

// unmaskedValue finds the value on the router that is displayed as masked, to
// delete one of several values of a leaf. If there isn't exactly one, it writes
// an error and returns false.
func (s *Server) unmaskedValue(w http.ResponseWriter, r *http.Request, path []string, masked string) (string, bool) {
	last := len(path) - 1
	tree, err := s.VyOS.ShowConfig(r.Context(), path[:last])
	if err != nil && !vyos.IsEmptyPath(err) {
		s.handleVyOSError(w, "fetching configuration", err)
		return "", false
	}
	node, _ := tree.(map[string]any)
	values, isList := node[path[last]].([]any)
	if !isList {
		values = []any{node[path[last]]}
	}
	var found []string
	for _, value := range values {
		if text, ok := value.(string); ok && mask.Value(path, text) == masked {
			found = append(found, text)
		}
	}
	switch len(found) {
	case 1:
		return found[0], true
	case 0:
		writeError(w, http.StatusConflict,
			"A value to delete doesn't exist on the router any more. Drop this change from the queue and reload the page.")
	default:
		writeError(w, http.StatusUnprocessableEntity,
			"Several values only differ in their user name or password, so it isn't clear which one to delete. Delete all of them, or use the command line of the router.")
	}
	return "", false
}

func (s *Server) handleCommitConfirm(w http.ResponseWriter, r *http.Request) {
	// Routed through /config-file (ConfigFileConfirm), not /configure:
	// real VyOS's /configure endpoint requires every command to carry a
	// non-empty 'path', with no exception for the confirm pseudo-op, so
	// a pathless {"op":"confirm"} is rejected there with "Malformed
	// command ...: missing 'path' field". /config-file has no such
	// requirement and confirms the exact same session-scoped pending
	// commit-confirm regardless of which endpoint started the timer.
	err := s.VyOS.ConfigFileConfirm(r.Context())
	if errors.Is(err, vyos.ErrNothingToConfirm) {
		writeError(w, http.StatusConflict,
			"VyOS has nothing to confirm. If you changed service https, it is still being applied: try again in a few seconds. Otherwise VyOS has already kept or undone the change.")
		return
	}
	if err != nil {
		s.handleVyOSError(w, "confirming configuration", err)
		return
	}
	s.safeApplyConfirmed()
	w.WriteHeader(http.StatusNoContent)
}

type importRequest struct {
	Content        string `json:"content"`
	Mode           string `json:"mode"` // "merge" | "load"
	ConfirmSeconds int    `json:"confirmSeconds,omitempty"`
}

var errNoVersions = errors.New("the saved configuration has no version at its end")

// runningVersions returns the comment at the end of the saved configuration, which
// has the versions of all its parts. They are those of the running VyOS, which
// converts the file when it starts. Without it, VyOS takes a file for a very old
// one, and converts it. That fails if it only has some parts, and can change what
// was written for the running version.
func (s *Server) runningVersions(ctx context.Context) (string, error) {
	saved, err := s.VyOS.ShowTextFile(ctx, savedConfigFile)
	if err != nil && !errors.Is(err, vyos.ErrNoFile) {
		return "", err
	}
	// Nothing else of the file, which has secrets.
	versions := strings.TrimSpace(configFooterPattern.FindString(saved))
	if versions == "" {
		return "", errNoVersions
	}
	return "// Warning: Do not remove the following line.\n" + versions + "\n", nil
}

// handleImportConfig applies an uploaded configuration file. Two
// modes, both ultimately backed by VyOS's /config-file endpoint (see
// vyos.Client.ConfigFileMerge/ConfigFileLoad's doc comments for the
// semantic difference and the "load" lockout risk):
//   - merge: additive overlay onto the current running config. A file without
//     a version gets the running one, see runningVersions.
//   - load: full replace of the candidate config - can lock the
//     caller out of the HTTPS API (and this app) if the uploaded file
//     doesn't include a working `service https` setup. The frontend
//     is expected to warn prominently and strongly encourage a
//     confirmSeconds window before calling this with mode=load; this
//     handler doesn't refuse an unconfirmed load outright (an
//     operator who knows what they're doing shouldn't be blocked),
//     but does enforce the same confirmSeconds bounds as handleCommit
//     when a window is requested at all.
func (s *Server) handleImportConfig(w http.ResponseWriter, r *http.Request) {
	var req importRequest
	if err := decodeJSON(w, r, &req); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "The file is too large: this app accepts about 2 MB.")
			return
		}
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	if strings.TrimSpace(req.Content) == "" {
		writeError(w, http.StatusBadRequest, "content must not be empty")
		return
	}
	if strings.Contains(req.Content, mask.MaskPlaceholder) {
		writeError(w, http.StatusBadRequest, "content contains masked placeholders; supply the real values")
		return
	}
	if req.Mode != "merge" && req.Mode != "load" {
		writeError(w, http.StatusBadRequest, "mode must be one of merge, load")
		return
	}
	confirmMinutes, change, ok := s.confirmMinutesFromSeconds(w, req.ConfirmSeconds)
	if !ok {
		return
	}
	// A whole configuration should tell, so a replacement goes to VyOS as it is.
	if req.Mode == "merge" && !strings.Contains(req.Content, "config-version:") {
		versions, err := s.runningVersions(r.Context())
		if err != nil {
			s.dropSafeApply(change)
		}
		if errors.Is(err, errNoVersions) {
			writeError(w, http.StatusConflict, "The file has no version line, and the saved configuration, from which it would get one, has none either. Save the configuration, then try again.")
			return
		}
		if err != nil {
			s.handleVyOSError(w, "reading the version of the configuration", err)
			return
		}
		req.Content += "\n\n" + versions
	}

	started := time.Now()
	var message string
	var err error
	if req.Mode == "load" {
		message, err = s.VyOS.ConfigFileLoad(r.Context(), req.Content, confirmMinutes)
		message = redactLoaded(message, req.Content)
	} else {
		message, err = s.VyOS.ConfigFileMerge(r.Context(), req.Content, confirmMinutes)
	}
	if vyos.IsTooLarge(err) {
		s.dropSafeApply(change)
		writeError(w, http.StatusRequestEntityTooLarge, "The file is larger than VyOS accepts, by default 1 MB.")
		return
	}
	if err != nil && req.Mode == "load" {
		err = s.withoutSecrets(err, func() ([]string, error) {
			current, err := s.VyOS.ShowRevision(r.Context(), 0)
			// VyOS then says which line of the file it can't read either.
			if _, unreadable := configdiff.Diff(req.Content, req.Content); unreadable != nil {
				return []string{current}, err
			}
			return []string{current, req.Content}, err
		})
	}
	if err != nil {
		s.handleChangeError(w, r, "importing configuration", err, change, confirmMinutes, started)
		return
	}

	writeJSON(w, http.StatusOK, s.newCommitResponse(confirmMinutes, started, message))
}

// savedConfigFile is where VyOS's own Save action persists to when no
// explicit file is given (vyos.Client.ConfigFileSave's own default) -
// handleRollback loads back from this same, fixed path, matching
// ConfigFileSave's behavior rather than accepting an arbitrary
// operator-supplied path (there's exactly one file this app's own
// Save/Commit & Save ever writes to).
const savedConfigFile = "/config/config.boot"

type rollbackRequest struct {
	ConfirmSeconds int `json:"confirmSeconds,omitempty"`
}

// handleRollback discards the running configuration's divergence from
// the last saved one - VyOS's own /config-file `load` semantics,
// pointed at savedConfigFile, replacing the entire candidate
// configuration with whatever's on disk (see
// vyos.Client.ConfigFileLoadFile's own doc comment for the full
// reasoning, including why this is a `load` from a file path rather
// than fetching/reformatting the file's content through this app).
//
// This is exactly as risky as any other full-config load: the saved
// configuration isn't automatically safe just because it predates the
// current session's commits (it may be exactly what those commits
// fixed), so this enforces the same confirmSeconds bounds as
// handleCommit/handleImportConfig - a caller should virtually always
// supply a confirm window here, though (mirroring handleImportConfig)
// this handler doesn't refuse an unconfirmed rollback outright.
func (s *Server) handleRollback(w http.ResponseWriter, r *http.Request) {
	var req rollbackRequest
	if err := decodeJSON(w, r, &req); err != nil && !errors.Is(err, io.EOF) {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	confirmMinutes, change, ok := s.confirmMinutesFromSeconds(w, req.ConfirmSeconds)
	if !ok {
		return
	}

	started := time.Now()
	message, err := s.VyOS.ConfigFileLoadFile(r.Context(), savedConfigFile, confirmMinutes)
	if err != nil {
		err = s.withoutSecrets(err, func() ([]string, error) {
			saved, err := s.VyOS.ShowTextFile(r.Context(), savedConfigFile)
			if err != nil {
				return nil, err
			}
			current, err := s.VyOS.ShowRevision(r.Context(), 0)
			return []string{current, saved}, err
		})
		s.handleChangeError(w, r, "rolling back configuration", err, change, confirmMinutes, started)
		return
	}
	if message != "" {
		if saved, err := s.VyOS.ShowTextFile(r.Context(), savedConfigFile); err != nil {
			message = hiddenLoadMessage
		} else {
			message = redactLoaded(message, saved)
		}
	}

	writeJSON(w, http.StatusOK, s.newCommitResponse(confirmMinutes, started, message))
}

type saveRequest struct {
	File string `json:"file,omitempty"`
}

func (s *Server) handleSave(w http.ResponseWriter, r *http.Request) {
	var req saveRequest
	// io.EOF means no body was sent at all (the default, empty save
	// request), which is valid - not a malformed one. Checking
	// r.ContentLength != 0 instead would be wrong: ContentLength is -1
	// (not 0) for a chunked/unknown-length body, e.g. HTTP/2 or any
	// client that doesn't pre-compute a Content-Length header, which
	// would wrongly be treated as "has a body" and fail decoding.
	if err := decodeJSON(w, r, &req); err != nil && !errors.Is(err, io.EOF) {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	// VyOS accepts remote URLs and arbitrary local paths here, so the
	// destination is never client-controlled.
	if req.File != "" {
		writeError(w, http.StatusBadRequest, "file must not be set")
		return
	}
	err := s.VyOS.ConfigFileSave(r.Context(), "")
	if errors.Is(err, vyos.ErrUnconfirmed) {
		writeError(w, http.StatusConflict, "A change with Safe apply waits for its confirmation, so nothing was saved. Confirm it, or wait until VyOS has undone it. Then save.")
		return
	}
	if err != nil {
		s.handleVyOSError(w, "saving configuration", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type revealRequest struct {
	Path     []string `json:"path"`
	Password string   `json:"password"`
}

type revealResponse struct {
	Value string `json:"value"`
}

// handleReveal returns the real, unmasked value of a single sensitive
// config leaf on demand - the one deliberate, explicitly-audited
// bypass of the masking every other config-reading endpoint applies
// (internal/mask). POST, not GET: the target path is itself a hint
// about which secret is being revealed, so it's kept out of a URL
// (unlike GET /api/config/tree?path=...), which browser history, the
// visible address bar, and some proxy/access logs would otherwise
// capture more readily than a request body.
//
// Deliberately scoped to sensitive leaves only - rejecting a
// non-sensitive path keeps this endpoint's audit log meaningful
// (every entry really is a secret being revealed) and its blast
// radius no wider than its stated purpose. A non-sensitive value is
// already visible via the ordinary GET /api/config/tree endpoint, so
// there's no reason to route it through here too.
//
// Deliberately does not support multi-value (array) leaves: VyOS's
// own returnValue op is documented as single-value only, and every
// sensitive leaf this app has encountered in practice (API keys,
// PSKs, passwords) is single-valued anyway - see docs/security.md for
// this and the other scope decisions.
//
// Asks for the password of the login each time, like handleBackup, and
// before anything about the path, so that the answer to a wrong one
// doesn't tell whether the path exists or is a secret.
func (s *Server) handleReveal(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var req revealRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	user, _ := auth.UserFromContext(r.Context())
	// Not 401, which the frontend takes for the end of the session.
	if !s.verifyPassword(w, r, user, req.Password, http.StatusForbidden, "Wrong password.") {
		s.Logger.Warn("reveal refused", "user", user, "path", strings.Join(req.Path, " "))
		return
	}
	if len(req.Path) == 0 {
		writeError(w, http.StatusBadRequest, "path must not be empty")
		return
	}
	if !mask.IsMaskedPath(req.Path) {
		writeError(w, http.StatusBadRequest, "this endpoint only reveals sensitive config leaves")
		return
	}

	value, err := s.VyOS.ReturnValue(r.Context(), req.Path)
	if err != nil {
		s.handleVyOSError(w, "revealing value", err)
		return
	}

	// Every successful reveal is logged at Warn (not Info) so it's
	// easy to grep/alert on separately from ordinary request traffic -
	// this is the audit trail. A later failure (bad path, VyOS
	// unreachable, ...) is already covered by the generic request
	// logger and handleVyOSError's own error-level logging; it isn't
	// a security event worth a second log line.
	s.Logger.Warn("sensitive value revealed", "user", user, "path", strings.Join(req.Path, " "))

	writeJSON(w, http.StatusOK, revealResponse{Value: value})
}

// configWriteActions are the handleVyOSError actions whose VyOS call may
// still complete after the client gave up waiting.
var configWriteActions = map[string]bool{
	"applying configuration":     true,
	"confirming configuration":   true,
	"importing configuration":    true,
	"rolling back configuration": true,
	"restoring configuration":    true,
	"saving configuration":       true,
}

const unconfirmedMessage = "Nothing was changed, because another change on this router still waits for its confirmation. It was made with Safe apply, or with commit-confirm on the command line. " +
	"Wait until it is confirmed or VyOS has undone it, then try again."

// handleVyOSError maps a vyos.APIError to an appropriate HTTP status
// and a message safe to show the user. A 401 from VyOS means our own
// stored VYOS_API_KEY is wrong or was revoked — that's a deployment
// misconfiguration, not something the end user did, so it's reported
// generically (with full detail logged server-side) rather than
// leaking API-key-related internals to the browser.
func (s *Server) handleVyOSError(w http.ResponseWriter, action string, err error) {
	status, message := s.vyosError(action, err)
	writeError(w, status, message)
}

func (s *Server) vyosError(action string, err error) (status int, message string) {
	if errors.Is(err, vyos.ErrNotConfigured) {
		// The frontend looks for this text, see useLiveState.ts.
		return http.StatusNotFound, "not configured"
	}
	if errors.Is(err, vyos.ErrOptionInPath) {
		return http.StatusBadRequest, "The app can't read a single name that starts with \"-\", because VyOS takes it for an option."
	}
	if errors.Is(err, vyos.ErrRefused) {
		// The frontend looks for this text, see isRefusedByVyOS in api.ts.
		// Each refresh would say the same, so only the first is logged.
		if _, logged := s.refusalsLogged.LoadOrStore(action, true); !logged {
			s.Logger.Warn("vyos refuses the command for its API", "action", action, "error", err)
		}
		return http.StatusNotImplemented, "refused by vyos"
	}
	if errors.Is(err, vyos.ErrCommitRunning) {
		s.Logger.Warn("vyos is busy with a commit", "action", action)
		if configWriteActions[action] {
			return http.StatusServiceUnavailable, "VyOS is still busy with another change, so nothing was sent. Try again in a moment."
		}
		return http.StatusServiceUnavailable, "VyOS is still applying a change. Try again in a moment."
	}
	if errors.Is(err, vyos.ErrUnconfirmed) {
		return http.StatusConflict, unconfirmedMessage
	}
	apiErr, ok := err.(*vyos.APIError)
	if !ok {
		if timedOut(err) && configWriteActions[action] {
			s.Logger.Warn("vyos api call timed out", "action", action, "error", err)
			return http.StatusGatewayTimeout, "VyOS did not answer in time, but " + afterTimeout(action)
		}
		s.Logger.Error("vyos api call failed", "action", action, "error", err)
		return http.StatusBadGateway, "failed " + action
	}

	// A commit also returns what the commit archive says, with the addresses.
	answer := mask.RedactLog(apiErr.Message)
	switch apiErr.StatusCode {
	case http.StatusUnauthorized:
		s.Logger.Error("vyos api key rejected", "action", action, "error", answer)
		return http.StatusInternalServerError, "server is misconfigured (VyOS API key rejected); contact your administrator"
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		// Typically a real validation error from VyOS's commit
		// process (e.g. "Protocol must be defined if specifying a
		// port"); safe and useful to show the user directly.
		message = withoutTraceback(answer)
		if message != answer {
			s.Logger.Error("vyos script failed", "action", action, "error", answer)
		}
		return http.StatusUnprocessableEntity, message
	default:
		s.Logger.Error("vyos api call failed", "action", action, "error", answer, "status", apiErr.StatusCode)
		return http.StatusBadGateway, "failed " + action
	}
}

// afterTimeout says what can have happened, and what to do. Nothing but the page
// knows that a change may still come, so a reload would unlock the lists of rules.
func afterTimeout(action string) string {
	switch action {
	case "applying configuration":
		// The page only waits for a change that has left the queue, see useLostChange.ts.
		return "the change may still be applied. Don't commit it again: discard it from the queue, and the page shows what the router has once VyOS is done, after 3 minutes at the latest. Don't reload the page until then. If the change is missing, make it again. Then save."
	case "confirming configuration":
		return "the change may still have been confirmed. Try again before the time is up."
	case "saving configuration":
		return "the configuration may still have been saved. Save again to be sure."
	default:
		return "the change may still be applied. The page shows it once VyOS is done, after 3 minutes at the latest. Don't reload the page or try again until then. Then save."
	}
}

func timedOut(err error) bool {
	var netErr net.Error
	return errors.Is(err, context.DeadlineExceeded) || (errors.As(err, &netErr) && netErr.Timeout())
}

// handleChangeError is handleVyOSError for a change that VyOS was asked for at
// started, with a commit-confirm timer unless confirmMinutes is 0. The answer
// says if the timer can be running although the change failed. If not, an install
// of VyOS doesn't have to wait for it.
func (s *Server) handleChangeError(w http.ResponseWriter, r *http.Request, action string, err error, change *safeApply, confirmMinutes int, started time.Time) {
	undo := s.undoAfterError(r.Context(), err, confirmMinutes, started)
	// VyOS goes on with a change if the browser goes away.
	if undo == nil && !errors.Is(err, context.Canceled) {
		s.dropSafeApply(change)
	}
	status, message := s.vyosError(action, err)
	writeJSON(w, status, errorBody{Error: message, Undo: undo})
}

func (s *Server) undoAfterError(ctx context.Context, err error, confirmMinutes int, started time.Time) *pendingUndo {
	if confirmMinutes == 0 {
		return nil
	}
	certain := false
	var apiErr *vyos.APIError
	switch {
	case errors.As(err, &apiErr):
		if apiErr.StatusCode != http.StatusBadRequest && apiErr.StatusCode < http.StatusInternalServerError {
			return nil
		}
		running, logErr := s.VyOS.ConfirmTimerStarted(ctx, time.Since(started))
		if logErr != nil {
			s.Logger.Warn("can't tell if VyOS will undo the failed change", "error", logErr)
		} else if !running {
			return nil
		}
		certain = running
	case !timedOut(err):
		return nil
	}
	return &pendingUndo{Seconds: secondsLeft(confirmMinutes, started), Certain: certain}
}

// tracebackPattern matches Python tracebacks, without the line behind them that
// names the error, and the texts between chained ones.
var tracebackPattern = regexp.MustCompile(
	`(?m)^Traceback \(most recent call last\):\n([ \t].*\n)*|\n?^(The above|During handling of the above) exception.*\n\n?`)

// noWirelessCard is how VyOS fails for any Wi-Fi interface without a card.
const noWirelessCard = "FileNotFoundError: [Errno 2] No such file or directory: '/sys/class/ieee80211'"

func withoutTraceback(message string) string {
	message = tracebackPattern.ReplaceAllString(message, "")
	return strings.ReplaceAll(message, noWirelessCard, "The router has no Wi-Fi card, or VyOS has no driver for it.")
}
