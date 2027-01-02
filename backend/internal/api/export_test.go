package api

import (
	"net/http"
	"time"
)

// SetInterfaceLinkTimeout shortens handleInterfaceLinks' overall budget
// for a test and returns a func restoring the previous value.
func SetInterfaceLinkTimeout(d time.Duration) (restore func()) {
	prev := interfaceLinkTimeout
	interfaceLinkTimeout = d
	return func() { interfaceLinkTimeout = prev }
}

// SetChangeTimeout does the same for withChangeTimeout.
func SetChangeTimeout(d time.Duration) (restore func()) {
	prev := changeTimeout
	changeTimeout = d
	return func() { changeTimeout = prev }
}

func (s *Server) HandleDiagnosticsError(w http.ResponseWriter, action string, err error) {
	s.handleDiagnosticsError(w, action, err)
}

// SetImageInstallSilence shortens the time that an answer of VyOS may take.
func SetImageInstallSilence(d time.Duration) (reset func()) {
	prev := maxImageInstallSilence
	maxImageInstallSilence = d
	return func() { maxImageInstallSilence = prev }
}

// SetImageInstallTimes shortens the times of an install of VyOS.
func SetImageInstallTimes(poll, answer, restore time.Duration) (reset func()) {
	a, b, c := imageInstallPoll, maxImageInstallAnswer, maxImageRestore
	imageInstallPoll, maxImageInstallAnswer, maxImageRestore = poll, answer, restore
	return func() { imageInstallPoll, maxImageInstallAnswer, maxImageRestore = a, b, c }
}

// SetSystemInfoAge shortens how old the answer of handleSystemInfo may be.
func SetSystemInfoAge(d time.Duration) (reset func()) {
	prev := systemInfoAge
	systemInfoAge = d
	return func() { systemInfoAge = prev }
}
