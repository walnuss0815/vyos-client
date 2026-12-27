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
		"": "",
	} {
		if got := mask.RedactLog(in); got != want {
			t.Errorf("RedactLog(%s) = %s, want %s", in, got, want)
		}
	}
}
