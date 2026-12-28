package api

import (
	"context"
	"errors"
	"html"
	"net/http"
	"strconv"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/configdiff"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type revisionsResponse struct {
	Revisions []vyos.Revision `json:"revisions"`
}

func (s *Server) handleRevisions(w http.ResponseWriter, r *http.Request) {
	revisions, err := s.VyOS.ShowRevisions(r.Context())
	if err != nil {
		s.handleVyOSError(w, "loading the history", err)
		return
	}
	writeJSON(w, http.StatusOK, revisionsResponse{Revisions: revisions})
}

// listedRevision is a revision as the user has seen it in the list. Its number
// isn't enough, because each commit shifts them.
type listedRevision struct {
	number int
	time   string
	// newest is the time of the first revision in the list. Scripts can
	// commit twice in a second, and then the time alone doesn't tell the
	// revisions apart.
	newest string
}

// revisionNumber reads the number of a revision from the path. It becomes part
// of a file name, so only its normal form is accepted.
func revisionNumber(w http.ResponseWriter, r *http.Request) (int, bool) {
	raw := r.PathValue("number")
	number, err := strconv.Atoi(raw)
	if err != nil || number < 0 || strconv.Itoa(number) != raw {
		writeError(w, http.StatusBadRequest, "invalid revision number")
		return 0, false
	}
	return number, true
}

// checkRevision reads the list again. If it isn't the one that the user has
// seen, it writes an error and returns false.
func (s *Server) checkRevision(w http.ResponseWriter, r *http.Request, listed listedRevision) bool {
	revisions, err := s.VyOS.ShowRevisions(r.Context())
	if err != nil {
		s.handleVyOSError(w, "loading the history", err)
		return false
	}
	if listed.number >= len(revisions) ||
		revisions[listed.number].Time != listed.time || revisions[0].Time != listed.newest {
		writeError(w, http.StatusConflict,
			"The configuration was changed in the meantime, so this entry has another number now. Close this and choose it again.")
		return false
	}
	return true
}

type revisionDiffResponse struct {
	Lines []configdiff.Line `json:"lines"`
}

// handleRevisionDiff returns what a revision has changed, compared to the one
// before it, or with ?restore=true what restoring it would change. VyOS has a
// command for this, but it returns nothing on 2026.03.
func (s *Server) handleRevisionDiff(w http.ResponseWriter, r *http.Request) {
	number, ok := revisionNumber(w, r)
	if !ok {
		return
	}
	query := r.URL.Query()
	from, to := number+1, number
	if query.Get("restore") == "true" {
		from = 0
	}
	oldText, newText, err := s.showRevisions(r.Context(), from, to)
	// Afterwards, so that a commit in the meantime can't mix up the files.
	if !s.checkRevision(w, r, listedRevision{number, query.Get("time"), query.Get("newest")}) {
		return
	}
	if err != nil {
		s.handleVyOSError(w, "loading the revision", err)
		return
	}
	lines, err := configdiff.Diff(oldText, newText)
	if err != nil {
		s.Logger.Error("revision can't be compared", "revision", number, "error", err)
		writeError(w, http.StatusBadGateway, "This configuration can't be compared: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, revisionDiffResponse{Lines: lines})
}

func (s *Server) showRevisions(ctx context.Context, first, second int) (string, string, error) {
	a, err := s.VyOS.ShowRevision(ctx, first)
	if err != nil {
		return "", "", err
	}
	b, err := s.VyOS.ShowRevision(ctx, second)
	return a, b, err
}

type restoreRequest struct {
	Time           string `json:"time"`
	Newest         string `json:"newest"`
	ConfirmSeconds int    `json:"confirmSeconds,omitempty"`
}

// handleRestoreRevision makes a revision the running configuration, with the
// same risk of a lockout as handleRollback. VyOS loads it from its own
// archive, so its secrets never leave the router.
func (s *Server) handleRestoreRevision(w http.ResponseWriter, r *http.Request) {
	number, ok := revisionNumber(w, r)
	if !ok {
		return
	}
	var req restoreRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	confirmMinutes, ok := confirmMinutesFromSeconds(w, req.ConfirmSeconds)
	if !ok {
		return
	}
	if !s.checkRevision(w, r, listedRevision{number, req.Time, req.Newest}) {
		return
	}
	started := time.Now()
	if err := s.VyOS.LoadRevision(r.Context(), number, confirmMinutes); err != nil {
		s.handleChangeError(w, r, "restoring configuration", s.withoutSecrets(err, func() ([]string, error) {
			current, revision, err := s.showRevisions(r.Context(), 0, number)
			return []string{current, revision}, err
		}), confirmMinutes, started)
		return
	}
	writeJSON(w, http.StatusOK, newCommitResponse(confirmMinutes))
}

// withoutSecrets masks the secrets of the given configurations, the current one
// and the loaded one, in what VyOS answered to loading it: unlike in a commit,
// the user didn't enter them.
func (s *Server) withoutSecrets(err error, configs func() ([]string, error)) error {
	var apiErr *vyos.APIError
	if !errors.As(err, &apiErr) {
		return err
	}
	message := "VyOS rejected this configuration."
	if texts, err := configs(); err == nil {
		// VyOS escapes the output of its scripts.
		if redacted, err := configdiff.Redact(html.UnescapeString(apiErr.Message), texts...); err == nil {
			message = redacted
		}
	}
	return &vyos.APIError{StatusCode: apiErr.StatusCode, Message: message}
}
