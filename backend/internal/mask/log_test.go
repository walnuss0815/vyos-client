package mask_test

import (
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/mask"
)

func TestRedactLog(t *testing.T) {
	for in, want := range map[string]string{
		"Dec 27 vyos[1]: {'group': {'LAN': {'authentication': {'password': 'pw1', 'type': 'ah'}, 'vrid': '10'}}}": "Dec 27 vyos[1]: {'group': {'LAN': {'authentication': {'password': '••••••••', 'type': 'ah'}, 'vrid': '10'}}}",
		`{'password': "it's", 'pre_shared_key': 'a\'b'}`:                                                          `{'password': "••••••••", 'pre_shared_key': '••••••••'}`,
		`{"api_key": "x1", "name": "y"}`:                                                                          `{"api_key": "••••••••", "name": "y"}`,
		"{'password': 'cut off":                                                                                   "{'password': '••••••••",
		"{'password': 'cut\nnext line 'password'":                                                                 "{'password': '••••••••\nnext line 'password'",
		"{'password': '', 'key': {'a': 'b'}}":                                                                     "{'password': '', 'key': {'a': 'b'}}",
		"sshd[2]: Failed password for root from ::1":                                                              "sshd[2]: Failed password for root from ::1",
		"config-mgmt[1]: location \"scp://bob:hunter2@192.0.2.1/dir\" requires a":                                 "config-mgmt[1]: location \"scp://••••••••@192.0.2.1/dir\" requires a",
		"curl https://192.0.2.1:8443/a@b, scp://bob@192.0.2.1/x":                                                  "curl https://192.0.2.1:8443/a@b, scp://••••••••@192.0.2.1/x",
		"": "",
	} {
		if got := mask.RedactLog(in); got != want {
			t.Errorf("RedactLog(%s) = %s, want %s", in, got, want)
		}
	}
}
