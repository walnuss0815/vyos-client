package testutil

import (
	"encoding/json"
	"net/http"
)

type diagnosticsPayload struct {
	Host  string `json:"host"`
	Count int    `json:"count"`
}

func (f *FakeVyOS) handlePing(w http.ResponseWriter, r *http.Request) {
	if f.Ping == nil {
		// nginx answers, because it doesn't pass the path on to VyOS's API.
		w.Header().Set("Content-Type", "text/html")
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte("<html>\n<head><title>404 Not Found</title></head>\n<body>\n<center><h1>404 Not Found</h1></center>\n</body>\n</html>\n"))
		return
	}
	f.answerDiagnostics(w, r, func(p diagnosticsPayload) (string, string) { return f.Ping(p.Host, p.Count) })
}

func (f *FakeVyOS) handleTraceroute(w http.ResponseWriter, r *http.Request) {
	f.answerDiagnostics(w, r, func(p diagnosticsPayload) (string, string) {
		if f.Traceroute == nil {
			return "", ""
		}
		return f.Traceroute(p.Host)
	})
}

func (f *FakeVyOS) answerDiagnostics(w http.ResponseWriter, r *http.Request, answer func(diagnosticsPayload) (string, string)) {
	raw, ok := f.parseForm(w, r)
	if !ok {
		return
	}
	var p diagnosticsPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	output, errMsg := answer(p)
	if errMsg != "" {
		writeError(w, http.StatusBadRequest, errMsg)
		return
	}
	writeSuccess(w, output)
}
