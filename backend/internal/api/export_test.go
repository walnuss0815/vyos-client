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

func (s *Server) HandleDiagnosticsError(w http.ResponseWriter, action string, err error) {
	s.handleDiagnosticsError(w, action, err)
}
