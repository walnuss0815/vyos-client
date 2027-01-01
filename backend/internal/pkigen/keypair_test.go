package pkigen_test

import (
	"crypto/ecdsa"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"strings"
	"testing"

	"golang.org/x/crypto/ssh"

	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
)

func decode(t *testing.T, text string) []byte {
	t.Helper()
	der, err := base64.StdEncoding.DecodeString(text)
	if err != nil {
		t.Fatal(err)
	}
	return der
}

func TestGenerateKeyPair(t *testing.T) {
	for keyType, want := range map[pkigen.KeyType]int{pkigen.ECP256: 256, pkigen.RSA2048: 2048, pkigen.RSA4096: 4096} {
		public, private, err := pkigen.GenerateKeyPair(pkigen.KeyPair, keyType)
		if err != nil {
			t.Fatal(err)
		}
		publicKey, err := x509.ParsePKIXPublicKey(decode(t, public))
		if err != nil {
			t.Fatal(err)
		}
		key, err := x509.ParsePKCS8PrivateKey(decode(t, private))
		if err != nil {
			t.Fatal(err)
		}
		bits, matches := 0, false
		switch key := key.(type) {
		case *rsa.PrivateKey:
			bits, matches = key.N.BitLen(), key.PublicKey.Equal(publicKey)
		case *ecdsa.PrivateKey:
			bits, matches = key.Curve.Params().BitSize, key.PublicKey.Equal(publicKey)
		}
		if bits != want || !matches {
			t.Errorf("%s: %d bits, matches = %v", keyType, bits, matches)
		}
	}
}

func TestGenerateKeyPair_SSH(t *testing.T) {
	public, private, err := pkigen.GenerateKeyPair(pkigen.SSH, pkigen.RSA2048)
	if err != nil {
		t.Fatal(err)
	}
	// Like the command of VyOS: the type and the key, without a comment.
	if words := strings.Split(public, " "); len(words) != 2 || words[0] != "ssh-rsa" || strings.ContainsAny(public, "\r\n") {
		t.Errorf("public key = %q", public)
	}
	publicKey, _, _, _, err := ssh.ParseAuthorizedKey([]byte(public))
	if err != nil {
		t.Fatal(err)
	}
	file := pem.EncodeToMemory(&pem.Block{Type: "OPENSSH PRIVATE KEY", Bytes: decode(t, private)})
	signer, err := ssh.ParsePrivateKey(file)
	if err != nil {
		t.Fatal(err)
	}
	if string(signer.PublicKey().Marshal()) != string(publicKey.Marshal()) {
		t.Error("the keys don't belong together")
	}
}

func TestGenerateKeyPair_ChecksInput(t *testing.T) {
	for _, tt := range []struct {
		kind    pkigen.Kind
		keyType pkigen.KeyType
	}{
		{pkigen.KeyPair, ""},
		{pkigen.KeyPair, "rsa-1024"},
		// VyOS only knows ssh-rsa.
		{pkigen.SSH, pkigen.ECP256},
		{pkigen.Server, pkigen.RSA2048},
	} {
		public, private, err := pkigen.GenerateKeyPair(tt.kind, tt.keyType)
		var inputError pkigen.InputError
		if !errors.As(err, &inputError) || public != "" || private != "" {
			t.Errorf("%s with %q: %v, want an input error", tt.kind, tt.keyType, err)
		}
	}
}
