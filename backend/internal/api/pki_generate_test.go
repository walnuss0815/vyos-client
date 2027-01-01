package api_test

import (
	"bytes"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type pkiPair struct {
	Certificate string `json:"certificate"`
	PrivateKey  string `json:"privateKey"`
}

// entry is the pair as VyOS stores it.
func (p pkiPair) entry(more map[string]any) map[string]any {
	entry := map[string]any{"certificate": p.Certificate, "private": map[string]any{"key": p.PrivateKey}}
	for key, value := range more {
		entry[key] = value
	}
	return entry
}

func newCA(t *testing.T, name string, days int) pkiPair {
	t.Helper()
	request := pkigen.Request{Kind: pkigen.CA, CommonName: name, Days: days, KeyType: pkigen.ECP256}
	certificate, key, err := pkigen.Generate(request, nil, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	return pkiPair{certificate, key}
}

func pkiEnv(t *testing.T, cas, certificates map[string]any) (*testEnv, *bytes.Buffer) {
	t.Helper()
	e := newTestEnv(t)
	var logs bytes.Buffer
	e.apiServer.Logger = slog.New(slog.NewTextHandler(&logs, nil))
	e.fakeVyOS.Config["pki"] = map[string]any{"ca": cas, "certificate": certificates}
	e.login(t)
	return e, &logs
}

func (e *testEnv) post(t *testing.T, path string, body any) (*http.Response, string) {
	t.Helper()
	resp := e.doJSON(t, http.MethodPost, path, body)
	defer func() { _ = resp.Body.Close() }()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	return resp, string(b)
}

func generateBody(kind, name, signWith string) map[string]any {
	body := map[string]any{"kind": kind, "commonName": name, "altNames": []string{}, "days": 30, "keyType": "ec-p256"}
	if signWith != "" {
		body["signWith"] = signWith
	}
	return body
}

func parseStored(t *testing.T, text string) *x509.Certificate {
	t.Helper()
	der, err := base64.StdEncoding.DecodeString(text)
	if err != nil {
		t.Fatal(err)
	}
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	return cert
}

func TestGeneratePKI(t *testing.T) {
	root := newCA(t, "Root", 20)
	e, logs := pkiEnv(t, map[string]any{"root": root.entry(nil)}, nil)
	for _, signWith := range []string{"", "root"} {
		body := generateBody("server", "vpn.example.com", signWith)
		body["altNames"] = []string{"vpn.example.com", "192.0.2.1"}
		resp, answer := e.post(t, "/api/pki/generate", body)
		if resp.StatusCode != http.StatusOK || resp.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("status = %d, Cache-Control = %q: %s", resp.StatusCode, resp.Header.Get("Cache-Control"), answer)
		}
		var pair pkiPair
		if err := json.Unmarshal([]byte(answer), &pair); err != nil {
			t.Fatal(err)
		}
		cert := parseStored(t, pair.Certificate)
		if cert.VerifyHostname("vpn.example.com") != nil || cert.VerifyHostname("192.0.2.1") != nil || pair.PrivateKey == "" {
			t.Errorf("names = %v %v, key = %v", cert.DNSNames, cert.IPAddresses, pair.PrivateKey != "")
		}
		ca := cert
		if signWith != "" {
			ca = parseStored(t, root.Certificate)
			if !cert.NotAfter.Equal(ca.NotAfter) {
				t.Errorf("expires %v, the CA %v", cert.NotAfter, ca.NotAfter)
			}
		}
		if err := ca.CheckSignature(cert.SignatureAlgorithm, cert.RawTBSCertificate, cert.Signature); err != nil {
			t.Errorf("signed with %q: %v", signWith, err)
		}
		if strings.Contains(answer, root.PrivateKey) || strings.Contains(logs.String(), pair.PrivateKey) {
			t.Error("the key of the CA is in the answer, or the new one in the log")
		}
	}
	if strings.Contains(logs.String(), root.PrivateKey) {
		t.Error("the key of the CA is in the log")
	}
	if !strings.Contains(logs.String(), `msg="certificate generated" user=admin kind=server signed_with=root`) {
		t.Errorf("not in the log: %s", logs)
	}
}

func TestGeneratePKI_ChecksInput(t *testing.T) {
	e, _ := pkiEnv(t, nil, nil)
	for name, change := range map[string]func(map[string]any){
		"kind": func(b map[string]any) { b["kind"] = "x" }, "name": func(b map[string]any) { b["commonName"] = "" },
		"days": func(b map[string]any) { b["days"] = 0 }, "key": func(b map[string]any) { b["keyType"] = "" },
		"alternative name": func(b map[string]any) { b["altNames"] = []string{"a b"} }, "unknown field": func(b map[string]any) { b["x"] = 1 },
	} {
		body := generateBody("server", "a", "")
		change(body)
		if resp, answer := e.post(t, "/api/pki/generate", body); resp.StatusCode != http.StatusBadRequest {
			t.Errorf("%s: %d %s", name, resp.StatusCode, answer)
		}
	}
}

func TestPKI_WhichCAsCanSign(t *testing.T) {
	ok, expired := newCA(t, "ok", 30), newCA(t, "expired", 1)
	old, _, err := pkigen.Generate(pkigen.Request{Kind: pkigen.CA, CommonName: "old", Days: 1, KeyType: pkigen.ECP256}, nil, time.Now().AddDate(0, 0, -3))
	if err != nil {
		t.Fatal(err)
	}
	locked := ok.entry(nil)
	locked["private"] = map[string]any{"key": "SECRETKEY", "password-protected": map[string]any{}}
	e, logs := pkiEnv(t, map[string]any{
		"ok":       ok.entry(nil),
		"locked":   locked,
		"nokey":    map[string]any{"certificate": ok.Certificate},
		"broken":   map[string]any{"certificate": ok.Certificate, "private": map[string]any{"key": "SECRETKEY"}},
		"mismatch": map[string]any{"certificate": ok.Certificate, "private": map[string]any{"key": expired.PrivateKey}},
		"old":      map[string]any{"certificate": old, "private": map[string]any{"key": expired.PrivateKey}},
		"revoked":  ok.entry(map[string]any{"revoke": map[string]any{}}),
	}, nil)
	want := map[string]string{
		"ok": "", "locked": "password", "nokey": "no private key", "broken": "can't be read",
		"mismatch": "doesn't belong", "old": "expired", "revoked": "revoked",
	}

	resp := e.doJSON(t, http.MethodGet, "/api/pki/expiry", nil)
	defer func() { _ = resp.Body.Close() }()
	list, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	var out struct {
		CAs []struct {
			Name, CantSign string
			SignsCAs       bool
		}
	}
	if err := json.Unmarshal(list, &out); err != nil || len(out.CAs) != len(want) {
		t.Fatalf("%d CAs, %v", len(out.CAs), err)
	}
	all := string(list)
	for _, ca := range out.CAs {
		if (ca.CantSign == "") != (want[ca.Name] == "") || !strings.Contains(ca.CantSign, want[ca.Name]) || ca.SignsCAs != (ca.Name == "ok") {
			t.Errorf("%s: %q, signs CAs = %v", ca.Name, ca.CantSign, ca.SignsCAs)
		}
	}
	want["missing"] = "no CA with this name"
	delete(want, "ok")
	for name, reason := range want {
		for path, body := range map[string]any{"/api/pki/generate": generateBody("client", "a", name), "/api/pki/crl": map[string]any{"ca": name}} {
			resp, answer := e.post(t, path, body)
			if resp.StatusCode != http.StatusConflict || !strings.Contains(answer, reason) {
				t.Errorf("%s with %s = %d %s", path, name, resp.StatusCode, answer)
			}
			all += answer
		}
	}
	for _, key := range []string{"SECRETKEY", ok.PrivateKey, expired.PrivateKey} {
		if strings.Contains(all+logs.String(), key) {
			t.Error("a key is in an answer or the log")
		}
	}
}

func TestPKIExpiry_SaysWhichCAsSignedACA(t *testing.T) {
	root := newCA(t, "Root", 30)
	e, _ := pkiEnv(t, map[string]any{"root": root.entry(nil), "other": newCA(t, "Other", 30).entry(nil)}, nil)
	var sub pkiPair
	if _, answer := e.post(t, "/api/pki/generate", generateBody("ca", "Sub", "root")); json.Unmarshal([]byte(answer), &sub) != nil {
		t.Fatal(answer)
	}
	e.fakeVyOS.Config["pki"].(map[string]any)["ca"].(map[string]any)["sub"] = map[string]any{"certificate": sub.Certificate}

	resp := e.doJSON(t, http.MethodGet, "/api/pki/expiry", nil)
	defer func() { _ = resp.Body.Close() }()
	var out struct {
		CAs []struct {
			Name     string
			IssuedBy []string
		}
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		t.Fatal(err)
	}
	for _, ca := range out.CAs {
		if want := map[string][]string{"sub": {"root"}}[ca.Name]; !slices.Equal(ca.IssuedBy, want) {
			t.Errorf("%s: issued by %v, want %v", ca.Name, ca.IssuedBy, want)
		}
	}
}

func TestPKICRL(t *testing.T) {
	root := newCA(t, "Root", 30)
	e, logs := pkiEnv(t, map[string]any{"root": root.entry(nil)}, nil)
	resp, answer := e.post(t, "/api/pki/crl", map[string]any{"ca": "root"})
	if resp.StatusCode != http.StatusConflict || !strings.Contains(answer, "marked as revoked") {
		t.Errorf("without a revoked certificate: %d %s", resp.StatusCode, answer)
	}

	var client pkiPair
	if _, answer = e.post(t, "/api/pki/generate", generateBody("client", "phone", "root")); json.Unmarshal([]byte(answer), &client) != nil {
		t.Fatal(answer)
	}
	pki := e.fakeVyOS.Config["pki"].(map[string]any)
	pki["certificate"] = map[string]any{"phone": client.entry(map[string]any{"revoke": map[string]any{}})}
	type crlAnswer struct {
		CRL      string   `json:"crl"`
		Replaces []string `json:"replaces"`
	}
	create := func() (out crlAnswer) {
		t.Helper()
		resp, answer := e.post(t, "/api/pki/crl", map[string]any{"ca": "root"})
		if resp.StatusCode != http.StatusOK || resp.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("status = %d: %s", resp.StatusCode, answer)
		}
		if strings.Contains(answer, root.PrivateKey) {
			t.Error("the key of the CA is in the answer")
		}
		if err := json.Unmarshal([]byte(answer), &out); err != nil || out.Replaces == nil {
			t.Fatalf("%v: %s", err, answer)
		}
		return out
	}
	first := create()
	der, err := base64.StdEncoding.DecodeString(first.CRL)
	if err != nil {
		t.Fatal(err)
	}
	list, err := x509.ParseRevocationList(der)
	if err != nil {
		t.Fatal(err)
	}
	if len(list.RevokedCertificateEntries) != 1 || list.RevokedCertificateEntries[0].SerialNumber.Cmp(parseStored(t, client.Certificate).SerialNumber) != 0 {
		t.Errorf("%d revoked", len(list.RevokedCertificateEntries))
	}
	// VyOS returns a list with one value like a single value.
	for _, stored := range []any{first.CRL, []any{"other", first.CRL}} {
		pki["ca"].(map[string]any)["root"].(map[string]any)["crl"] = stored
		if again := create(); len(again.Replaces) != 1 || again.Replaces[0] != first.CRL {
			t.Errorf("replaces %d lists", len(again.Replaces))
		}
	}
	// The mark is removed again, but the old list still has the certificate.
	pki["certificate"] = map[string]any{"phone": client.entry(nil)}
	resp, answer = e.post(t, "/api/pki/crl", map[string]any{"ca": "root"})
	if resp.StatusCode != http.StatusConflict || !strings.Contains(answer, "Remove that list") {
		t.Errorf("with an older list: %d %s", resp.StatusCode, answer)
	}
	if strings.Contains(logs.String(), root.PrivateKey) || !strings.Contains(logs.String(), `msg="revocation list generated" user=admin ca=root`) {
		t.Errorf("log: %s", logs)
	}
}

// VyOS can quote its configuration in an error, and a broken answer is quoted.
func TestPKI_ErrorsOfVyOSHaveNoKeys(t *testing.T) {
	e, logs := pkiEnv(t, nil, nil)
	for _, answer := range []string{`{"success": false, "data": null, "error": "x SECRETKEY"}`, `{"pki": SECRETKEY`} {
		for _, status := range []int{http.StatusOK, http.StatusBadRequest, http.StatusInternalServerError} {
			router := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(status)
				_, _ = fmt.Fprint(w, answer)
			}))
			client, err := vyos.New(vyos.Config{BaseURL: router.URL, APIKey: "x"})
			if err != nil {
				t.Fatal(err)
			}
			e.apiServer.VyOS = client
			resp, a := e.post(t, "/api/pki/generate", generateBody("client", "a", "root"))
			_, b := e.post(t, "/api/pki/crl", map[string]any{"ca": "root"})
			expiry := e.doJSON(t, http.MethodGet, "/api/pki/expiry", nil)
			c, err := io.ReadAll(expiry.Body)
			_ = expiry.Body.Close()
			router.Close()
			if err != nil || resp.StatusCode < 400 || expiry.StatusCode < 400 {
				t.Errorf("status = %d, %d, %v", resp.StatusCode, expiry.StatusCode, err)
			}
			if strings.Contains(a+b+string(c)+logs.String(), "SECRETKEY") {
				t.Errorf("a key is in an answer or the log: %s %s %s", a, b, c)
			}
		}
	}
}

func TestPKI_NeedsASession(t *testing.T) {
	e := newTestEnv(t)
	for _, path := range []string{"/api/pki/generate", "/api/pki/crl"} {
		if resp, _ := e.post(t, path, map[string]any{}); resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s = %d", path, resp.StatusCode)
		}
	}
}
