package api

import "time"

// SetInterfaceLinkTimeout shortens handleInterfaceLinks' overall budget
// for a test and returns a func restoring the previous value.
func SetInterfaceLinkTimeout(d time.Duration) (restore func()) {
	prev := interfaceLinkTimeout
	interfaceLinkTimeout = d
	return func() { interfaceLinkTimeout = prev }
}
