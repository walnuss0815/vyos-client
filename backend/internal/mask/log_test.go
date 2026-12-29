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
		"{'wep': {'key': ['0123456789', 'abcdef0123']}, 'ssid': 'Home'}":                                          "{'wep': {'key': [••••••••]}, 'ssid': 'Home'}",
		`{'password': ["it's", 'a\'b', 'c]d', "e\"f"], 'name': ['x', 'y']}`:                                       `{'password': [••••••••], 'name': ['x', 'y']}`,
		`{"key":["x1","x2"],"password":"x3"}`:                                                                     `{"key":[••••••••],"password":"••••••••"}`,
		"{'key': [], 'password': 'pw1'}":                                                                          "{'key': [], 'password': '••••••••'}",
		"{'key': ['x1', 'cut off":                                                                                 "{'key': [••••••••",
		`{'key': ['x1', 'cut off\`:                                                                                "{'key': [••••••••",
		"{'key': ['x1', 'cut\nnext line ['password']":                                                             "{'key': [••••••••\nnext line ['password']",
		"{'servers': [{'address': 'x', 'password': 'pw1'}, {'key': ['x1']}]}":                                     "{'servers': [{'address': 'x', 'password': '••••••••'}, {'key': [••••••••]}]}",
		"": "",
	} {
		if got := mask.RedactLog(in); got != want {
			t.Errorf("RedactLog(%s) = %s, want %s", in, got, want)
		}
	}
}
