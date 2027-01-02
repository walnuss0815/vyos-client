package mask_test

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/mask"
)

func TestIsSensitiveLeaf(t *testing.T) {
	cases := map[string]bool{
		"password":                      true,
		"Password":                      true, // case-insensitive
		"plaintext-password":            true,
		"plaintext_password":            true, // underscore normalization
		"pre-shared-key":                true,
		"community":                     true,
		"key":                           true,
		"secret":                        true,
		"cak":                           true,
		"md5":                           true,
		"client-secret":                 true,
		"cisco-authentication":          true,
		"maxmind-license-key":           true,
		"shared-secret":                 true,
		"ipv6-peer-interface-id-secret": true,
		"shared-secret-key":             false, // name of a PKI entry
		"auth-key":                      false, // name of a PKI entry
		"crypt-key":                     false, // name of a PKI entry
		"host-name":                     false,
		"address":                       false,
		"description":                   false,
		"interface":                     false,
	}
	for name, want := range cases {
		if got := mask.IsSensitiveLeaf(name); got != want {
			t.Errorf("IsSensitiveLeaf(%q) = %v, want %v", name, got, want)
		}
	}
}

func TestIsSensitivePath(t *testing.T) {
	if !mask.IsSensitivePath([]string{"service", "https", "api", "keys", "id", "ui", "key"}) {
		t.Error("expected api key path to be sensitive")
	}
	if mask.IsSensitivePath([]string{"system", "host-name"}) {
		t.Error("expected host-name path to not be sensitive")
	}
	if mask.IsSensitivePath(nil) {
		t.Error("expected empty path to not be sensitive")
	}
}

func TestIsSensitiveIdentifier(t *testing.T) {
	cases := map[string]bool{
		"DB_PASSWORD":     true,
		"db-password":     true, // underscore/hyphen both normalize
		"STRIPE_API_KEY":  true, // "key" substring
		"SESSION_SECRET":  true, // "secret" substring
		"AUTH_TOKEN":      true, // "auth" and "token" both match
		"MYSQL_PWD":       true, // "pwd" substring
		"TLS_PRIVATE_KEY": true, // "private" and "key" both match
		"TZ":              false,
		"NODE_ENV":        false,
		"LOG_LEVEL":       false,
		"PORT":            false,
	}
	for name, want := range cases {
		if got := mask.IsSensitiveIdentifier(name); got != want {
			t.Errorf("IsSensitiveIdentifier(%q) = %v, want %v", name, got, want)
		}
	}
}

func TestIsMaskedPath(t *testing.T) {
	tests := []struct {
		name string
		path []string
		want bool
	}{
		{"exact leaf-name match still works", []string{"system", "login", "user", "x", "authentication", "plaintext-password"}, true},
		{"non-sensitive leaf", []string{"system", "host-name"}, false},
		{"password of a BGP peer group in a VRF", []string{"vrf", "name", "blue", "protocols", "bgp", "peer-group", "UP", "password"}, true},
		{"communities of a BGP neighbor", []string{"protocols", "bgp", "neighbor", "192.0.2.1", "address-family", "ipv4-unicast", "disable-send-community", "standard"}, false},
		{"empty path", nil, false},
		{"sensitive identifier + generic value leaf", []string{"container", "name", "web", "environment", "DB_PASSWORD", "value"}, true},
		{"non-sensitive identifier + generic value leaf", []string{"container", "name", "web", "environment", "TZ", "value"}, false},
		{"event-handler environment variable, same shape", []string{"service", "event-handler", "x", "script", "environment", "API_TOKEN", "value"}, true},
		{"a bare 'value' leaf with nothing before it", []string{"value"}, false},
		{
			// A leaf literally named "value" whose *parent* isn't a
			// sensitive-looking identifier must not be masked just
			// because some other unrelated ancestor further up the
			// path happens to look sensitive - only the immediate
			// second-to-last segment is checked.
			"value leaf with a non-matching immediate parent, even under an unrelated sensitive-looking ancestor",
			[]string{"container", "name", "my-secret-app", "environment", "TZ", "value"},
			false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := mask.IsMaskedPath(tt.path); got != tt.want {
				t.Errorf("IsMaskedPath(%v) = %v, want %v", tt.path, got, tt.want)
			}
		})
	}
}

func TestValue(t *testing.T) {
	if got := mask.Value([]string{"system", "login", "user", "x", "authentication", "plaintext-password"}, "hunter2"); got != mask.MaskPlaceholder {
		t.Errorf("Value(sensitive) = %q, want mask placeholder", got)
	}
	if got := mask.Value([]string{"system", "host-name"}, "router1"); got != "router1" {
		t.Errorf("Value(non-sensitive) = %q, want unchanged", got)
	}
}

func TestTree_MasksNestedSecrets(t *testing.T) {
	config := map[string]any{
		"system": map[string]any{
			"host-name": "router1",
		},
		"service": map[string]any{
			"https": map[string]any{
				"api": map[string]any{
					"keys": map[string]any{
						"id": map[string]any{
							"ui": map[string]any{
								"key": "MY-PLAINTEXT-KEY",
							},
						},
					},
				},
			},
		},
	}

	masked := mask.Tree(config, nil).(map[string]any)

	sys := masked["system"].(map[string]any)
	if sys["host-name"] != "router1" {
		t.Errorf("expected host-name to remain visible, got %v", sys["host-name"])
	}

	key := masked["service"].(map[string]any)["https"].(map[string]any)["api"].(map[string]any)["keys"].(map[string]any)["id"].(map[string]any)["ui"].(map[string]any)["key"]
	if key != mask.MaskPlaceholder {
		t.Errorf("expected api key to be masked, got %v", key)
	}

	// Original must be untouched (deep copy, not mutation).
	origKey := config["service"].(map[string]any)["https"].(map[string]any)["api"].(map[string]any)["keys"].(map[string]any)["id"].(map[string]any)["ui"].(map[string]any)["key"]
	if origKey != "MY-PLAINTEXT-KEY" {
		t.Errorf("expected original tree to be unmodified, got %v", origKey)
	}
}

// TestTree_SiblingBranchesDoNotCrossContaminatePaths guards the
// append(path, k) growth strategy in Tree: siblings processed in the
// same map iteration can share a backing array when it has spare
// capacity, so this locks in that each branch's path is still
// evaluated independently rather than one sibling's appended segment
// leaking into another's.
func TestTree_SiblingBranchesDoNotCrossContaminatePaths(t *testing.T) {
	config := map[string]any{
		"parent": map[string]any{
			"password":  "should-be-masked",
			"host-name": "should-stay-visible",
		},
	}
	masked := mask.Tree(config, nil).(map[string]any)["parent"].(map[string]any)
	if masked["password"] != mask.MaskPlaceholder {
		t.Errorf("password = %v, want masked", masked["password"])
	}
	if masked["host-name"] != "should-stay-visible" {
		t.Errorf("host-name = %v, want unchanged", masked["host-name"])
	}
}

// TestTree_MasksSensitiveEnvironmentVariable guards the actual
// end-to-end scenario this whole identifier-aware mechanism exists
// for: `container name <name> environment <KEY> value <VALUE>` -
// where every environment variable's value sits under the exact same
// generic "value" leaf regardless of its own key, so the leaf name
// alone could never distinguish DB_PASSWORD from TZ.
func TestTree_MasksSensitiveEnvironmentVariable(t *testing.T) {
	config := map[string]any{
		"container": map[string]any{
			"name": map[string]any{
				"web": map[string]any{
					"environment": map[string]any{
						"DB_PASSWORD": map[string]any{"value": "hunter2"},
						"TZ":          map[string]any{"value": "UTC"},
					},
				},
			},
		},
	}
	masked := mask.Tree(config, nil).(map[string]any)
	env := masked["container"].(map[string]any)["name"].(map[string]any)["web"].(map[string]any)["environment"].(map[string]any)

	if got := env["DB_PASSWORD"].(map[string]any)["value"]; got != mask.MaskPlaceholder {
		t.Errorf("DB_PASSWORD value = %v, want masked", got)
	}
	if got := env["TZ"].(map[string]any)["value"]; got != "UTC" {
		t.Errorf("TZ value = %v, want unchanged", got)
	}

	// Original must be untouched (deep copy, not mutation).
	origEnv := config["container"].(map[string]any)["name"].(map[string]any)["web"].(map[string]any)["environment"].(map[string]any)
	if got := origEnv["DB_PASSWORD"].(map[string]any)["value"]; got != "hunter2" {
		t.Errorf("expected original tree to be unmodified, got %v", got)
	}
}

// TestTree_OpenVPNSharedSecretMasksOnlyKey covers `pki openvpn
// shared-secret <name>`, where shared-secret is a tag node rather than
// a leaf: the entry's name must stay readable.
func TestTree_OpenVPNSharedSecretMasksOnlyKey(t *testing.T) {
	config := map[string]any{
		"pki": map[string]any{
			"openvpn": map[string]any{
				"shared-secret": map[string]any{
					"site-a": map[string]any{"key": "dummy-key", "version": "1"},
				},
			},
		},
	}
	masked := mask.Tree(config, nil).(map[string]any)
	entries := masked["pki"].(map[string]any)["openvpn"].(map[string]any)["shared-secret"].(map[string]any)
	entry, ok := entries["site-a"].(map[string]any)
	if !ok {
		t.Fatalf("expected entry name to remain visible, got %v", entries)
	}
	if entry["key"] != mask.MaskPlaceholder {
		t.Errorf("key = %v, want masked", entry["key"])
	}
	if entry["version"] != "1" {
		t.Errorf("version = %v, want unchanged", entry["version"])
	}
}

func TestTree_MasksMultiValueLeaf(t *testing.T) {
	config := map[string]any{
		"community": []any{"public-ish-1", "public-ish-2"},
	}
	masked := mask.Tree(config, nil).(map[string]any)
	vals := masked["community"].([]any)
	if len(vals) != 2 || vals[0] != mask.MaskPlaceholder || vals[1] != mask.MaskPlaceholder {
		t.Errorf("expected all community values masked, got %v", vals)
	}
}

// TestSensitiveFieldsListMatchesSharedSource ensures the embedded copy
// used by the Go backend never drifts from /shared/sensitive-fields.json,
// which is the single source of truth also consumed by the frontend.
func TestSensitiveFieldsListMatchesSharedSource(t *testing.T) {
	_, thisFile, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("could not determine test file location")
	}
	embeddedCopy := filepath.Join(filepath.Dir(thisFile), "sensitive-fields.json")
	sharedSource := filepath.Join(filepath.Dir(thisFile), "..", "..", "..", "shared", "sensitive-fields.json")

	embeddedBytes, err := os.ReadFile(embeddedCopy)
	if err != nil {
		t.Fatalf("reading embedded copy: %v", err)
	}
	sharedBytes, err := os.ReadFile(sharedSource)
	if err != nil {
		t.Skipf("shared source not found at %s (expected when running outside the monorepo checkout): %v", sharedSource, err)
	}

	if string(embeddedBytes) != string(sharedBytes) {
		t.Errorf(
			"backend/internal/mask/sensitive-fields.json has drifted from shared/sensitive-fields.json\n"+
				"run: cp %s %s",
			sharedSource, embeddedCopy,
		)
	}
}

func TestIsMaskedPath_SensitivePaths(t *testing.T) {
	for path, want := range map[string]bool{
		"protocols nhrp tunnel tun0 authentication":                true,
		"nhrp tunnel tun0 authentication":                          true,
		"system config-management commit-archive location":         true,
		"firewall group remote-group BLOCK url":                    true,
		"system update-check url":                                  true,
		"system proxy url":                                         true,
		"service web proxy url":                                    false,
		"protocols ospf area 0 authentication":                     false,
		"interfaces tunnel tun0 authentication":                    false,
		"tunnel tun0 authentication":                               false,
		"service dhcp-server location":                             false,
		"protocols nhrp tunnel tun0 authentication something-else": false,

		"service dns forwarding authoritative-domain example.com records txt default._domainkey value": false,
		"service dns forwarding authoritative-domain example.com records spf auth value":               false,
		"service dns forwarding authoritative-domain example.com records txt password":                 true,
		"container name records environment default._domainkey value":                                  true,

		"protocols rpki cache 192.0.2.4 ssh key":              false,
		"vrf name red protocols rpki cache 192.0.2.4 ssh key": false,
		"pki openssh cachekey private key":                    true,
		"protocols rip interface eth1 authentication md5 1":   false,
	} {
		if got := mask.IsMaskedPath(strings.Fields(path)); got != want {
			t.Errorf("IsMaskedPath(%s) = %v, want %v", path, got, want)
		}
	}
}

func TestRedactSetCommands_SensitivePaths(t *testing.T) {
	got := mask.RedactSetCommands("set protocols nhrp tunnel tun0 authentication 'secret1'\n" +
		"set protocols nhrp tunnel 'tun1' authentication 'secret2'\n" +
		"set system config-management commit-archive location 'scp://u:secret3@192.0.2.1/x'\n" +
		"set protocols ospf area 0 authentication 'md5'\n")
	if strings.Contains(got, "secret") || !strings.Contains(got, "authentication 'md5'") {
		t.Errorf("got %s", got)
	}
}

// The tree, the set commands and the history each have a function of their own.
func TestVPNSecretsAreMasked(t *testing.T) {
	for _, path := range []string{
		"protocols ospf area 1 virtual-link 192.0.2.2 authentication plaintext-password",
		"protocols ospf area 1 virtual-link 192.0.2.2 authentication md5 key-id 1 md5-key",
		"vrf name red protocols ospf area 1 virtual-link 192.0.2.2 authentication md5 key-id 1 md5-key",
		"vrf name red protocols ospf interface eth1 authentication plaintext-password",
		"vpn l2tp remote-access authentication radius dynamic-author key",
		"vpn sstp authentication radius server 192.0.2.9 key",
		"vpn pptp remote-access ppp-options ipv6-peer-interface-id-secret",
		"vpn l2tp remote-access ipsec-settings authentication x509 passphrase",
		"service pppoe-server authentication local-users username alice password",
		"service pppoe-server authentication radius server 192.0.2.9 key",
		"service pppoe-server authentication radius dynamic-author key",
		"service pppoe-server ppp-options ipv6-peer-interface-id-secret",
		"service ipoe-server authentication radius server 192.0.2.9 key",
		"service ipoe-server authentication radius dynamic-author key",
		"vpn ipsec profile offices authentication pre-shared-secret",
		"vpn ipsec authentication ppk offices secret",
		"protocols nhrp tunnel tun0 authentication",
		"protocols rip interface eth1 authentication plaintext-password",
		"protocols rip interface eth1 authentication md5 1 password",
		"protocols isis area-password md5",
		"protocols isis domain-password plaintext-password",
		"protocols isis interface eth1 password md5",
		"protocols isis interface eth1 password plaintext-password",
		"vrf name red protocols isis area-password plaintext-password",
		"vrf name red protocols isis domain-password md5",
		"vrf name red protocols isis interface eth1 password md5",
		"vrf name red protocols isis interface eth1 password plaintext-password",
		"protocols openfabric domain FAB domain-password md5",
		"protocols openfabric domain FAB interface eth1 password plaintext-password",
		"protocols mpls ldp neighbor 10.255.0.2 password",
	} {
		words := strings.Fields(path)
		last := len(words) - 1
		tree := mask.Tree(map[string]any{words[last]: "hunter2"}, words[:last])
		if want := map[string]any{words[last]: mask.MaskPlaceholder}; !reflect.DeepEqual(tree, want) {
			t.Errorf("Tree(%s) = %v", path, tree)
		}
		if got := mask.RedactSetCommands("set " + path + " 'hunter2'"); strings.Contains(got, "hunter2") {
			t.Errorf("RedactSetCommands = %s", got)
		}
		if got := mask.Words(append(words, "hunter2")); got[len(words)] != mask.MaskPlaceholder {
			t.Errorf("Words = %v", got)
		}
	}
}

func TestWireGuardKeysAreMasked(t *testing.T) {
	path := []string{"interfaces", "wireguard", "wg0"}
	tree := mask.Tree(map[string]any{
		"private-key": "router-secret",
		"peer":        map[string]any{"phone": map[string]any{"preshared-key": "shared-secret", "public-key": "public"}},
	}, path)
	want := map[string]any{
		"private-key": mask.MaskPlaceholder,
		"peer":        map[string]any{"phone": map[string]any{"preshared-key": mask.MaskPlaceholder, "public-key": "public"}},
	}
	if !reflect.DeepEqual(tree, want) {
		t.Errorf("Tree = %v, want %v", tree, want)
	}
	commands := mask.RedactSetCommands("set interfaces wireguard wg0 private-key 'router-secret'\n" +
		"set interfaces wireguard wg0 peer phone preshared-key 'shared-secret'")
	if strings.Contains(commands, "-secret") {
		t.Errorf("RedactSetCommands = %s", commands)
	}
}

func TestValue_URL(t *testing.T) {
	path := strings.Fields("system config-management commit-archive location")
	for in, want := range map[string]string{
		"scp://bob:hunter2@192.0.2.1/dir":        "scp://••••••••@192.0.2.1/dir",
		"scp://bob:hunt@er/2@[2001:db8::1]:22/x": "scp://••••••••@[2001:db8::1]:22/x",
		"git+https://token@example.com/a.git":    "git+https://••••••••@example.com/a.git",
		"tftp://192.0.2.1/dir":                   "tftp://192.0.2.1/dir",
		"bob:hunter2@192.0.2.1":                  "••••••••",
		"scp://bob:hunter2@x/a@b":                "scp://••••••••@b",
	} {
		if got := mask.Value(path, in); got != want {
			t.Errorf("Value(%s) = %s, want %s", in, got, want)
		}
		tree := mask.Tree(map[string]any{"commit-archive": map[string]any{"location": []any{in}}}, nil)
		if got := tree.(map[string]any)["commit-archive"].(map[string]any)["location"].([]any)[0]; got != want {
			t.Errorf("Tree with %s = %s, want %s", in, got, want)
		}
		if got := mask.Words(append(path[:len(path):len(path)], in)); got[len(got)-1] != want {
			t.Errorf("Words with %s = %s, want %s", in, got, want)
		}
		prefix := "set " + strings.Join(path, " ")
		if got := mask.RedactSetCommands(prefix + " '" + in + "'"); got != prefix+" '"+want+"'" {
			t.Errorf("RedactSetCommands with %s = %s, want %s", in, got, want)
		}
	}
}

func TestFirewallSecretsAreMasked(t *testing.T) {
	tree := mask.Tree(map[string]any{
		"group": map[string]any{"remote-group": map[string]any{
			"LOGIN": map[string]any{"url": "https://bob:hunter2@example.com/list?a=b"},
			"OPEN":  map[string]any{"url": "https://example.com/list"},
		}},
		"global-options": map[string]any{"geoip": map[string]any{"maxmind-account-id": "123", "maxmind-license-key": "hunter2"}},
	}, []string{"firewall"})
	want := map[string]any{
		"group": map[string]any{"remote-group": map[string]any{
			"LOGIN": map[string]any{"url": "https://••••••••@example.com/list?a=b"},
			"OPEN":  map[string]any{"url": "https://example.com/list"},
		}},
		"global-options": map[string]any{"geoip": map[string]any{"maxmind-account-id": "123", "maxmind-license-key": "••••••••"}},
	}
	if !reflect.DeepEqual(tree, want) {
		t.Errorf("Tree = %v, want %v", tree, want)
	}
	for path, value := range map[string]string{
		"firewall group remote-group LOGIN url":             "https://bob:hunter2@example.com/list",
		"firewall global-options geoip maxmind-license-key": "hunter2",
	} {
		if got := mask.RedactSetCommands("set " + path + " '" + value + "'"); strings.Contains(got, "hunter2") {
			t.Errorf("RedactSetCommands = %s", got)
		}
		// The history compares the words of the settings.
		if got := mask.Words(append(strings.Fields(path), value)); strings.Contains(got[len(got)-1], "hunter2") {
			t.Errorf("Words = %v", got)
		}
	}
}

func TestProxySecretsAreMasked(t *testing.T) {
	for path, secret := range map[string]bool{
		"service webproxy authentication ldap password":   true,
		"service webproxy authentication ldap bind-dn":    false,
		"service webproxy authentication credentials-ttl": false,
		"service stunnel client mail options username":    true,
		"service stunnel client mail options password":    true,
		"service stunnel client mail psk office secret":   true,
		"service stunnel server web psk office secret":    true,
		"service stunnel server web psk office id":        false,
	} {
		words := strings.Fields(path)
		var node any = "hunter2"
		for i := len(words) - 1; i > 0; i-- {
			node = map[string]any{words[i]: node}
		}
		// The history compares the words of the settings.
		for view, text := range map[string]string{
			"Tree":              fmt.Sprint(mask.Tree(node, words[:1])),
			"RedactSetCommands": mask.RedactSetCommands("set " + path + " 'hunter2'"),
			"Words":             fmt.Sprint(mask.Words(append(words, "hunter2"))),
		} {
			if strings.Contains(text, "hunter2") == secret {
				t.Errorf("%s of %s = %s", view, path, text)
			}
		}
	}
}

// In newer versions, a location of the commit archive has a name and settings.
func TestTree_CommitArchiveLocation(t *testing.T) {
	got := mask.Tree(map[string]any{"commit-archive": map[string]any{"location": map[string]any{"nas": map[string]any{
		"scp": map[string]any{"server": "192.0.2.1", "authentication": map[string]any{"username": "bob", "password": "hunter2"}},
	}}}}, nil)
	want := map[string]any{"commit-archive": map[string]any{"location": map[string]any{"nas": map[string]any{
		"scp": map[string]any{"server": "192.0.2.1", "authentication": map[string]any{"username": "bob", "password": "••••••••"}},
	}}}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got %v", got)
	}
}

func TestDNSUpdateKeysAreMasked(t *testing.T) {
	for _, base := range []string{"", "vrf name red "} {
		testDNSUpdateKeys(t, strings.Fields(base+"service dhcp-server dynamic-dns-update tsig-key"))
	}
}

func testDNSUpdateKeys(t *testing.T, path []string) {
	t.Helper()
	tree := mask.Tree(map[string]any{"updates": map[string]any{"algorithm": "sha256", "secret": "c2VjcmV0"}}, path)
	want := map[string]any{"updates": map[string]any{"algorithm": "sha256", "secret": mask.MaskPlaceholder}}
	if !reflect.DeepEqual(tree, want) {
		t.Errorf("Tree = %v, want %v", tree, want)
	}
	command := strings.Join(path, " ") + " updates secret "
	if got := mask.RedactSetCommands("set " + command + "'c2VjcmV0'"); strings.Contains(got, "c2VjcmV0") {
		t.Errorf("RedactSetCommands = %s", got)
	}
	// The history compares the words of the settings.
	if got := mask.Words(strings.Fields(command + "c2VjcmV0")); got[len(got)-1] != mask.MaskPlaceholder {
		t.Errorf("Words = %v", got)
	}
}

func TestOpenVPNSecretsAreMasked(t *testing.T) {
	tree := mask.Tree(map[string]any{
		"interfaces": map[string]any{"openvpn": map[string]any{"vtun0": map[string]any{
			"authentication": map[string]any{"username": "alice", "password": "hunter2"},
			"tls":            map[string]any{"auth-key": "office", "certificate": "router"},
		}}},
		"pki": map[string]any{"openvpn": map[string]any{"shared-secret": map[string]any{
			"office": map[string]any{"key": "0123abcd", "version": "1"},
		}}},
	}, nil)
	want := map[string]any{
		"interfaces": map[string]any{"openvpn": map[string]any{"vtun0": map[string]any{
			"authentication": map[string]any{"username": mask.MaskPlaceholder, "password": mask.MaskPlaceholder},
			"tls":            map[string]any{"auth-key": "office", "certificate": "router"},
		}}},
		"pki": map[string]any{"openvpn": map[string]any{"shared-secret": map[string]any{
			"office": map[string]any{"key": mask.MaskPlaceholder, "version": "1"},
		}}},
	}
	if !reflect.DeepEqual(tree, want) {
		t.Errorf("Tree = %v, want %v", tree, want)
	}
	for _, command := range []string{
		"interfaces openvpn vtun0 authentication username alice",
		"interfaces openvpn vtun0 authentication password hunter2",
		"pki openvpn shared-secret office key 0123abcd",
	} {
		words := strings.Fields(command)
		secret := words[len(words)-1]
		commands := "set " + strings.Join(words[:len(words)-1], " ") + " '" + secret + "'\n"
		if got := mask.RedactSetCommands(commands); strings.Contains(got, secret) {
			t.Errorf("the set commands show %s", got)
		}
		// The history shows the words of what a commit has changed.
		if got := mask.Words(words); got[len(got)-1] != mask.MaskPlaceholder {
			t.Errorf("the history shows %v", got)
		}
	}
}

func TestMACsecKeysAreMasked(t *testing.T) {
	path := []string{"interfaces", "macsec", "macsec0", "security"}
	tree := mask.Tree(map[string]any{
		// The devices send the name of the key unencrypted.
		"mka":    map[string]any{"cak": "0123abcd", "ckn": "01", "priority": "9"},
		"static": map[string]any{"key": "0123abcd", "peer": map[string]any{"switch": map[string]any{"key": "0123abcd", "mac": "02:00:00:00:00:01"}}},
	}, path)
	want := map[string]any{
		"mka":    map[string]any{"cak": mask.MaskPlaceholder, "ckn": "01", "priority": "9"},
		"static": map[string]any{"key": mask.MaskPlaceholder, "peer": map[string]any{"switch": map[string]any{"key": mask.MaskPlaceholder, "mac": "02:00:00:00:00:01"}}},
	}
	if !reflect.DeepEqual(tree, want) {
		t.Errorf("Tree = %v, want %v", tree, want)
	}
	for _, leaf := range []string{"mka cak", "static key", "static peer switch key"} {
		command := strings.Join(path, " ") + " " + leaf + " "
		if got := mask.RedactSetCommands("set " + command + "'0123abcd'"); strings.Contains(got, "0123abcd") {
			t.Errorf("the set commands show %s", got)
		}
		// The history shows the words of what a commit has changed.
		if got := mask.Words(strings.Fields(command + "0123abcd")); got[len(got)-1] != mask.MaskPlaceholder {
			t.Errorf("the history shows %v", got)
		}
	}
}

func TestLoginInProxyOptionsIsMasked(t *testing.T) {
	path := strings.Fields("service webproxy cache-peer hq options")
	const value, want = "no-query login=bob:hunter2 default", "no-query login=" + mask.MaskPlaceholder + " default"
	if got := mask.Value(path, value); got != want {
		t.Errorf("Value = %q", got)
	}
	if got := mask.Value(path, "no-query login=PASS"); got != "no-query login=PASS" {
		t.Errorf("without a password = %q", got)
	}
	if got := mask.RedactSetCommands("set " + strings.Join(path, " ") + " '" + value + "'"); strings.Contains(got, "hunter2") {
		t.Errorf("the set commands show %s", got)
	}
	if got := mask.Words(append(path, value)); got[len(got)-1] != want {
		t.Errorf("the history shows %v", got)
	}
}

func TestOpenSSHKeysAreMasked(t *testing.T) {
	config := map[string]any{"pki": map[string]any{"openssh": map[string]any{"user-ca": map[string]any{
		"private": map[string]any{"key": "b3BlbnNzaC1rZXk", "password-protected": map[string]any{}},
		"public":  map[string]any{"key": "AAAAB3NzaC1yc2E", "type": "ssh-rsa"},
	}}}}
	want := map[string]any{"pki": map[string]any{"openssh": map[string]any{"user-ca": map[string]any{
		"private": map[string]any{"key": mask.MaskPlaceholder, "password-protected": map[string]any{}},
		"public":  map[string]any{"key": mask.MaskPlaceholder, "type": "ssh-rsa"},
	}}}}
	if got := mask.Tree(config, nil); !reflect.DeepEqual(got, want) {
		t.Errorf("Tree = %v", got)
	}

	const path = "pki openssh user-ca private key"
	if got := mask.RedactSetCommands("set " + path + " 'b3BlbnNzaC1rZXk'"); strings.Contains(got, "b3Blb") {
		t.Errorf("RedactSetCommands = %q", got)
	}
	// The history compares the words of the settings.
	if got := mask.Words(append(strings.Fields(path), "b3BlbnNzaC1rZXk")); strings.Contains(got[len(got)-1], "b3Blb") {
		t.Errorf("Words = %v", got)
	}
}

func TestMonitoringAndSyncSecretsAreMasked(t *testing.T) {
	telegraf := "service monitoring telegraf "
	for path, value := range map[string]string{
		telegraf + "influxdb authentication token":                    "hunter2",
		telegraf + "splunk authentication token":                      "hunter2",
		telegraf + "loki authentication password":                     "hunter2",
		telegraf + "prometheus-client authentication password":        "hunter2",
		telegraf + "azure-data-explorer authentication client-secret": "hunter2",
		telegraf + "prometheus input switch password":                 "hunter2",
		telegraf + "prometheus input switch url":                      "http://bob:hunter2@192.0.2.1/metrics",
		telegraf + "loki url":                                         "http://bob:hunter2@192.0.2.1",
		telegraf + "influxdb url":                                     "http://bob:hunter2@192.0.2.1",
		"service config-sync secondary key":                           "hunter2",
		"system update-check url":                                     "https://bob:hunter2@192.0.2.1/version.json",
		"system proxy url":                                            "http://bob:hunter2@192.0.2.1",
		"service dns dynamic name home address web url":               "https://bob:hunter2@192.0.2.1/ip",
		"service dns forwarding zone-cache example.org source url":    "https://bob:hunter2@192.0.2.1/zone",
	} {
		words := strings.Fields(path)
		var tree any = value
		for i := len(words) - 1; i >= 0; i-- {
			tree = map[string]any{words[i]: tree}
		}
		if got := fmt.Sprint(mask.Tree(tree, nil)); strings.Contains(got, "hunter2") || !strings.Contains(got, mask.MaskPlaceholder) {
			t.Errorf("Tree = %s", got)
		}
		if got := mask.RedactSetCommands("set " + path + " '" + value + "'"); strings.Contains(got, "hunter2") {
			t.Errorf("RedactSetCommands = %s", got)
		}
		// The history compares the words of the settings.
		if got := mask.Words(append(words, value)); strings.Contains(got[len(got)-1], "hunter2") {
			t.Errorf("Words = %v", got)
		}
	}
	path := strings.Fields(telegraf + "loki url")
	if got := mask.Value(path, "http://192.0.2.1"); got != "http://192.0.2.1" {
		t.Errorf("a URL without a login = %s", got)
	}
}

func TestWirelessAndDialUpSecretsAreMasked(t *testing.T) {
	for command, masked := range map[string]bool{
		"interfaces wireless wlan0 security wpa password hunter2":                    true,
		"interfaces wireless wlan0 security wpa passphrase hunter2":                  true,
		"interfaces wireless wlan0 security wep key hunter2":                         true,
		"interfaces wireless wlan0 security wpa radius server 192.0.2.9 key hunter2": true,
		"interfaces sstpc sstpc0 authentication password hunter2":                    true,
		"interfaces wwan wwan0 authentication password hunter2":                      true,
		"interfaces ethernet eth0 eapol passphrase hunter2":                          true,
		"interfaces bonding bond0 eapol passphrase hunter2":                          true,
		// Like that of PPPoE, they tell connections apart.
		"interfaces wireless wlan0 security wpa username hunter2": false,
		"interfaces sstpc sstpc0 authentication username hunter2": false,
		"interfaces wwan wwan0 authentication username hunter2":   false,
		"interfaces wireless wlan0 ssid hunter2":                  false,
		"interfaces ethernet eth0 eapol certificate hunter2":      false,
	} {
		words := strings.Fields(command)
		path, leaf := words[:len(words)-2], words[len(words)-2]
		// Several WEP keys are a list.
		for _, value := range []any{"hunter2", []any{"hunter2", "hunter2"}} {
			if got := fmt.Sprint(mask.Tree(map[string]any{leaf: value}, path)); strings.Contains(got, "hunter2") == masked {
				t.Errorf("the tree shows %v for %s", got, command)
			}
		}
		if got := mask.RedactSetCommands("set " + strings.Join(words[:len(words)-1], " ") + " 'hunter2'"); strings.Contains(got, "hunter2") == masked {
			t.Errorf("the set commands show %s", got)
		}
		// The history shows the words of what a commit has changed.
		if got := mask.Words(words); (got[len(got)-1] == mask.MaskPlaceholder) != masked {
			t.Errorf("the history shows %v", got)
		}
	}
}

func TestAnswer(t *testing.T) {
	object := func(name string, value any) map[string]any { return map[string]any{name: value} }
	const masked = mask.MaskPlaceholder
	for _, test := range []struct {
		path       string
		tree, want any
	}{
		{"container name db environment TZ", object("value", "UTC"), object("value", "UTC")},
		{"container name db environment DB_PASSWORD", object("value", "pw1"), object("value", masked)},
		// VyOS has read another path, so nothing says where the values belong.
		{"container name db environment DB_PASSWORD --show-ignore-edit", object("value", "pw1"), object("value", masked)},
		{"container -x name db", object("a", []any{"b", object("c", "d")}), object("a", []any{masked, object("c", masked)})},
		// A name like that of its only setting: the client takes the setting for the whole answer.
		{"firewall group remote-group url", "https://bob:pw1@192.0.2.1/x", "https://" + masked + "@192.0.2.1/x"},
		{"system host-name", "r1", "r1"},
		{"", object("password", "pw1"), object("password", masked)},
	} {
		if got := mask.Answer(test.tree, strings.Fields(test.path)); !reflect.DeepEqual(got, test.want) {
			t.Errorf("Answer(%s) = %v, want %v", test.path, got, test.want)
		}
	}
}
