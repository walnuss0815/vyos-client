package api

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"sync/atomic"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/mask"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// atomicDuration is a time that tests shorten while the goroutine of an earlier install
// can still read it.
type atomicDuration struct{ ns atomic.Int64 }

func duration(d time.Duration) *atomicDuration {
	v := new(atomicDuration)
	v.ns.Store(int64(d))
	return v
}

func (v *atomicDuration) Get() time.Duration { return time.Duration(v.ns.Load()) }

// Swap sets the time and returns the one before.
func (v *atomicDuration) Swap(d time.Duration) time.Duration {
	return time.Duration(v.ns.Swap(int64(d)))
}

// The times of an install. Only so tests can shorten them (export_test.go).
var (
	imageInstallPoll = duration(3 * time.Second)
	// maxImageInstallSilence is how long VyOS may take to answer after the
	// installer has ended.
	maxImageInstallSilence = duration(30 * time.Second)
	// maxImageInstallAnswer is when the app says that the install takes too long.
	maxImageInstallAnswer = duration(30 * time.Minute)
	// maxImageRestore is how long the app tries to make the old image the
	// default again. It is enough for a restart of the API or the router.
	maxImageRestore = duration(5 * time.Minute)
)

const (
	// maxAPIGrowth is how many bytes more the API of VyOS may use during an
	// install. At a wrong signature, the installer repeats its question as fast
	// as it can, and the API keeps all of it: 10 to 35 MB per second were
	// measured, until a router with 4 GB stopped answering.
	maxAPIGrowth = 300 << 20
	// maxInstallerText is more than the installer says in an install that works.
	maxInstallerText = 8 << 10
)

// imageInstall is the newest install of an image that the app has started. It is
// only kept in memory. Server.imageInstallMu guards everything but answered.
type imageInstall struct {
	since   time.Time
	running bool
	outcome imageInstallOutcome
	// answered is closed with the first outcome.
	answered chan struct{}
}

// imageInstallOutcome is a result, or else an error with its HTTP status.
type imageInstallOutcome struct {
	result *addSystemImageResponse
	status int
	err    string
}

type addSystemImageResponse struct {
	// Message is what the installer has said.
	Message string `json:"message"`
	// Warning is what the app says about the default image.
	Warning string `json:"warning,omitempty"`
	// Name is that of the new image.
	Name string `json:"name"`
	// SignatureValid is true only if VyOS has said so.
	SignatureValid bool `json:"signatureValid"`
	// IsDefaultBoot is true if the image that runs couldn't be made the default
	// again, so that the next reboot starts the new one.
	IsDefaultBoot bool `json:"isDefaultBoot"`
}

// imageInstallResponse is for a page that wasn't there when the install ended.
type imageInstallResponse struct {
	Since   time.Time               `json:"since"`
	Running bool                    `json:"running"`
	Result  *addSystemImageResponse `json:"result,omitempty"`
	// Error can be there while the install is running: then it hangs.
	Error string `json:"error,omitempty"`
}

func (s *Server) lastImageInstall() *imageInstallResponse {
	s.imageInstallMu.Lock()
	defer s.imageInstallMu.Unlock()
	last := s.imageInstall
	if last == nil {
		return nil
	}
	return &imageInstallResponse{Since: last.since, Running: last.running, Result: last.outcome.result, Error: last.outcome.err}
}

func (s *Server) imageInstallRunning() bool {
	last := s.lastImageInstall()
	return last != nil && last.Running
}

// imageNameUnusable is about the name of the running image.
const imageNameUnusable = "The running image has the name %q, which the app can't pass to VyOS. It couldn't make it the default again after the install, so "

const imageInstallRunningMessage = "VyOS is already installing an image. Wait until it is finished."

// safeApplyStart is how long the timer of a change with Safe apply can be missing:
// until VyOS has answered, and then about 40 seconds if service https changes.
const safeApplyStart = 2 * time.Minute

// safeApply is a change with Safe apply that can have started a timer.
type safeApply struct{ started time.Time }

// beginSafeApply returns nil during an install. Otherwise no install can start
// before the timer of the change is there to be seen, or dropSafeApply is called.
func (s *Server) beginSafeApply() *safeApply {
	s.imageInstallMu.Lock()
	defer s.imageInstallMu.Unlock()
	if s.imageInstall != nil && s.imageInstall.running {
		return nil
	}
	change := &safeApply{started: time.Now()}
	s.safeApplies = append(s.safeApplies, change)
	return change
}

// dropSafeApply is for a change that hasn't started a timer, or nil.
func (s *Server) dropSafeApply(change *safeApply) {
	s.imageInstallMu.Lock()
	defer s.imageInstallMu.Unlock()
	s.safeApplies = slices.DeleteFunc(s.safeApplies, func(c *safeApply) bool { return c == change })
}

func (s *Server) safeApplyConfirmed() {
	s.imageInstallMu.Lock()
	defer s.imageInstallMu.Unlock()
	s.safeApplies = nil
}

// startImageInstall returns nil and the reason if nothing may be installed now.
func (s *Server) startImageInstall(address string) (started *imageInstall, refused string) {
	s.imageInstallMu.Lock()
	defer s.imageInstallMu.Unlock()
	if s.imageInstall != nil && s.imageInstall.running {
		return nil, imageInstallRunningMessage
	}
	s.safeApplies = slices.DeleteFunc(s.safeApplies, func(c *safeApply) bool { return time.Since(c.started) >= safeApplyStart })
	if len(s.safeApplies) > 0 {
		return nil, "A change with Safe apply was started less than two minutes ago. Confirm it, or wait. Then install the image."
	}
	install := &imageInstall{since: time.Now(), running: true, answered: make(chan struct{})}
	s.imageInstall = install
	go func() {
		// Without the context of the request: the old image has to become the
		// default again even if nobody waits for the answer.
		outcome := s.runImageInstall(context.Background(), install, address)
		s.reportImageInstall(install, outcome, false)
	}()
	return install, ""
}

// WatchImageInstall is for the start of the app. If an install of the API is
// running, which goes on without the app that has asked for it, it does the rest:
// the running image becomes the default again. Nothing is stored for that, so an
// install that has ended before the app is back isn't noticed.
func (s *Server) WatchImageInstall(ctx context.Context) {
	isRunning, ok := s.waitForInstallers(ctx)
	if !ok || !isRunning {
		return
	}
	before, ok := s.waitForImages(ctx)
	if !ok {
		return
	}
	install := &imageInstall{since: time.Now(), running: true, answered: make(chan struct{})}
	for {
		// What a user has started meanwhile is either refused because of this
		// installer, or it is the installer and does the rest itself.
		attempt := s.claimImageInstall(install)
		if attempt == nil {
			break
		}
		for s.isRunning(attempt) {
			if !sleep(ctx, imageInstallPoll.Get()) {
				return
			}
		}
		if s.hasInstalled(attempt) {
			return
		}
		if isRunning, ok = s.waitForInstallers(ctx); !ok {
			return
		}
		if isRunning {
			continue
		}
		// It has ended during the attempt.
		now, ok := s.waitForImages(ctx)
		if !ok || now.defaultBoot == now.running || now.defaultBoot == before.defaultBoot {
			return
		}
	}
	s.Logger.Info("watching the install of a VyOS image that is running already")
	before.isLate = true
	if !validateSystemImageName(before.running) {
		s.reportImageInstall(install, imageInstallOutcome{status: http.StatusConflict,
			err: fmt.Sprintf(imageNameUnusable, before.running) + "the next reboot can start the new version. Set the default on the command line of the router."}, false)
		return
	}
	s.reportImageInstall(install, s.watchImageInstaller(ctx, install, before, "", nil), false)
}

// claimImageInstall makes install the newest one, or returns the one that runs.
func (s *Server) claimImageInstall(install *imageInstall) (running *imageInstall) {
	s.imageInstallMu.Lock()
	defer s.imageInstallMu.Unlock()
	if s.imageInstall != nil && s.imageInstall.running {
		return s.imageInstall
	}
	s.imageInstall = install
	return nil
}

func (s *Server) isRunning(install *imageInstall) bool {
	s.imageInstallMu.Lock()
	defer s.imageInstallMu.Unlock()
	return install.running
}

func (s *Server) hasInstalled(install *imageInstall) bool {
	s.imageInstallMu.Lock()
	defer s.imageInstallMu.Unlock()
	return install.outcome.result != nil
}

// waitForInstallers reports whether the API of VyOS installs an image, as soon as it
// answers: it starts after the containers do. ok is false if ctx is done.
func (s *Server) waitForInstallers(ctx context.Context) (isRunning, ok bool) {
	for {
		installers, err := s.VyOS.ShowImageInstallers(ctx)
		if err == nil {
			return installers.API > 0, true
		}
		if !sleep(ctx, imageInstallPoll.Get()) {
			return false, false
		}
	}
}

func (s *Server) waitForImages(ctx context.Context) (images imagesBefore, ok bool) {
	for {
		images, err := s.readImages(ctx)
		if err == nil {
			return images, true
		}
		if !sleep(ctx, imageInstallPoll.Get()) {
			return images, false
		}
	}
}

// sleep returns false if ctx is done.
func sleep(ctx context.Context, d time.Duration) bool {
	select {
	case <-ctx.Done():
		return false
	case <-time.After(d):
		return true
	}
}

// reportImageInstall replaces an earlier outcome.
func (s *Server) reportImageInstall(install *imageInstall, outcome imageInstallOutcome, running bool) {
	s.imageInstallMu.Lock()
	defer s.imageInstallMu.Unlock()
	install.outcome, install.running = outcome, running
	select {
	case <-install.answered:
	default:
		close(install.answered)
	}
}

func (s *Server) writeImageInstallOutcome(w http.ResponseWriter, install *imageInstall) {
	s.imageInstallMu.Lock()
	outcome := install.outcome
	s.imageInstallMu.Unlock()
	if outcome.result != nil {
		writeJSON(w, http.StatusOK, outcome.result)
		return
	}
	writeError(w, outcome.status, outcome.err)
}

func (s *Server) runImageInstall(ctx context.Context, install *imageInstall, address string) imageInstallOutcome {
	before, refused := s.checkBeforeImageInstall(ctx)
	if refused != nil {
		return *refused
	}
	s.Logger.Info("installing a VyOS image", "running", before.running)

	answers := make(chan installerAnswer, 1)
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	go func() {
		message, err := s.VyOS.AddSystemImage(ctx, address)
		answers <- installerAnswer{message, err}
	}()
	return s.watchImageInstaller(ctx, install, before, address, answers)
}

type installerAnswer struct {
	message string
	err     error
}

// watchImageInstaller returns when the installer has ended, which can be long
// after it has reported that it hangs. Without answers, nobody is connected to it.
func (s *Server) watchImageInstaller(ctx context.Context, install *imageInstall, before imagesBefore, address string, answers <-chan installerAnswer) imageInstallOutcome {
	ticker := time.NewTicker(imageInstallPoll.Get())
	defer ticker.Stop()
	cut, hangs, gone, memoryBefore := answers == nil, false, 0, int64(0)
	lastSeen := time.Now()
	// Whether others were installing too, at any time and when last seen.
	var others, othersAtEnd bool
	for {
		select {
		case a := <-answers:
			var apiErr *vyos.APIError
			if errors.As(a.err, &apiErr) && apiErr.StatusCode < http.StatusInternalServerError {
				err := &vyos.APIError{StatusCode: apiErr.StatusCode, Message: redactImageAddress(apiErr.Message, address)}
				return s.finishImageInstall(ctx, before, "", err, others)
			}
			if a.err == nil {
				return s.finishImageInstall(ctx, before, redactImageAddress(a.message, address), nil, othersAtEnd)
			}
			// The web server of VyOS has given up, or its API has crashed. That
			// says nothing about the installer.
			s.Logger.Warn("lost the connection to VyOS during the install of an image", "error", redactImageAddress(a.err.Error(), address))
			cut = true
		case <-ticker.C:
			if !hangs {
				// What can't be read is 0, and then the time has to do.
				memory, _ := s.VyOS.APIMemory(ctx)
				memoryBefore = cmp.Or(memoryBefore, memory)
				if memory-memoryBefore > maxAPIGrowth || time.Since(install.since) >= maxImageInstallAnswer.Get() {
					hangs = true
					s.Logger.Error("the installer of VyOS hangs or is very slow", "since", install.since, "api_memory", memory)
					s.reportImageInstall(install, imageInstallOutcome{status: http.StatusGatewayTimeout, err: imageInstallHangs}, true)
				}
			}
			installers, err := s.VyOS.ShowImageInstallers(ctx)
			if err != nil {
				continue
			}
			othersAtEnd = installers.CLI > 0 || installers.API > 1
			others = others || othersAtEnd
			if installers.API > 0 {
				gone, lastSeen = 0, time.Now()
			} else if gone++; cut && gone > 1 || time.Since(lastSeen) > maxImageInstallSilence.Get() {
				// Without a cut, the router has rebooted, or something between
				// has dropped the connection without a word.
				return s.finishImageInstall(ctx, before, "", errImageInstallCut, others)
			}
		}
	}
}

var errImageInstallCut = errors.New("api: the connection was cut during the install")

const (
	endInstaller = "On the router: sudo pkill -f image_installer.py. Then delete the file that it leaves behind, about 600 MB: sudo find /root -maxdepth 1 -name '*.iso' -delete"

	imageInstallWrongSignature = "The signature next to the ISO file is wrong, so nothing was installed. Don't use this file. " + deleteLeftover

	imageInstallHangs = "The installer of VyOS hangs, or it is very slow. Most likely the signature next to the ISO file is wrong: then VyOS asks a question that nobody can answer, and uses more and more memory until the router stops answering. " +
		"Reboot the router soon, which ends the installer and doesn't start the new version. Or end only the installer. " + endInstaller

	imageInstallDied = "The app lost the connection to VyOS, and the installer has ended without a new image. Check the log of the router. If the signature next to the ISO file is wrong, VyOS uses up the memory of the router until its API crashes. " +
		deleteLeftover

	deleteLeftover = "The installer can leave a file of about 600 MB behind. Delete it on the router with: sudo find /root -maxdepth 1 -name '*.iso' -delete"

	imageInstallDefaultUnclear = "The installer has ended. The next reboot starts %s and not %s, which runs now. That can come from this install: the app was restarted meanwhile and doesn't know what was the default before. If you haven't chosen %s yourself, set %s as default boot."

	imageInstallUnknownName = "VyOS says that it has installed the image, but it isn't certain which one of the list that is. Look at the list of images."

	imageInstallCutUnknownName = "The app lost the connection to VyOS during the install, and it isn't certain whether the image was installed. These are new in the list, or were made the default: "

	imageInstallUnknownSignature = "The app lost the connection to VyOS during the install, but the installer has finished. What it said is lost, so it isn't known whether the signature of the image is valid."
)

var (
	errConfirmPending = errors.New("api: a commit waits for its confirmation")
	errNotSaved       = errors.New("api: the running configuration isn't saved")
)

// imagesBefore are the images of the router before an install.
type imagesBefore struct {
	names                []string
	running, defaultBoot string
	// isLate is true if the install was running already when they were read, so
	// that it can have changed the default before.
	isLate bool
}

func (s *Server) readImages(ctx context.Context) (imagesBefore, error) {
	var before imagesBefore
	images, err := s.VyOS.ShowSystemImages(ctx)
	for _, image := range images {
		before.names = append(before.names, image.Name)
		if image.IsRunning {
			before.running = image.Name
		}
		if image.IsDefaultBoot {
			before.defaultBoot = image.Name
		}
	}
	return before, err
}

// checkBeforeImageInstall returns what is installed, or why nothing may be.
func (s *Server) checkBeforeImageInstall(ctx context.Context) (before imagesBefore, refused *imageInstallOutcome) {
	const action = "checking the router before the install"
	conflict := func(message string) (imagesBefore, *imageInstallOutcome) {
		return imagesBefore{}, &imageInstallOutcome{status: http.StatusConflict, err: message}
	}
	failed := func(err error) (imagesBefore, *imageInstallOutcome) {
		status, message := s.vyosError(action, err)
		return imagesBefore{}, &imageInstallOutcome{status: status, err: message}
	}

	// One that the command line has started, or the app before its restart.
	installers, err := s.VyOS.ShowImageInstallers(ctx)
	if err != nil {
		return failed(err)
	}
	if installers.API+installers.CLI > 0 {
		return conflict(imageInstallRunningMessage + " If it never ends, the signature next to its ISO file is probably wrong. " + endInstaller)
	}

	if before, err = s.readImages(ctx); err != nil {
		return failed(err)
	}
	if before.running == "" {
		return conflict("VyOS doesn't say which image is running, so nothing was installed. A live system can't be updated.")
	}
	if !validateSystemImageName(before.running) {
		return conflict(fmt.Sprintf(imageNameUnusable, before.running) + "nothing was installed. Update VyOS on the command line of the router.")
	}

	err = s.VyOS.BetweenCommits(ctx, func(ctx context.Context) error {
		pending, err := s.VyOS.ConfirmPending(ctx)
		if err != nil {
			return err
		}
		if pending {
			return errConfirmPending
		}
		saved, err := s.VyOS.ShowTextFile(ctx, savedConfigFile)
		if errors.Is(err, vyos.ErrNoFile) {
			return errNotSaved
		}
		if err != nil {
			return err
		}
		_, isSaved, err := s.matchesRunning(ctx, saved)
		if err == nil && !isSaved {
			return errNotSaved
		}
		return err
	})
	switch {
	case errors.Is(err, errConfirmPending):
		return conflict("A change with Safe apply waits for its confirmation. Confirm it, or wait until VyOS has undone it. Then install the image.")
	case errors.Is(err, errNotSaved):
		return conflict("The running configuration has changes that are not saved. They would be missing in the new version. Save or undo them, then install the image.")
	case err != nil:
		return failed(err)
	}
	return before, nil
}

// finishImageInstall is called when the installer has ended. Only after that,
// because both change the boot menu. An installer that fails at the very end can
// have changed the default too, so this applies to errors as well.
//
// others is whether another image could have been installed at the same time.
// Then it isn't certain which one is from the app, and the answer must not name
// the wrong one, because the router would be restarted with it.
func (s *Server) finishImageInstall(ctx context.Context, before imagesBefore, message string, installErr error, others bool) imageInstallOutcome {
	after, listErr := s.restoreDefaultImage(ctx, before, installErr == nil)
	warning := ""
	switch {
	case listErr != nil:
		s.Logger.Error("can't check which image is the default after an install", "error", listErr)
		warning = "It isn't known which version the next reboot starts, because VyOS doesn't answer: look at the images before you reboot."
	case after.isDefault:
		s.Logger.Error("can't make the old image the default again", "image", before.running, "default", after.defaultBoot)
		warning = fmt.Sprintf("%s could not be made the default again: the next reboot starts %s, even an unplanned one. Set %s as default boot.", before.running, after.defaultBoot, before.running)
	case before.defaultBoot != "" && before.defaultBoot != after.defaultBoot:
		warning = fmt.Sprintf("%s was the default boot image before. Now it is %s, the version that runs.", before.defaultBoot, after.defaultBoot)
	}

	// The image that the install has made the default. The only new one is as good
	// if VyOS says that it worked.
	name, isCut := after.madeDefault, errors.Is(installErr, errImageInstallCut)
	if installErr == nil && name == "" && len(after.added) == 1 {
		name = after.added[0]
	}
	isCertain := !others || installErr == nil && len(after.added) < 2
	if isCut && len(after.added) != 1 {
		isCertain = false
	}
	if name != "" && isCertain && (installErr == nil || isCut) {
		if isCut {
			message = imageInstallUnknownSignature
		}
		signed := signatureValidPattern.MatchString(message)
		s.Logger.Info("installed a VyOS image", "image", name, "signature_valid", signed, "default", after.isDefault)
		return imageInstallOutcome{result: &addSystemImageResponse{
			Message: message, Warning: warning, Name: name, SignatureValid: signed, IsDefaultBoot: after.isDefault,
		}}
	}

	candidates := after.added
	if name != "" && !slices.Contains(candidates, name) {
		candidates = append(candidates, name)
	}
	status, text := http.StatusBadGateway, imageInstallUnknownName
	switch {
	case isCut && name != "":
		text = imageInstallCutUnknownName + strings.Join(candidates, ", ") + "."
	case isCut && before.isLate && listErr == nil && after.defaultBoot != before.running:
		text = fmt.Sprintf(imageInstallDefaultUnclear, after.defaultBoot, before.running, after.defaultBoot, before.running)
	case isCut:
		text = imageInstallDied
	case installErr != nil && strings.Contains(installErr.Error(), "Signature is not valid"):
		// The question, after somebody has ended the installer.
		status, text = http.StatusUnprocessableEntity, imageInstallWrongSignature
	case installErr != nil:
		status, text = s.vyosError("installing system image", installErr)
	}
	if installErr != nil && (!isCut || name == "") && len(candidates) > 0 {
		text += "\n\nNew in the list of images: " + strings.Join(candidates, ", ") +
			". What nobody else has installed can be left over from this install: delete it before you try again."
	}
	if warning != "" {
		text += "\n\n" + warning
	}
	return imageInstallOutcome{status: status, err: text}
}

// The whole line, because the name of an image can be anything.
var signatureValidPattern = regexp.MustCompile(`(?m)^Signature is valid\s*$`)

// imagesAfter are the images of the router after an install.
type imagesAfter struct {
	// added are the names that weren't there before.
	added []string
	// madeDefault is the image that was the default before the app has changed
	// that back, or empty. Its name can be one from before, if somebody has deleted
	// that image during the download.
	madeDefault string
	defaultBoot string
	// isDefault is true if the running image couldn't be made the default again.
	isDefault bool
}

// restoreDefaultImage makes the running image the default again if the install has
// changed that. The error is that of the list of images, if the last attempt
// couldn't read it.
func (s *Server) restoreDefaultImage(ctx context.Context, before imagesBefore, installed bool) (after imagesAfter, err error) {
	for deadline := time.Now().Add(maxImageRestore.Get()); ; time.Sleep(imageInstallPoll.Get()) {
		for range 2 { // The second time checks what the first has changed.
			var images []vyos.SystemImage
			if images, err = s.VyOS.ShowSystemImages(ctx); err == nil && len(images) == 0 {
				err = errors.New("no images")
			}
			if err != nil {
				break
			}
			after.added, after.defaultBoot = nil, ""
			for _, image := range images {
				if image.IsDefaultBoot {
					after.defaultBoot = image.Name
				}
				if !slices.Contains(before.names, image.Name) {
					after.added = append(after.added, image.Name)
				}
			}
			// A failed install leaves alone what the user has chosen before.
			after.isDefault = after.defaultBoot != before.running && (installed || after.defaultBoot != before.defaultBoot)
			if !after.isDefault {
				return after, nil
			}
			after.madeDefault = cmp.Or(after.madeDefault, after.defaultBoot)
			if _, setErr := s.VyOS.SetDefaultSystemImage(ctx, before.running); setErr != nil {
				s.Logger.Warn("setting the default system image", "image", before.running, "error", setErr)
				break
			}
		}
		if time.Now().After(deadline) {
			return after, err
		}
	}
}

var urlQueryPattern = regexp.MustCompile(`\?[^\s'"<>()]+`)

// redactImageAddress masks the login and the query of the address in what the
// installer says, and the query of any other one, since a server can forward to
// an address with a key in it.
func redactImageAddress(text, address string) string {
	if len(text) > maxInstallerText {
		// Without the last line, which can end in the middle of a secret.
		text = text[:maxInstallerText]
		text = text[:strings.LastIndex(text, "\n")+1]
	}
	// VyOS escapes the output of its scripts.
	text = html.UnescapeString(text)
	_, rest, _ := strings.Cut(address, "://")
	authority, _, _ := strings.Cut(rest, "/")
	if at := strings.LastIndex(authority, "@"); at >= 0 {
		user, password, _ := strings.Cut(authority[:at], ":")
		// A user name without a password can be a token.
		secret := cmp.Or(password, user)
		decoded, _ := url.PathUnescape(secret)
		for _, s := range []string{secret, decoded} {
			if s != "" {
				text = strings.ReplaceAll(text, s, mask.MaskPlaceholder)
			}
		}
	}
	return mask.RedactLog(urlQueryPattern.ReplaceAllString(text, "?"+mask.MaskPlaceholder))
}
