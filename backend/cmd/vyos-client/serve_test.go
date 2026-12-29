package main

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/pem"
	"log/slog"
	"math/big"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/crypto/bcrypt"

	"github.com/walnuss0815/vyos-client/backend/internal/config"
	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func captureLogger() (*slog.Logger, *bytes.Buffer) {
	var buf bytes.Buffer
	return slog.New(slog.NewTextHandler(&buf, nil)), &buf
}

func TestServerCertificate_WarnsWhenOnlyOneOfCertAndKeyIsSet(t *testing.T) {
	tests := []struct {
		name     string
		cert     string
		key      string
		wantWarn bool
	}{
		{"cert only", "/nonexistent/cert.pem", "", true},
		{"key only", "", "/nonexistent/key.pem", true},
		{"neither", "", "", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			logger, buf := captureLogger()
			fake := testutil.New("key")
			t.Cleanup(fake.Close)
			fake.Config["service"] = map[string]any{"https": map[string]any{}}
			client, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "key", InsecureSkipVerify: true})
			if err != nil {
				t.Fatalf("vyos.New: %v", err)
			}
			cfg := &config.Config{TLSCertFile: tt.cert, TLSKeyFile: tt.key, TLSPKICertificate: "vyos-client"}
			if _, err := serverCertificate(t.Context(), cfg, client, logger); err != nil {
				t.Fatalf("serverCertificate: %v", err)
			}
			got := strings.Contains(buf.String(), "only one of TLS_CERT_FILE/TLS_KEY_FILE")
			if got != tt.wantWarn {
				t.Errorf("warned = %v, want %v; log: %s", got, tt.wantWarn, buf.String())
			}
		})
	}
}

func TestServerCertificate_PrefersFiles(t *testing.T) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{SerialNumber: big.NewInt(1)}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	pkcs8, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	certFile, keyFile := filepath.Join(t.TempDir(), "cert.pem"), filepath.Join(t.TempDir(), "key.pem")
	for file, block := range map[string]*pem.Block{certFile: {Type: "CERTIFICATE", Bytes: der}, keyFile: {Type: "PRIVATE KEY", Bytes: pkcs8}} {
		if err := os.WriteFile(file, pem.EncodeToMemory(block), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	logger, _ := captureLogger()
	// Without a VyOS client: it must not even be asked.
	source, err := serverCertificate(t.Context(), &config.Config{TLSCertFile: certFile, TLSKeyFile: keyFile}, nil, logger)
	if err != nil {
		t.Fatalf("serverCertificate: %v", err)
	}
	if served, err := source.GetCertificate(nil); err != nil || !bytes.Equal(served.Certificate[0], der) {
		t.Errorf("the certificate from the files isn't served (error %v)", err)
	}
}

func TestWarnSessionSecret(t *testing.T) {
	const published = "local-dev-session-secret-change-me"
	tests := []struct {
		name   string
		secret string
		want   string
	}{
		{"published", published, "openssl rand -hex 32"},
		{"unset", "", "SESSION_SECRET not set"},
		{"own", "a-sufficiently-long-explicit-secret-value", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cfg, err := config.Load(func(key string) string {
				return map[string]string{"VYOS_API_KEY": "key", "SESSION_SECRET": tt.secret}[key]
			})
			if err != nil {
				t.Fatalf("Load: %v", err)
			}
			logger, buf := captureLogger()
			warnSessionSecret(cfg, logger)
			out := buf.String()
			if (tt.want == "") != (out == "") || !strings.Contains(out, tt.want) {
				t.Errorf("log = %q, want it to contain %q", out, tt.want)
			}
			if strings.Count(out, "level=WARN") > 1 {
				t.Errorf("more than one warning: %s", out)
			}
			if strings.Contains(out, published) || strings.Contains(out, string(cfg.SessionSecret)) {
				t.Errorf("the secret was logged: %s", out)
			}
		})
	}
}

func TestWarnInvalidAdminHash(t *testing.T) {
	valid, err := bcrypt.GenerateFromPassword([]byte("pw"), bcrypt.MinCost)
	if err != nil {
		t.Fatalf("GenerateFromPassword: %v", err)
	}
	tests := []struct {
		name     string
		mode     string
		hash     string
		wantWarn bool
	}{
		{"static with a mangled hash", config.AuthModeStatic, "$2a$10$fakehash", true},
		{"static with an empty hash", config.AuthModeStatic, "", true},
		{"static with a valid hash", config.AuthModeStatic, string(valid), false},
		{"vyos-users ignores the hash", config.AuthModeVyOSUsers, "garbage", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			logger, buf := captureLogger()
			warnInvalidAdminHash(&config.Config{AuthMode: tt.mode, UIAdminPasswordHash: tt.hash}, logger)
			out := buf.String()
			if got := strings.Contains(out, "UI_ADMIN_PASSWORD_HASH"); got != tt.wantWarn {
				t.Errorf("warned = %v, want %v; log: %s", got, tt.wantWarn, out)
			}
			if tt.hash != "" && strings.Contains(out, tt.hash) {
				t.Errorf("the hash was logged: %s", out)
			}
		})
	}
}
