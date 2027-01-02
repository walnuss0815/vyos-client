package api

import (
	"net/http"
	"net/url"
	"regexp"
	"time"
)

// systemImageNamePattern is that of VyOS, but without letters of other alphabets
// and without a "-" at the start, which VyOS would take for an option. So a name is
// safe in a command.
var systemImageNamePattern = regexp.MustCompile(`^[A-Za-z0-9_.+][A-Za-z0-9_.+-]{0,63}$`)

// validateSystemImageName also refuses the two names that are no directory of
// an image, because names become part of a path.
func validateSystemImageName(name string) bool {
	return systemImageNamePattern.MatchString(name) && name != "." && name != ".."
}

// maxSystemImageURLLength is a sane upper bound against a pathological
// input, not a precisely-sourced spec value.
const maxSystemImageURLLength = 2048

var systemImageURLPattern = regexp.MustCompile(`^https?://[A-Za-z0-9._~:@/%+=,?#\[\]-]+$`)

// validateSystemImageURL restricts the install URL to http(s) with a
// host - VyOS's own CLI also accepts a local filesystem path (e.g.
// `/tmp/vyos-1.2.3-amd64.iso`, resolved on the router's own disk), but
// this app has no file-upload mechanism of its own to ever produce
// such a path meaningfully, so only the URL form this UI can actually
// offer is accepted.
func validateSystemImageURL(rawURL string) bool {
	if rawURL == "" || len(rawURL) > maxSystemImageURLLength {
		return false
	}
	u, err := url.Parse(rawURL)
	if err != nil {
		return false
	}
	if (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return false
	}
	// shortcut: '&' and other shell metacharacters are refused as defence in depth, since it is not verified that every supported VyOS release passes the URL without a shell; upgrade if a real download URL needs '&'
	return systemImageURLPattern.MatchString(rawURL)
}

type systemImageResponse struct {
	Name          string `json:"name"`
	IsDefaultBoot bool   `json:"isDefaultBoot"`
	IsRunning     bool   `json:"isRunning"`
}

type systemImagesResponse struct {
	Images []systemImageResponse `json:"images"`
	// Install is the last one since the start of the app, or null.
	Install *imageInstallResponse `json:"install"`
}

// handleSystemImages serves GET /api/system/images - the list of VyOS
// releases installed on this router (`show system image`), entirely
// distinct from the Container area's /api/container/images (podman
// images).
func (s *Server) handleSystemImages(w http.ResponseWriter, r *http.Request) {
	// Before the list, so that an install that has ended is in it.
	install := s.lastImageInstall()
	images, err := s.VyOS.ShowSystemImages(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching system images", err)
		return
	}
	out := make([]systemImageResponse, 0, len(images))
	for _, img := range images {
		out = append(out, systemImageResponse{
			Name:          img.Name,
			IsDefaultBoot: img.IsDefaultBoot,
			IsRunning:     img.IsRunning,
		})
	}
	writeJSON(w, http.StatusOK, systemImagesResponse{Images: out, Install: install})
}

type addSystemImageRequest struct {
	URL string `json:"url"`
}

type systemImageActionResponse struct {
	// Message is whatever text VyOS's own installer script printed,
	// surfaced as-is - see handlePullContainerImage's doc comment for
	// the identical convention.
	Message string `json:"message"`
}

// systemImageAddWriteDeadline is past maxImageInstallAnswer, so that the
// answer about an installer that hangs still arrives.
const systemImageAddWriteDeadline = 31 * time.Minute

// handleAddSystemImage serves POST /api/system/images
// ({"url": "https://..."}), which can take many minutes. The image that
// runs stays the default: only PUT /api/system/images/default switches.
//
// The install doesn't need the request, so it goes on without the browser. What
// became of it is then in the answer of handleSystemImages.
func (s *Server) handleAddSystemImage(w http.ResponseWriter, r *http.Request) {
	rc := http.NewResponseController(w)
	if err := rc.SetWriteDeadline(time.Now().Add(systemImageAddWriteDeadline)); err != nil {
		// Not every ResponseWriter implementation supports this - not
		// fatal, see handlePullContainerImage's identical handling.
		s.Logger.Warn("could not extend write deadline for system image install", "error", err)
	}

	var body addSystemImageRequest
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if !validateSystemImageURL(body.URL) {
		writeError(w, http.StatusBadRequest, "invalid or missing image URL")
		return
	}

	install, refused := s.startImageInstall(body.URL)
	if install == nil {
		writeError(w, http.StatusConflict, refused)
		return
	}
	select {
	case <-install.answered:
		s.writeImageInstallOutcome(w, install)
	case <-r.Context().Done():
	}
}

// systemImageDeleteWriteDeadline is set past vyos.DeleteSystemImage's
// 2-minute client timeout, for the same reason as
// systemImageAddWriteDeadline. vyos.SetDefaultSystemImage has the same
// timeout.
const systemImageDeleteWriteDeadline = 3 * time.Minute

// handleDeleteSystemImage serves DELETE /api/system/images?name=... -
// a query parameter, same rationale as handleDeleteContainerImage's
// doc comment (though system image names don't actually contain "/"
// or ":", the same convention is used here for consistency).
func (s *Server) handleDeleteSystemImage(w http.ResponseWriter, r *http.Request) {
	rc := http.NewResponseController(w)
	if err := rc.SetWriteDeadline(time.Now().Add(systemImageDeleteWriteDeadline)); err != nil {
		s.Logger.Warn("could not extend write deadline for system image delete", "error", err)
	}

	name := r.URL.Query().Get("name")
	if !validateSystemImageName(name) {
		writeError(w, http.StatusBadRequest, "invalid or missing image name")
		return
	}

	// Both it and the installer change the boot menu.
	if s.imageInstallRunning() {
		writeError(w, http.StatusConflict, imageInstallRunningMessage)
		return
	}

	message, err := s.VyOS.DeleteSystemImage(r.Context(), name)
	if err != nil {
		s.handleVyOSError(w, "deleting system image", err)
		return
	}
	writeJSON(w, http.StatusOK, systemImageActionResponse{Message: message})
}

type setDefaultSystemImageRequest struct {
	Name string `json:"name"`
}

// handleSetDefaultSystemImage serves PUT /api/system/images/default
// ({"name": "..."}) - which image the router boots next. It applies at
// once and doesn't reboot.
func (s *Server) handleSetDefaultSystemImage(w http.ResponseWriter, r *http.Request) {
	rc := http.NewResponseController(w)
	if err := rc.SetWriteDeadline(time.Now().Add(systemImageDeleteWriteDeadline)); err != nil {
		s.Logger.Warn("could not extend write deadline for setting the default system image", "error", err)
	}

	var body setDefaultSystemImageRequest
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if !validateSystemImageName(body.Name) {
		writeError(w, http.StatusBadRequest, "invalid or missing image name")
		return
	}

	// Both it and the installer change the boot menu.
	if s.imageInstallRunning() {
		writeError(w, http.StatusConflict, imageInstallRunningMessage)
		return
	}

	// Otherwise the reboot that undoes a change would start the other version.
	if err := s.VyOS.BetweenCommits(r.Context(), s.VyOS.RefuseUnconfirmed); err != nil {
		s.handleVyOSError(w, "setting the default system image", err)
		return
	}

	message, err := s.VyOS.SetDefaultSystemImage(r.Context(), body.Name)
	if err != nil {
		s.handleVyOSError(w, "setting the default system image", err)
		return
	}
	writeJSON(w, http.StatusOK, systemImageActionResponse{Message: message})
}
