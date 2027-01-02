package api_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/mask"
)

// The view of the configuration as "set" commands is masked like the tree.
func TestSetCommands_MasksSecrets(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	e.fakeVyOS.ShowOutputs["configuration commands"] = strings.Join([]string{
		`set system host-name 'r1'`,
		`set service https api keys id 'vyos-ui' key 'MY-PLAINTEXT-KEY'`,
		`set system login user vyos authentication encrypted-password '$6$rounds$abc'`,
		`set vpn ipsec site-to-site peer 'HQ' authentication pre-shared-secret 'hunter2'`,
	}, "\n")

	resp := e.doJSON(t, http.MethodGet, "/api/config/set-commands", nil)
	defer func() { _ = resp.Body.Close() }()
	var body struct{ Text string }
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("status %d, %v", resp.StatusCode, err)
	}
	for _, secret := range []string{"MY-PLAINTEXT-KEY", "$6$rounds$abc", "hunter2"} {
		if strings.Contains(body.Text, secret) {
			t.Errorf("%q is in the answer: %s", secret, body.Text)
		}
	}
	for _, shown := range []string{"set system host-name 'r1'", "key '" + mask.MaskPlaceholder + "'", "pre-shared-secret '" + mask.MaskPlaceholder + "'"} {
		if !strings.Contains(body.Text, shown) {
			t.Errorf("%q is missing from the answer: %s", shown, body.Text)
		}
	}
}
