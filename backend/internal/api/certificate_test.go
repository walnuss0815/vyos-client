package api_test

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/selfupgrade"
	"github.com/walnuss0815/vyos-client/backend/internal/servercert"
)

func certificateEnv(t *testing.T) *testEnv {
	t.Helper()
	e := newTestEnv(t)
	e.fakeVyOS.Config["service"] = map[string]any{"https": map[string]any{}}
	source, err := servercert.New(t.Context(), e.apiServer.VyOS, "vyos-client", nil, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatalf("servercert.New: %v", err)
	}
	e.apiServer.Certificate = source
	e.login(t)
	return e
}

func (e *testEnv) commitOps(t *testing.T, ops ...map[string]any) string {
	t.Helper()
	resp := e.doJSON(t, http.MethodPost, "/api/config/commit", map[string]any{"ops": ops})
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(resp.Body)
	if err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, body = %s, error = %v", resp.StatusCode, body, err)
	}
	return string(body)
}

func (e *testEnv) pkiEntry() map[string]any {
	pki, _ := e.fakeVyOS.Config["pki"].(map[string]any)
	certificates, _ := pki["certificate"].(map[string]any)
	entry, _ := certificates["vyos-client"].(map[string]any)
	return entry
}

func setOp(value string, path ...string) map[string]any {
	op := map[string]any{"op": "set", "path": path}
	if value != "" {
		op["value"] = value
	}
	return op
}

func TestCommit_KeepsTheCertificateInThePKI(t *testing.T) {
	e := certificateEnv(t)
	body := e.commitOps(t,
		setOp("", "pki", "certificate", "vyos-client"),
		setOp("", "pki", "certificate", "vyos-client"),
		setOp("example:2", "container", "name", "vyos-client", "image"))

	served, err := e.apiServer.Certificate.GetCertificate(nil)
	if err != nil {
		t.Fatal(err)
	}
	entry := e.pkiEntry()
	if entry["certificate"] != base64.StdEncoding.EncodeToString(served.Certificate[0]) {
		t.Errorf("another certificate is in the PKI: %v", entry["certificate"])
	}
	private, _ := entry["private"].(map[string]any)
	key, _ := private["key"].(string)
	if key == "" || strings.Contains(body, key) {
		t.Errorf("key missing (%v) or sent to the browser", key == "")
	}
}

func TestCommit_LeavesOtherPKIChangesAlone(t *testing.T) {
	t.Run("own certificate in the same commit", func(t *testing.T) {
		e := certificateEnv(t)
		e.commitOps(t, setOp("", "pki", "certificate", "vyos-client"), setOp("MINE", "pki", "certificate", "vyos-client", "certificate"))
		if entry := e.pkiEntry(); entry["certificate"] != "MINE" || entry["private"] != nil {
			t.Error("the user's certificate was changed")
		}
	})
	t.Run("entry exists by now", func(t *testing.T) {
		e := certificateEnv(t)
		e.fakeVyOS.Config["pki"] = map[string]any{"certificate": map[string]any{"vyos-client": map[string]any{"certificate": "MINE"}}}
		e.commitOps(t, setOp("", "pki", "certificate", "vyos-client"))
		if entry := e.pkiEntry(); entry["certificate"] != "MINE" || entry["private"] != nil {
			t.Error("the existing certificate was changed")
		}
	})
	t.Run("another entry", func(t *testing.T) {
		e := certificateEnv(t)
		e.commitOps(t, setOp("MINE", "pki", "certificate", "other", "certificate"))
		if e.pkiEntry() != nil {
			t.Error("an entry was added without asking")
		}
	})
}

func TestCommit_DoesNotCreateAnEmptyPKIEntry(t *testing.T) {
	e := certificateEnv(t)
	source, err := servercert.New(t.Context(), e.apiServer.VyOS, "vyos-client", []byte(strings.Repeat("0123456789abcdef", 4)), slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	e.apiServer.Certificate = source

	resp := e.doJSON(t, http.MethodPost, "/api/config/commit", map[string]any{"ops": []any{setOp("", "pki", "certificate", "vyos-client")}})
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusConflict || e.pkiEntry() != nil {
		t.Errorf("status = %d, entry = %v", resp.StatusCode, e.pkiEntry())
	}
}

func TestSelfUpgradeStatus_NamesTheCertificateToKeep(t *testing.T) {
	e := certificateEnv(t)
	e.apiServer.SelfUpgradeEnabled = true
	github := newTestGitHubReleasesServer(t, `[]`)
	ghClient, err := selfupgrade.New(selfupgrade.Config{Repo: "example/repo", BaseURL: github.URL, HTTPClient: github.Client()})
	if err != nil {
		t.Fatal(err)
	}
	e.apiServer.SelfUpgradeGitHub = ghClient

	resp := e.doJSON(t, http.MethodGet, "/api/system/self-upgrade", nil)
	defer func() { _ = resp.Body.Close() }()
	var out struct {
		CertificateToKeep string `json:"certificateToKeep"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		t.Fatal(err)
	}
	if out.CertificateToKeep != "vyos-client" {
		t.Errorf("certificateToKeep = %q", out.CertificateToKeep)
	}
}
