package servercert

import (
	"bytes"
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/hex"
	"encoding/pem"
	"errors"
	"log/slog"
	"math/big"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const testSecret = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"

// A change here means that every browser warns again after an update.
func TestDerive_NeverChanges(t *testing.T) {
	cert, err := derive([]byte(testSecret))
	if err != nil {
		t.Fatal(err)
	}
	const want = "3a983999aa9ff896024b5ad7e27ab208959cdefaf7fc0cc5079b77585a254058"
	sum := sha256.Sum256(cert.Certificate[0])
	if got := hex.EncodeToString(sum[:]); got != want {
		t.Errorf("SHA-256 = %s, want %s", got, want)
	}
}

func TestSelfSigned_IsNotACertificateAuthority(t *testing.T) {
	for name, generate := range map[string]func() (*tls.Certificate, error){
		"derived": func() (*tls.Certificate, error) { return derive([]byte(testSecret)) },
		"random":  random,
	} {
		cert, err := generate()
		if err != nil {
			t.Fatal(err)
		}
		if cert.Leaf.IsCA || cert.Leaf.KeyUsage != x509.KeyUsageDigitalSignature {
			t.Errorf("%s: IsCA = %v, KeyUsage = %v", name, cert.Leaf.IsCA, cert.Leaf.KeyUsage)
		}
	}
}

func TestCanDerive(t *testing.T) {
	for secret, want := range map[string]bool{
		testSecret:                                  true,
		strings.ToUpper(testSecret):                 true,
		testSecret[:63]:                             false,
		strings.Repeat("a", 64):                     false,
		strings.Repeat("abc123", 11):                false,
		"local-dev-session-secret-change-me":        false,
		strings.Repeat("correct horse battery ", 4): false,
	} {
		if got := canDerive([]byte(secret)); got != want {
			t.Errorf("canDerive(%q) = %v, want %v", secret, got, want)
		}
	}
}

// fakeVyOS answers like VyOS does. Without showsKeys, it is a release that
// can't show private keys.
type fakeVyOS struct {
	mu        sync.Mutex
	loaded    bool
	err       error
	entry     map[string]any
	shown     string
	showsKeys bool
	keyReads  int
}

func (f *fakeVyOS) set(change func(*fakeVyOS)) {
	f.mu.Lock()
	defer f.mu.Unlock()
	change(f)
}

func (f *fakeVyOS) Exists(context.Context, []string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.loaded, f.err
}

func (f *fakeVyOS) ShowConfig(context.Context, []string) (any, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.err != nil {
		return nil, f.err
	}
	if f.entry == nil {
		return nil, &vyos.APIError{StatusCode: 400, Message: "Configuration under specified path is empty\n"}
	}
	f.keyReads++
	return f.entry, nil
}

func (f *fakeVyOS) Show(_ context.Context, path []string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.err != nil {
		return "", f.err
	}
	if path[3] == "private" {
		if !f.showsKeys {
			return "", &vyos.APIError{StatusCode: 400, Message: "Invalid command"}
		}
		return f.shown, nil
	}
	return strings.Split(f.shown, "-----BEGIN PRIVATE KEY")[0], nil
}

type issued struct {
	entry map[string]any
	pem   string
	der   []byte
}

// issue creates a certificate signed by a CA, as VyOS stores and shows it.
func issue(t *testing.T, key crypto.Signer) issued {
	t.Helper()
	caKey, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	ca := &x509.Certificate{SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "CA"}, IsCA: true, BasicConstraintsValid: true}
	serial, err := rand.Int(rand.Reader, big.NewInt(1<<62))
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{SerialNumber: serial, Subject: pkix.Name{CommonName: "router"}, NotAfter: time.Now().Add(time.Hour)}
	der, err := x509.CreateCertificate(rand.Reader, template, ca, key.Public(), caKey)
	if err != nil {
		t.Fatal(err)
	}
	pkcs8, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	encode := base64.StdEncoding.EncodeToString
	return issued{
		entry: map[string]any{"certificate": encode(der), "private": map[string]any{"key": encode(pkcs8)}},
		pem: string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})) +
			string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: pkcs8})),
		der: der,
	}
}

func ecKey(t *testing.T, curve elliptic.Curve) crypto.Signer {
	t.Helper()
	key, err := ecdsa.GenerateKey(curve, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return key
}

type logBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (l *logBuffer) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.Write(p)
}

func (l *logBuffer) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.String()
}

// start uses short times: it waits up to 100 ms and checks every 10 ms.
func start(t *testing.T, api *fakeVyOS, secret string) (*Source, *logBuffer) {
	t.Helper()
	log := &logBuffer{}
	s, err := newSource(t.Context(), api, "vyos-client", []byte(secret), slog.New(slog.NewTextHandler(log, nil)),
		100*time.Millisecond, 5*time.Millisecond, 10*time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	return s, log
}

func served(t *testing.T, s *Source) []byte {
	t.Helper()
	cert, err := s.GetCertificate(nil)
	if err != nil {
		t.Fatal(err)
	}
	return cert.Certificate[0]
}

func eventually(t *testing.T, what string, condition func() bool) {
	t.Helper()
	for range 400 {
		if condition() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("timed out waiting until %s", what)
}

func TestNew_UsesThePKI(t *testing.T) {
	cert := issue(t, ecKey(t, elliptic.P256()))
	for name, api := range map[string]*fakeVyOS{
		"shown with its key": {loaded: true, entry: cert.entry, shown: cert.pem, showsKeys: true},
		"older VyOS":         {loaded: true, entry: cert.entry, shown: cert.pem},
		"ACME":               {loaded: true, entry: map[string]any{"acme": map[string]any{}}, shown: cert.pem, showsKeys: true},
	} {
		t.Run(name, func(t *testing.T) {
			s, _ := start(t, api, testSecret)
			if !bytes.Equal(served(t, s), cert.der) {
				t.Error("another certificate is served")
			}
			if s.SelfSigned() || s.NameToKeep() != "" {
				t.Errorf("SelfSigned = %v, NameToKeep = %q", s.SelfSigned(), s.NameToKeep())
			}
		})
	}
}

func TestNew_FallsBack(t *testing.T) {
	good := issue(t, ecKey(t, elliptic.P256()))
	other := issue(t, ecKey(t, elliptic.P256()))
	tests := map[string]struct {
		api *fakeVyOS
		log string
	}{
		"no entry":         {&fakeVyOS{loaded: true}, ""},
		"ACME, older VyOS": {&fakeVyOS{loaded: true, entry: map[string]any{"acme": map[string]any{}}, shown: good.pem}, "returned no key for this ACME certificate"},
		"encrypted key": {&fakeVyOS{loaded: true, entry: map[string]any{"certificate": good.entry["certificate"],
			"private": map[string]any{"key": "x", "password-protected": map[string]any{}}}}, "protected with a password"},
		"no key":        {&fakeVyOS{loaded: true, entry: map[string]any{"certificate": good.entry["certificate"]}}, "no certificate or no key"},
		"wrong key":     {&fakeVyOS{loaded: true, entry: map[string]any{"certificate": good.entry["certificate"], "private": other.entry["private"]}}, "don't belong together"},
		"P-224":         {&fakeVyOS{loaded: true, entry: issue(t, ecKey(t, elliptic.P224())).entry}, "browsers need"},
		"wrong API key": {&fakeVyOS{err: &vyos.APIError{StatusCode: 401}}, "rejects VYOS_API_KEY"},
		"no answer":     {&fakeVyOS{err: errors.New("connection refused")}, "connection refused"},
		"never loaded":  {&fakeVyOS{entry: good.entry}, "hasn't loaded"},
	}
	derived, err := derive([]byte(testSecret))
	if err != nil {
		t.Fatal(err)
	}
	for name, tt := range tests {
		t.Run(name, func(t *testing.T) {
			s, log := start(t, tt.api, testSecret)
			if !bytes.Equal(served(t, s), derived.Certificate[0]) {
				t.Error("the certificate isn't the one derived from the secret")
			}
			if !strings.Contains(log.String(), tt.log) {
				t.Errorf("log lacks %q: %s", tt.log, log)
			}
			if key := good.entry["private"].(map[string]any)["key"].(string); strings.Contains(log.String(), key[:40]) {
				t.Error("the key was logged")
			}
			if s.NameToKeep() != "" {
				t.Errorf("offers to copy a derived certificate to %q", s.NameToKeep())
			}
		})
	}
}

func TestNew_WeakSecretGetsARandomCertificate(t *testing.T) {
	const weak = "local-dev-session-secret-change-me"
	a, log := start(t, &fakeVyOS{loaded: true}, weak)
	b, _ := start(t, &fakeVyOS{loaded: true}, weak)
	if bytes.Equal(served(t, a), served(t, b)) {
		t.Error("the certificate is derived from a weak secret")
	}
	if !strings.Contains(log.String(), "openssl rand -hex 32") {
		t.Errorf("log doesn't say what to do: %s", log)
	}
}

func TestNew_WaitsWhileVyOSStarts(t *testing.T) {
	cert := issue(t, ecKey(t, elliptic.P256()))
	api := &fakeVyOS{err: errors.New("connection refused"), entry: cert.entry}
	time.AfterFunc(20*time.Millisecond, func() { api.set(func(f *fakeVyOS) { f.err = nil }) })
	time.AfterFunc(40*time.Millisecond, func() { api.set(func(f *fakeVyOS) { f.loaded = true }) })
	s, _ := start(t, api, testSecret)
	if !bytes.Equal(served(t, s), cert.der) {
		t.Error("the certificate from the PKI isn't served")
	}
}

func TestFollow(t *testing.T) {
	first, second := issue(t, ecKey(t, elliptic.P256())), issue(t, ecKey(t, elliptic.P384()))

	t.Run("switches after VyOS was unreachable at start", func(t *testing.T) {
		api := &fakeVyOS{err: errors.New("connection refused"), loaded: true, entry: first.entry}
		s, _ := start(t, api, testSecret)
		api.set(func(f *fakeVyOS) { f.err = nil })
		eventually(t, "the PKI is used", func() bool { return bytes.Equal(served(t, s), first.der) })
	})

	t.Run("uses a renewed certificate and reads the key only then", func(t *testing.T) {
		api := &fakeVyOS{loaded: true, entry: first.entry, shown: first.pem, showsKeys: true}
		s, _ := start(t, api, testSecret)
		time.Sleep(60 * time.Millisecond)
		api.set(func(f *fakeVyOS) {
			if f.keyReads != 1 {
				t.Errorf("read the key %d times", f.keyReads)
			}
			f.entry, f.shown = second.entry, second.pem
		})
		eventually(t, "the new certificate is used", func() bool { return bytes.Equal(served(t, s), second.der) })
	})

	t.Run("keeps the certificate if the entry is gone or VyOS doesn't answer", func(t *testing.T) {
		api := &fakeVyOS{loaded: true, entry: first.entry, shown: first.pem, showsKeys: true}
		s, log := start(t, api, testSecret)
		api.set(func(f *fakeVyOS) { f.entry, f.shown = nil, "" })
		eventually(t, "the missing entry is logged", func() bool { return strings.Contains(log.String(), "no such certificate") })
		api.set(func(f *fakeVyOS) { f.err = errors.New("connection refused") })
		eventually(t, "the failure is logged", func() bool { return strings.Contains(log.String(), "connection refused") })
		if !bytes.Equal(served(t, s), first.der) || s.NameToKeep() != "" {
			t.Error("the certificate wasn't kept")
		}
	})
}

// The entry an app update creates has to give the new version the same
// certificate.
func TestOpsToKeep(t *testing.T) {
	s, _ := start(t, &fakeVyOS{loaded: true}, "")
	ops, err := s.OpsToKeep()
	if err != nil || len(ops) != 2 || s.NameToKeep() != "vyos-client" {
		t.Fatalf("OpsToKeep = %d changes, %v", len(ops), err)
	}
	if got := strings.Join(ops[0].Path, " ") + ", " + strings.Join(ops[1].Path, " "); got !=
		"pki certificate vyos-client certificate, pki certificate vyos-client private key" {
		t.Errorf("paths = %s", got)
	}
	entry := map[string]any{"certificate": ops[0].Value, "private": map[string]any{"key": ops[1].Value}}
	next, _ := start(t, &fakeVyOS{loaded: true, entry: entry}, "")
	if !bytes.Equal(served(t, s), served(t, next)) {
		t.Error("the new version has another certificate")
	}
	if !next.SelfSigned() {
		t.Error("the certificate counts as trusted")
	}
}

// The entry can be committed while the last check of the PKI failed.
func TestOpsToKeep_AfterAFailedCheck(t *testing.T) {
	api := &fakeVyOS{loaded: true}
	s, _ := start(t, api, "")
	api.set(func(f *fakeVyOS) { f.err = errors.New("connection refused") })
	eventually(t, "the check has failed", func() bool { return s.NameToKeep() == "" })
	if ops, err := s.OpsToKeep(); err != nil || len(ops) != 2 {
		t.Errorf("OpsToKeep = %d changes, %v", len(ops), err)
	}
}
