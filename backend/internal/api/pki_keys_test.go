package api_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestGeneratePKI_Keys(t *testing.T) {
	e, logs := pkiEnv(t, nil, nil)
	for kind, start := range map[string]string{"key-pair": "MIIB", "ssh": "ssh-rsa AAAAB3NzaC1yc2E"} {
		resp, answer := e.post(t, "/api/pki/generate", map[string]any{"kind": kind, "keyType": "rsa-2048"})
		if resp.StatusCode != http.StatusOK || resp.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("%s: status = %d, Cache-Control = %q", kind, resp.StatusCode, resp.Header.Get("Cache-Control"))
		}
		var pair map[string]string
		if err := json.Unmarshal([]byte(answer), &pair); err != nil {
			t.Fatal(err)
		}
		if len(pair) != 2 || !strings.HasPrefix(pair["publicKey"], start) || len(pair["privateKey"]) < 1000 {
			t.Errorf("%s: %d values, public key = %q", kind, len(pair), pair["publicKey"])
		}
		if strings.Contains(logs.String(), pair["privateKey"]) {
			t.Errorf("%s: the private key is in the log", kind)
		}
		if !strings.Contains(logs.String(), `msg="key generated" user=admin kind=`+kind) {
			t.Errorf("%s: not in the log: %s", kind, logs)
		}
		if resp, answer := e.post(t, "/api/pki/generate", map[string]any{"kind": kind, "keyType": "x"}); resp.StatusCode != http.StatusBadRequest {
			t.Errorf("%s with an unknown type = %d %s", kind, resp.StatusCode, answer)
		}
	}
}
