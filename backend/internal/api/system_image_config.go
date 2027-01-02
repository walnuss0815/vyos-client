package api

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/configdiff"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type systemImageChangesResponse struct {
	// Lines are what the saved configuration has (added) or lacks compared to
	// the one in the image: the changes since the install.
	Lines []configdiff.Line `json:"lines"`
	// UnsavedChanges is true if the running configuration has more changes, which
	// any reboot loses.
	UnsavedChanges bool `json:"unsavedChanges"`
	// OtherVersion is true if another version of VyOS has written the one in the
	// image. Then Lines can also come from a conversion.
	OtherVersion bool `json:"otherVersion"`
}

// notInImage are the words that "show file" doesn't take for the name of an image
// before "://": it would download the file, or read the running system or the disk.
var notInImage = []string{"http", "https", "ftp", "ftps", "sftp", "ssh", "scp", "tftp", "running", "disk-install"}

// handleSystemImageChanges serves GET /api/system/images/changes?name=...
func (s *Server) handleSystemImageChanges(w http.ResponseWriter, r *http.Request) {
	name := r.URL.Query().Get("name")
	if !validateSystemImageName(name) {
		writeError(w, http.StatusBadRequest, "invalid or missing image name")
		return
	}
	const action = "comparing the configuration"
	images, err := s.readImages(r.Context())
	if err != nil {
		s.handleVyOSError(w, action, err)
		return
	}
	if !slices.Contains(images.names, name) || slices.Contains(notInImage, name) {
		writeError(w, http.StatusNotFound, "The router has no image with this name, or VyOS can't read files of an image with such a name.")
		return
	}
	inImage, err := s.VyOS.ShowTextFile(r.Context(), name+"://opt/vyatta/etc/config/config.boot")
	if errors.Is(err, vyos.ErrNoFile) {
		writeError(w, http.StatusNotFound, "This image has no configuration that can be read. It may be encrypted.")
		return
	}
	if err != nil {
		s.handleVyOSError(w, action, err)
		return
	}
	saved, err := s.VyOS.ShowTextFile(r.Context(), savedConfigFile)
	if err != nil {
		s.handleVyOSError(w, action, err)
		return
	}
	lines, err := configdiff.Diff(inImage, saved)
	if err != nil {
		s.handleVyOSError(w, action, err)
		return
	}
	_, isSaved, err := s.matchesRunning(r.Context(), saved)
	if err != nil {
		s.handleVyOSError(w, action, err)
		return
	}
	writeJSON(w, http.StatusOK, systemImageChangesResponse{
		Lines:          lines,
		UnsavedChanges: !isSaved,
		OtherVersion:   releaseVersion(inImage) != releaseVersion(saved),
	})
}

type systemImageMigrationResponse struct {
	// Time is that of the newest migration by the clock of the router, in the
	// form of a revision. It is empty if VyOS never had to change anything.
	Time string `json:"time,omitempty"`
	// FromVersion and ToVersion tell whether it belongs to the last update: an
	// install also copies what older migrations have left behind.
	FromVersion string            `json:"fromVersion,omitempty"`
	ToVersion   string            `json:"toVersion,omitempty"`
	Lines       []configdiff.Line `json:"lines"`
	// ConfigLoaded is whether VyOS has loaded the whole configuration at its
	// last start, or null if that isn't known.
	ConfigLoaded *bool `json:"configLoaded"`
}

var (
	preMigrationPattern   = regexp.MustCompile(`^config\.boot\.(\d{8}-\d{6})\.pre-migration$`)
	releaseVersionPattern = regexp.MustCompile(`(?m)^// Release version: (\S+)\s*$`)
)

// configStatusFile has 0 or 1, written by VyOS when it has started.
const configStatusFile = "/tmp/vyos-config-status"

// handleSystemImageMigration serves GET /api/system/images/migration.
func (s *Server) handleSystemImageMigration(w http.ResponseWriter, r *http.Request) {
	answer, err := s.readMigration(r.Context())
	if err != nil {
		s.handleVyOSError(w, "reading what the update has changed", err)
		return
	}
	writeJSON(w, http.StatusOK, answer)
}

func (s *Server) readMigration(ctx context.Context) (*systemImageMigrationResponse, error) {
	answer := &systemImageMigrationResponse{Lines: []configdiff.Line{}}
	status, err := s.VyOS.ShowTextFile(ctx, configStatusFile)
	if errors.Is(err, vyos.ErrCommitRunning) {
		return nil, err
	}
	if status = strings.TrimSpace(status); err == nil && (status == "0" || status == "1") {
		loaded := status == "0"
		answer.ConfigLoaded = &loaded
	}

	directory, _, err := s.VyOS.ShowFile(ctx, "/config")
	if err != nil {
		return nil, err
	}
	if directory == nil {
		return nil, errors.New("/config isn't a directory")
	}
	newest := ""
	for _, entry := range directory.Entries {
		if preMigrationPattern.MatchString(entry.Name) {
			newest = max(newest, entry.Name)
		}
	}
	if newest == "" {
		return answer, nil
	}
	old, err := s.VyOS.ShowTextFile(ctx, "/config/"+newest)
	if err != nil {
		return nil, err
	}
	migrated, err := s.migratedConfig(ctx)
	if err != nil {
		return nil, err
	}
	if answer.Lines, err = configdiff.Diff(old, migrated); err != nil {
		return nil, err
	}
	if at, err := time.Parse("20060102-150405", preMigrationPattern.FindStringSubmatch(newest)[1]); err == nil {
		answer.Time = at.Format(time.DateTime)
	}
	answer.FromVersion, answer.ToVersion = releaseVersion(old), releaseVersion(migrated)
	return answer, nil
}

// migratedConfig returns the configuration that this version of VyOS has started
// with, from the history, or else the saved one.
//
// shortcut: the saved one also has what was changed since. Only a router
// without a history, or with a very short one, needs it.
func (s *Server) migratedConfig(ctx context.Context) (string, error) {
	saved, err := s.VyOS.ShowTextFile(ctx, savedConfigFile)
	if err != nil {
		return "", err
	}
	revisions, err := s.VyOS.ShowRevisions(ctx)
	if errors.Is(err, vyos.ErrNotConfigured) {
		return saved, nil
	}
	if err != nil {
		return "", err
	}
	for _, revision := range revisions {
		// The name depends on the version.
		if revision.Via != "init" && revision.Via != "vyos-boot-config-loader" {
			continue
		}
		started, err := s.VyOS.ShowRevision(ctx, revision.Number)
		if err != nil {
			return "", err
		}
		now, err := s.VyOS.ShowRevisions(ctx)
		if err != nil {
			return "", err
		}
		if !(listedRevision{revision.Number, revision.Time, revisions[0].Time}).isIn(now) {
			// A commit has shifted the numbers. Pages repeat this.
			return "", vyos.ErrCommitRunning
		}
		if releaseVersion(started) == releaseVersion(saved) {
			return started, nil
		}
		break
	}
	return saved, nil
}

func releaseVersion(config string) string {
	if m := releaseVersionPattern.FindStringSubmatch(config); m != nil {
		return m[1]
	}
	return ""
}
