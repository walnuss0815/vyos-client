package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/configdiff"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type backupRequest struct {
	Password string `json:"password"`
}

// downloadResponse is a file that the browser saves.
type downloadResponse struct {
	FileName string `json:"fileName"`
	Content  string `json:"content"`
}

// handleBackup returns the running configuration with all secrets in plain
// text, in the form that VyOS can load again. That is why it asks for the
// password of the login again and logs who has it.
func (s *Server) handleBackup(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var req backupRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	user, _ := auth.UserFromContext(r.Context())
	// Not 401, which the frontend takes for the end of the session.
	if !s.verifyPassword(w, r, user, req.Password, http.StatusForbidden, "Wrong password.") {
		return
	}

	backup, err := s.readBackup(r.Context())
	switch {
	case errors.Is(err, vyos.ErrNotConfigured):
		writeError(w, http.StatusConflict,
			"VyOS doesn't keep a history at the moment, and the backup is taken from it. Enter how many versions to keep under System > Commit Archive, such as 100, and try again.")
		return
	case errors.Is(err, errBackupOutdated):
		writeError(w, http.StatusConflict,
			"The newest entry in VyOS's history isn't the running configuration, so this would not be a complete backup. If a change is waiting for its confirmation, confirm it or wait until VyOS has undone it. Otherwise, commit any change and try again.")
		return
	case err != nil:
		s.handleVyOSError(w, "creating the backup", err)
		return
	}
	s.Logger.Warn("configuration backup downloaded", "user", user)
	writeJSON(w, http.StatusOK, backup)
}

var errBackupOutdated = errors.New("the newest revision isn't the running configuration")

// VyOS writes this at the end of each configuration file. Without it, it would
// convert the file as if it came from the oldest version.
var configFooterPattern = regexp.MustCompile(`\n// vyos-config-version: "[^"\n]+"\n// Release version: \S+\s*$`)

var notInHostname = regexp.MustCompile(`[^A-Za-z0-9.-]+`)

// readBackup returns the newest revision, if it is complete and the running
// configuration. It isn't while a commit waits for its confirmation, for
// example. Its errors don't contain anything of the configuration.
func (s *Server) readBackup(ctx context.Context) (*downloadResponse, error) {
	if _, err := s.VyOS.ShowRevisions(ctx); err != nil {
		return nil, err
	}
	content, err := s.VyOS.ShowRevision(ctx, 0)
	if err != nil {
		return nil, err
	}
	if !configFooterPattern.MatchString(content) {
		return nil, errors.New("the newest revision has no version at its end")
	}
	running, current, err := s.matchesRunning(ctx, content)
	if err != nil {
		return nil, err
	}
	if !current {
		return nil, errBackupOutdated
	}

	hostname := "vyos"
	if tree, ok := running.(map[string]any); ok {
		if system, ok := tree["system"].(map[string]any); ok {
			if name, ok := system["host-name"].(string); ok {
				hostname = notInHostname.ReplaceAllString(name, "-")
			}
		}
	}
	return &downloadResponse{
		FileName: fmt.Sprintf("%s-%s.boot", hostname, time.Now().UTC().Format("2006-01-02T15-04-05")),
		Content:  content,
	}, nil
}

// matchesRunning returns the running configuration, and whether the given one
// has the same settings. Its errors don't contain anything of either.
func (s *Server) matchesRunning(ctx context.Context, content string) (running any, matches bool, err error) {
	running, err = s.VyOS.ShowConfig(ctx, nil)
	var apiErr *vyos.APIError
	if errors.As(err, &apiErr) {
		return nil, false, fmt.Errorf("the running configuration can't be read (http %d)", apiErr.StatusCode)
	}
	if err != nil {
		return nil, false, err
	}
	matches, err = configdiff.Matches(content, running)
	return running, matches, err
}
