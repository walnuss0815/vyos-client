package api_test

import (
	"bytes"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const exportPath = "/api/pki/export"

func exportBody(name, password string) map[string]string {
	return map[string]string{"name": name, "password": password}
}

// exportEnv has a certificate "web" below the CA "sub", which is below "root".
func exportEnv(t *testing.T) (e *testEnv, logs *bytes.Buffer, root, sub, web pkiPair) {
	t.Helper()
	below := func(ca pkiPair, kind pkigen.Kind, name string) pkiPair {
		issuer, err := pkigen.ParseIssuer(ca.Certificate, ca.PrivateKey, time.Now())
		if err != nil {
			t.Fatal(err)
		}
		request := pkigen.Request{Kind: kind, CommonName: name, Days: 10, KeyType: pkigen.ECP256}
		certificate, key, err := pkigen.Generate(request, issuer, time.Now())
		if err != nil {
			t.Fatal(err)
		}
		return pkiPair{certificate, key}
	}
	root = newCA(t, "Root", 30)
	sub = below(root, pkigen.CA, "Sub")
	web = below(sub, pkigen.Server, "web.example.com")
	e, logs = pkiEnv(t, map[string]any{"root": root.entry(nil), "sub": sub.entry(nil)}, map[string]any{
		"web":   web.entry(nil),
		"nokey": map[string]any{"certificate": web.Certificate},
		"acme":  map[string]any{"acme": map[string]any{"email": "a@example.com"}},
		"empty": map[string]any{},
	})
	return e, logs, root, sub, web
}

func TestExportPKI(t *testing.T) {
	e, logs, root, sub, web := exportEnv(t)
	resp, answer := e.post(t, exportPath, exportBody("web", backupPassword))
	if resp.StatusCode != http.StatusOK || resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("status = %d, Cache-Control = %q", resp.StatusCode, resp.Header.Get("Cache-Control"))
	}
	var file struct{ FileName, Content string }
	if err := json.Unmarshal([]byte(answer), &file); err != nil {
		t.Fatal(err)
	}
	if file.FileName != "web.pem" {
		t.Errorf("file name = %q", file.FileName)
	}
	pair, err := tls.X509KeyPair([]byte(file.Content), []byte(file.Content))
	if err != nil {
		t.Fatal(err)
	}
	if want := []pkiPair{web, sub, root}; len(pair.Certificate) != len(want) {
		t.Errorf("%d certificates, want %d", len(pair.Certificate), len(want))
	}
	// A PEM line has 64 characters, and the log escapes the line breaks.
	withoutLines := strings.ReplaceAll(file.Content, "\n", "")
	if !strings.Contains(withoutLines, web.PrivateKey) {
		t.Error("the key is missing")
	}
	for _, text := range []string{withoutLines, logs.String()} {
		if strings.Contains(text, root.PrivateKey[:60]) || strings.Contains(text, sub.PrivateKey[:60]) {
			t.Error("the key of a CA is in the file or the log")
		}
	}
	if !strings.Contains(logs.String(), `level=WARN msg="certificate and key downloaded" user=admin certificate=web`) {
		t.Errorf("the download is not in the log: %s", logs)
	}
	if strings.Contains(logs.String(), web.PrivateKey[:60]) || strings.Contains(logs.String(), backupPassword) {
		t.Error("a secret is in the log")
	}
}

func TestExportPKI_SaysWhyThereIsNoFile(t *testing.T) {
	e, logs, _, _, _ := exportEnv(t)
	for name, want := range map[string]string{
		"nokey": "no private key", "empty": "no certificate", "acme": "ACME", "missing": "no certificate with this name", "": "no certificate with this name",
		// A CA isn't a certificate here, so that its key stays on the router.
		"root": "no certificate with this name",
	} {
		resp, answer := e.post(t, exportPath, exportBody(name, backupPassword))
		if resp.StatusCode != http.StatusConflict || !strings.Contains(answer, want) || resp.Header.Get("Cache-Control") != "no-store" {
			t.Errorf("%q = %d %s, want %q", name, resp.StatusCode, answer, want)
		}
	}
	if strings.Contains(logs.String(), "downloaded") {
		t.Errorf("a download without a file is in the log: %s", logs)
	}
}

func TestExportPKI_NeedsPassword(t *testing.T) {
	e, logs, _, _, web := exportEnv(t)
	for password, want := range map[string]int{"": http.StatusBadRequest, "wr0ng": http.StatusForbidden} {
		// The answer must not tell which certificates exist or have a key.
		var first string
		for _, name := range []string{"web", "nokey", "acme", "missing", ""} {
			resp, answer := e.post(t, exportPath, exportBody(name, password))
			// This part isn't about the limit.
			e.apiServer.Limiter.RecordSuccess("127.0.0.1")
			if first == "" {
				first = answer
			}
			if resp.StatusCode != want || answer != first || resp.Header.Get("Cache-Control") != "no-store" {
				t.Errorf("%q with %q = %d %s, want %d %s", name, password, resp.StatusCode, answer, want, first)
			}
		}
	}
	if resp := e.doJSON(t, http.MethodGet, "/api/auth/session", nil); resp.StatusCode != http.StatusOK {
		t.Errorf("session after a wrong password = %d", resp.StatusCode)
	}

	// Wrong ones count together with those at the login.
	e.apiServer.Limiter.BaseDelay = time.Hour
	for range 3 {
		_, _ = e.post(t, exportPath, exportBody("web", "wr0ng"))
	}
	for range 2 {
		_ = e.doJSON(t, http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": "wr0ng"})
	}
	resp, answer := e.post(t, exportPath, exportBody("web", backupPassword))
	if resp.StatusCode != http.StatusTooManyRequests || resp.Header.Get("Retry-After") == "" {
		t.Errorf("after 5 wrong passwords = %d %s, want 429", resp.StatusCode, answer)
	}
	if text := logs.String(); strings.Contains(text, "downloaded") || strings.Contains(text, "wr0ng") || strings.Contains(text, web.PrivateKey[:60]) {
		t.Errorf("log: %s", text)
	}

	e.client.Jar = nil
	if resp, _ := e.post(t, exportPath, exportBody("web", backupPassword)); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("without a session = %d, want 401", resp.StatusCode)
	}
}

// VyOS can quote its configuration in an error, and a broken answer is quoted.
func TestExportPKI_ErrorsHaveNoKeys(t *testing.T) {
	e, logs, _, _, web := exportEnv(t)
	e.fakeVyOS.Config["pki"].(map[string]any)["certificate"].(map[string]any)["web"] = map[string]any{
		"certificate": web.Certificate, "private": map[string]any{"key": "SECRETKEY"},
	}
	resp, answer := e.post(t, exportPath, exportBody("web", backupPassword))
	if resp.StatusCode != http.StatusConflict || !strings.Contains(answer, "can't be read") || strings.Contains(answer, "SECRETKEY") {
		t.Errorf("unreadable key = %d %s", resp.StatusCode, answer)
	}
	for _, body := range []string{`{"success": false, "data": null, "error": "x SECRETKEY"}`, `{"pki": SECRETKEY`} {
		for _, status := range []int{http.StatusOK, http.StatusBadRequest, http.StatusInternalServerError} {
			router := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(status)
				_, _ = fmt.Fprint(w, body)
			}))
			client, err := vyos.New(vyos.Config{BaseURL: router.URL, APIKey: "x"})
			if err != nil {
				t.Fatal(err)
			}
			e.apiServer.VyOS = client
			resp, answer := e.post(t, exportPath, exportBody("web", backupPassword))
			router.Close()
			if resp.StatusCode < 400 || strings.Contains(answer, "SECRETKEY") {
				t.Errorf("status = %d %s", resp.StatusCode, answer)
			}
		}
	}
	if strings.Contains(logs.String(), "SECRETKEY") || strings.Contains(logs.String(), "downloaded") {
		t.Errorf("log: %s", logs)
	}
}
