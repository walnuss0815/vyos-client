package api_test

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/walnuss0815/vyos-client/backend/internal/api"
	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const (
	clientsPath    = "/api/interfaces/openvpn/vtun10/client-certificates"
	clientFilePath = "/api/interfaces/openvpn/vtun10/client-file"
	profilePath    = "/api/vpn/ipsec/profile"
	generateFiles  = "file /opt/vyatta/share/vyatta-op/templates/generate/"
)

type clientFileEnv struct {
	*testEnv
	logs *bytes.Buffer
	// commands has the generate commands that VyOS got.
	commands []string
	// output is what it prints.
	output string
	keys   map[string]pkiPair
}

// node returns a node of the configuration to change it.
func (e *clientFileEnv) node(path ...string) map[string]any {
	node := e.fakeVyOS.Config
	for _, name := range path {
		node = node[name].(map[string]any)
	}
	return node
}

// newClientFileEnv has an OpenVPN server, an IPsec connection and a CA with
// certificates for them. withTLSKeys is for versions of VyOS whose script knows
// tls-crypt and tls-auth.
func newClientFileEnv(t *testing.T, withTLSKeys bool) *clientFileEnv {
	t.Helper()
	root := newCA(t, "Root", 30)
	other := newCA(t, "Other", 30)
	below := func(ca pkiPair, kind pkigen.Kind, name string) pkiPair {
		issuer, err := pkigen.ParseIssuer(ca.Certificate, ca.PrivateKey, time.Now())
		if err != nil {
			t.Fatal(err)
		}
		certificate, key, err := pkigen.Generate(pkigen.Request{Kind: kind, CommonName: name, AltNames: []string{name}, Days: 10, KeyType: pkigen.ECP256}, issuer, time.Now())
		if err != nil {
			t.Fatal(err)
		}
		return pkiPair{certificate, key}
	}
	keys := map[string]pkiPair{
		"root": root, "vpn": below(root, pkigen.Server, "vpn.example.com"),
		"alice": below(root, pkigen.Client, "alice"), "bob": below(other, pkigen.Client, "bob"),
	}
	// These tests check the password often, which is slow at the usual cost.
	hash, err := bcrypt.GenerateFromPassword([]byte(backupPassword), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	base := newTestEnvWithVerifier(t, func(_ *vyos.Client, limiter *auth.LoginLimiter) auth.CredentialVerifier {
		return auth.NewStaticVerifier("admin", string(hash), limiter)
	})
	logs := &bytes.Buffer{}
	base.apiServer.Logger = slog.New(slog.NewTextHandler(logs, nil))
	base.fakeVyOS.Config["pki"] = map[string]any{"ca": map[string]any{"root": root.entry(nil)}, "certificate": map[string]any{
		"vpn": keys["vpn"].entry(nil), "alice": keys["alice"].entry(nil), "bob": keys["bob"].entry(nil),
		"gone": keys["alice"].entry(map[string]any{"revoke": map[string]any{}}),
		"x;id": keys["alice"].entry(nil),
		"acme": map[string]any{"acme": map[string]any{"email": "a@example.com"}},
	}}
	base.login(t)
	e := &clientFileEnv{testEnv: base, logs: logs, keys: keys}
	e.fakeVyOS.Config["interfaces"] = map[string]any{"openvpn": map[string]any{
		"vtun10": map[string]any{
			"mode":   "server",
			"server": map[string]any{"subnet": "10.8.0.0/24"},
			"tls":    map[string]any{"certificate": "vpn", "ca-certificate": "root"},
		},
		"vtun11": map[string]any{"mode": "client", "authentication": map[string]any{"password": "hunter2"}},
	}}
	e.fakeVyOS.Config["vpn"] = map[string]any{"ipsec": map[string]any{
		"ike-group": map[string]any{"ike": map[string]any{"proposal": map[string]any{
			"1": map[string]any{"encryption": "aes256gcm128", "hash": "sha256", "dh-group": "14"},
		}}},
		"remote-access": map[string]any{"connection": map[string]any{"staff": map[string]any{
			"ike-group": "ike", "esp-group": "esp",
			"authentication": map[string]any{"local-id": "vpn.example.com", "pre-shared-secret": "hunter2", "x509": map[string]any{"certificate": "vpn", "ca-certificate": "root"}},
		}}},
	}}

	const command = "########## FILE INFO ##########\n\n########## FILE DATA ##########\nhelp: x\nrun: x\n"
	for _, file := range []string{
		"openvpn/client-config/interface/node.tag/ca/node.tag/certificate/node.tag/node.def",
		"ipsec/profile/ios-remote-access/node.tag/remote/node.tag/node.def",
		"ipsec/profile/windows-remote-access/node.tag/remote/node.tag/node.def",
	} {
		e.fakeVyOS.ShowOutputs[generateFiles+file] = command
	}
	script := command
	if withTLSKeys {
		script += "<tls-crypt>\n"
	}
	e.fakeVyOS.ShowOutputs["file /usr/libexec/vyos/op_mode/generate_ovpn_client_file.py"] = script
	e.fakeVyOS.Generate = func(path string) string {
		e.commands = append(e.commands, path)
		return e.output
	}
	e.readOptions(t)
	return e
}

func (e *clientFileEnv) readOptions(t *testing.T) {
	t.Helper()
	e.apiServer.Options = api.NewRouterOptions(e.apiServer.VyOS, slog.New(slog.NewTextHandler(io.Discard, nil)))
	go e.apiServer.Options.Run(t.Context())
	for start := time.Now(); !strings.Contains(e.getBody(t, "/api/config/options"), `"generate"`); time.Sleep(5 * time.Millisecond) {
		if time.Since(start) > 5*time.Second {
			t.Fatal("the commands aren't known after 5 seconds")
		}
	}
}

// ovpn is what VyOS prints for a certificate.
func ovpn(client, ca pkiPair, more string) string {
	return "\n\nclient\nnobind\nremote x.x.x.x 1195\nremote-cert-tls server\nproto udp\n" +
		"\ncipher AES-256-GCM:AES-128-GCM\ndata-ciphers AES-256-GCM:AES-128-GCM\n\n" +
		"<ca>\n" + ca.Certificate + "\n</ca>\n<cert>\n" + client.Certificate + "\n</cert>\n\n<key>\n" + client.PrivateKey + "\n</key>\n" + more + "\n"
}

func clientFileBody(certificate, address, password string) map[string]string {
	return map[string]string{"certificate": certificate, "address": address, "password": password}
}

func (e *clientFileEnv) file(t *testing.T, path string, body any) (fileName, content string) {
	t.Helper()
	resp, answer := e.post(t, path, body)
	if resp.StatusCode != http.StatusOK || resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("status = %d, Cache-Control = %q: %s", resp.StatusCode, resp.Header.Get("Cache-Control"), answer)
	}
	var file struct{ FileName, Content string }
	if err := json.Unmarshal([]byte(answer), &file); err != nil {
		t.Fatal(err)
	}
	return file.FileName, file.Content
}

// refused expects an answer without a file and that VyOS got no command.
func (e *clientFileEnv) refused(t *testing.T, name, path string, body any, status int, want string) {
	t.Helper()
	before := len(e.commands)
	resp, answer := e.post(t, path, body)
	if resp.StatusCode != status || !strings.Contains(answer, want) || resp.Header.Get("Cache-Control") != "no-store" {
		t.Errorf("%s = %d %s, want %d with %q", name, resp.StatusCode, answer, status, want)
	}
	if len(e.commands) != before {
		t.Errorf("%s: VyOS got %q", name, e.commands[before:])
	}
}

func TestOpenVPNClientFile(t *testing.T) {
	e := newClientFileEnv(t, false)
	e.output = ovpn(e.keys["alice"], e.keys["root"], "")
	fileName, content := e.file(t, clientFilePath, clientFileBody("alice", "vpn.example.com", backupPassword))

	want := "client\nnobind\nremote vpn.example.com 1195\nremote-cert-tls server\nproto udp\n" +
		// OpenVPN doesn't start with several ciphers after "cipher".
		"\ndata-ciphers AES-256-GCM:AES-128-GCM\n\n<ca>\n"
	if fileName != "alice.ovpn" || !strings.HasPrefix(content, want) || !strings.HasSuffix(content, "\n</key>\n") {
		t.Errorf("%s: %s", fileName, content)
	}
	if !strings.Contains(content, e.keys["alice"].PrivateKey) {
		t.Error("the key is missing")
	}
	// The address isn't in the command.
	if want := []string{"openvpn client-config interface vtun10 ca root certificate alice"}; !slices.Equal(e.commands, want) {
		t.Errorf("commands = %q", e.commands)
	}
	if !strings.Contains(e.logs.String(), `level=WARN msg="OpenVPN client file downloaded" user=admin interface=vtun10 certificate=alice`) {
		t.Errorf("the download is not in the log: %s", e.logs)
	}
	for _, secret := range []string{e.keys["alice"].PrivateKey[:60], backupPassword} {
		if strings.Contains(e.logs.String(), secret) {
			t.Error("a secret is in the log")
		}
	}
	// An IPv6 address needs no brackets.
	if _, content = e.file(t, clientFilePath, clientFileBody("alice", "2001:db8::1", backupPassword)); !strings.Contains(content, "\nremote 2001:db8::1 1195\n") {
		t.Errorf("IPv6: %s", content)
	}
}

func TestOpenVPNClientFile_NeedsPassword(t *testing.T) {
	e := newClientFileEnv(t, true)
	e.output = ovpn(e.keys["alice"], e.keys["root"], "")
	for password, want := range map[string]int{"": http.StatusBadRequest, "wr0ng": http.StatusForbidden} {
		// The answer must not tell which certificates exist.
		for _, name := range []string{"alice", "missing", ""} {
			e.refused(t, name, clientFilePath, clientFileBody(name, "vpn.example.com", password), want, "assword")
			e.apiServer.Limiter.RecordSuccess("127.0.0.1")
		}
	}
	if strings.Contains(e.logs.String(), "downloaded") {
		t.Errorf("log: %s", e.logs)
	}
	e.client.Jar = nil
	if resp, _ := e.post(t, clientFilePath, clientFileBody("alice", "vpn.example.com", backupPassword)); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("without a session = %d, want 401", resp.StatusCode)
	}
}

// VyOS builds a shell line from the words of the command.
func TestClientFiles_NothingUncheckedGetsToACommand(t *testing.T) {
	e := newClientFileEnv(t, true)
	for _, address := range []string{"", " ", "a b", "a;id", "$(id)", "`id`", "a\nb", `a"b`, "-x", "a..b", "192.168.1", "fe80::1%eth0", "a/b", strings.Repeat("a.", 130) + "a"} {
		e.refused(t, address, clientFilePath, clientFileBody("alice", address, backupPassword), http.StatusBadRequest, "Enter the address")
		e.refused(t, address, profilePath, map[string]string{"connection": "staff", "system": "ios", "address": address}, http.StatusBadRequest, "Enter the address")
	}
	e.refused(t, "a name that exists", clientFilePath, clientFileBody("x;id", "a.example", backupPassword), http.StatusConflict, "characters")
	e.node("interfaces", "openvpn")["v;id"] = e.node("interfaces", "openvpn", "vtun10")
	e.refused(t, "an interface", "/api/interfaces/openvpn/v;id/client-file", clientFileBody("alice", "a.example", backupPassword), http.StatusConflict, "no such OpenVPN server")
	connections := e.node("vpn", "ipsec", "remote-access", "connection")
	connections["a;id"] = connections["staff"]
	e.refused(t, "a connection", profilePath, map[string]string{"connection": "a;id", "system": "ios", "address": "a.example"}, http.StatusConflict, "no such connection")
	e.node("pki", "ca")["ro;ot"] = e.node("pki", "ca")["root"]
	delete(e.node("pki", "ca"), "root")
	e.node("interfaces", "openvpn", "vtun10", "tls")["ca-certificate"] = "ro;ot"
	e.refused(t, "a CA", clientFilePath, clientFileBody("alice", "a.example", backupPassword), http.StatusConflict, "characters")
}

func TestOpenVPNClientFile_TLSKeys(t *testing.T) {
	for _, key := range []string{"crypt", "auth"} {
		e := newClientFileEnv(t, true)
		e.node("interfaces", "openvpn", "vtun10", "tls")[key+"-key"] = "shared"
		e.output = ovpn(e.keys["alice"], e.keys["root"], "<tls-"+key+">\nSHARED\n</tls-"+key+">\n")
		if _, content := e.file(t, clientFilePath, clientFileBody("alice", "a.example", backupPassword)); !strings.Contains(content, "\nSHARED\n") {
			t.Errorf("tls-%s: %s", key, content)
		}
		// A file without the key is of no use.
		e.output = ovpn(e.keys["alice"], e.keys["root"], "")
		resp, answer := e.post(t, clientFilePath, clientFileBody("alice", "a.example", backupPassword))
		if resp.StatusCode != http.StatusBadGateway {
			t.Errorf("without the tls-%s key = %d %s", key, resp.StatusCode, answer)
		}

		old := newClientFileEnv(t, false)
		old.node("interfaces", "openvpn", "vtun10", "tls")[key+"-key"] = "shared"
		old.refused(t, "older VyOS", clientFilePath, clientFileBody("alice", "a.example", backupPassword), http.StatusConflict, "leaves the tls-crypt or tls-auth key")
	}
}

func (e *clientFileEnv) clients(t *testing.T) (problem string, problems map[string]string) {
	t.Helper()
	var out struct {
		Problem      string
		Certificates []struct{ Name, Problem string }
	}
	if err := json.Unmarshal([]byte(e.getBody(t, clientsPath)), &out); err != nil {
		t.Fatal(err)
	}
	problems = map[string]string{}
	for _, certificate := range out.Certificates {
		problems[certificate.Name] = certificate.Problem
	}
	return out.Problem, problems
}

func TestOpenVPNClients(t *testing.T) {
	e := newClientFileEnv(t, true)
	expect := func(name string, want map[string]string) {
		t.Helper()
		problem, problems := e.clients(t)
		if problem != "" || len(problems) != len(want) {
			t.Errorf("%s: %q, %v", name, problem, problems)
		}
		for certificate, text := range want {
			got := problems[certificate]
			if (text == "") != (got == "") || !strings.Contains(got, text) {
				t.Errorf("%s: %s = %q, want %q", name, certificate, got, text)
			}
			if text != "" {
				e.refused(t, certificate, clientFilePath, clientFileBody(certificate, "a.example", backupPassword), http.StatusConflict, text)
			}
		}
	}
	want := map[string]string{
		"alice": "", "bob": "doesn't accept the CA", "vpn": "that of the server", "gone": "revoked", "acme": "ACME", "x;id": "characters",
	}
	expect("all clients", want)
	e.refused(t, "a missing certificate", clientFilePath, clientFileBody("missing", "a.example", backupPassword), http.StatusConflict, "no certificate with this name")

	settings := e.node("interfaces", "openvpn", "vtun10", "server")
	settings["reject-unconfigured-clients"] = map[string]any{}
	want["alice"] = "only accepts clients with settings of their own. Add some for alice."
	expect("only configured clients", want)
	settings["client"] = map[string]any{"alice": map[string]any{"disable": map[string]any{}}}
	want["alice"] = "disabled"
	expect("a disabled client", want)
	settings["client"] = map[string]any{"alice": map[string]any{"ip": "10.8.0.9"}}
	want["alice"] = ""
	expect("a configured client", want)

	if body := e.getBody(t, clientsPath); strings.Contains(body, e.keys["alice"].PrivateKey[:60]) {
		t.Error("a key is in the answer")
	}
}

func TestOpenVPNClients_ProblemsOfTheServer(t *testing.T) {
	for want, change := range map[string]func(e *clientFileEnv){
		"no such OpenVPN server": func(e *clientFileEnv) { delete(e.node("interfaces", "openvpn"), "vtun10") },
		"no such OpenVPN server on the router": func(e *clientFileEnv) {
			e.node("interfaces", "openvpn")["vtun10"] = e.node("interfaces", "openvpn", "vtun11")
		},
		"one-time codes": func(e *clientFileEnv) {
			e.node("interfaces", "openvpn", "vtun10", "server")["mfa"] = map[string]any{"totp": map[string]any{}}
		},
		"ACME":    func(e *clientFileEnv) { e.node("interfaces", "openvpn", "vtun10", "tls")["certificate"] = "acme" },
		"root CA": func(e *clientFileEnv) { delete(e.node("pki"), "ca") },
		"can't create this file": func(e *clientFileEnv) {
			e.fakeVyOS.Change(func() {
				e.fakeVyOS.ShowOutputs[generateFiles+"openvpn/client-config/interface/node.tag/ca/node.tag/certificate/node.tag/node.def"] =
					"File or directory /opt/vyatta/share/vyatta-op/templates/generate/openvpn/client-config/interface/node.tag/ca/node.tag/certificate/node.tag/node.def not found.\n"
			})
			e.readOptions(t)
		},
	} {
		e := newClientFileEnv(t, true)
		change(e)
		if problem, certificates := e.clients(t); !strings.Contains(problem, want) || len(certificates) > 0 {
			t.Errorf("problem = %q, want %q", problem, want)
		}
		e.refused(t, want, clientFilePath, clientFileBody("alice", "a.example", backupPassword), http.StatusConflict, want)
	}
}

// The output can have a key in it, whatever else is wrong with it.
func TestOpenVPNClientFile_UnexpectedOutput(t *testing.T) {
	e := newClientFileEnv(t, true)
	good := ovpn(e.keys["alice"], e.keys["root"], "")
	for name, output := range map[string]string{
		"nothing": "", "an error": `OpenVPN certificate "alice" does not exist!` + "\n",
		"no remote": strings.Replace(good, "remote x", "remoat x", 1), "two remotes": good + "remote a 1\n",
		"cut off": strings.Split(good, "</key>")[0],
	} {
		e.output = output
		resp, answer := e.post(t, clientFilePath, clientFileBody("alice", "a.example", backupPassword))
		if resp.StatusCode != http.StatusBadGateway || strings.Contains(answer, e.keys["alice"].PrivateKey[:60]) {
			t.Errorf("%s = %d %s", name, resp.StatusCode, answer)
		}
	}
	if text := e.logs.String(); strings.Contains(text, e.keys["alice"].PrivateKey[:60]) || strings.Contains(text, "downloaded") {
		t.Errorf("log: %s", text)
	}
}

func TestClientFiles_NotWhileAChangeWaitsForItsConfirmation(t *testing.T) {
	e := newClientFileEnv(t, true)
	e.fakeVyOS.Change(func() {
		e.fakeVyOS.KeepRevisions(testutil.Revision{Time: time.Now(), User: "root", Via: "cli", Config: e.fakeVyOS.Config})
	})
	e.output = ovpn(e.keys["alice"], e.keys["root"], "")
	body := clientFileBody("alice", "a.example", backupPassword)
	commit := func(name string) {
		t.Helper()
		ops := []map[string]any{{"op": "set", "path": []string{"system", "domain-name"}, "value": name}}
		if resp, answer := e.post(t, "/api/config/commit", map[string]any{"ops": ops, "confirmSeconds": 60}); resp.StatusCode != http.StatusOK {
			t.Fatalf("commit = %d %s", resp.StatusCode, answer)
		}
	}
	commit("a.example")
	e.refused(t, "OpenVPN", clientFilePath, body, http.StatusConflict, "waits for its confirmation")
	e.refused(t, "IPsec", profilePath, map[string]string{"connection": "staff", "system": "ios", "address": "a.example"}, http.StatusConflict, "waits for its confirmation")
	if resp, answer := e.post(t, "/api/config/commit/confirm", nil); resp.StatusCode != http.StatusNoContent {
		t.Fatalf("confirm = %d %s", resp.StatusCode, answer)
	}
	_, _ = e.file(t, clientFilePath, body)

	// The log still names the timer after VyOS has undone the change.
	commit("b.example")
	e.node("system")["domain-name"] = "a.example"
	_, _ = e.file(t, clientFilePath, body)
}

const (
	windowsProfile = "\n\n==== <snip> ====\nRemove-VpnConnection -Name \"VyOS IKEv2 VPN\" -Force -PassThru\n\n" +
		"Add-VpnConnection -Name \"VyOS IKEv2 VPN\" -ServerAddress \"vpn.example.com\" -TunnelType \"Ikev2\"\n" +
		"Set-VpnConnectionIPsecConfiguration -ConnectionName \"VyOS IKEv2 VPN\" -AuthenticationTransformConstants GCMAES256 -CipherTransformConstants GCMAES256 -EncryptionMethod GCMAES256 -IntegrityCheckMethod SHA256 -PfsGroup PFS2048 -DHGroup Group14 -PassThru -Force\n" +
		"==== </snip> ====\n\n"
	appleProfile = "\n\n==== <snip> ====\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n" +
		"<plist version=\"1.0\">\n<!-- a comment -->\n<string>vpn.example.com</string>\n" +
		"<key>ServerCertificateCommonName</key>\n<string>router</string>\n" +
		"<key>IKESecurityAssociationParameters</key>\n<dict>\n<!-- a comment -->\n<key>EncryptionAlgorithm</key>\n<string>AES-256-GCM</string>\n" +
		"<key>IntegrityAlgorithm</key>\n<string>SHA2-256</string>\n<key>DiffieHellmanGroup</key>\n<integer>14</integer>\n</dict>\n" +
		"<key>ChildSecurityAssociationParameters</key>\n<dict>\n<key>DiffieHellmanGroup</key>\n    <integer>14</integer>\n</dict>\n</plist>\n==== </snip> ====\n\nSave the XML from above to a new file.\n"
)

func TestIPsecProfile(t *testing.T) {
	e := newClientFileEnv(t, true)
	body := func(system string) map[string]string {
		return map[string]string{"connection": "staff", "system": system, "address": "vpn.example.com"}
	}
	e.output = appleProfile
	fileName, content := e.file(t, profilePath, body("ios"))
	if fileName != "staff.mobileconfig" || !strings.HasPrefix(content, "<!DOCTYPE") || !strings.HasSuffix(content, "</plist>\n") {
		t.Errorf("%s: %s", fileName, content)
	}
	e.output = windowsProfile
	fileName, content = e.file(t, profilePath, body("windows"))
	if fileName != "staff.ps1" || !strings.HasPrefix(content, "Remove-VpnConnection -Name \"VyOS IKEv2 VPN\" -Force -PassThru -ErrorAction SilentlyContinue\n\nAdd-VpnConnection") || !strings.HasSuffix(content, "-Force\n") {
		t.Errorf("%s: %s", fileName, content)
	}
	// Errors of the other commands have to show.
	if strings.Count(content, "ErrorAction") != 1 {
		t.Errorf("%s", content)
	}
	_, withoutRemove, _ := strings.Cut(windowsProfile, "-Force -PassThru\n\n")
	e.output = "==== <snip> ====\n" + withoutRemove
	if _, content = e.file(t, profilePath, body("windows")); !strings.HasPrefix(content, "Add-VpnConnection") || strings.Contains(content, "ErrorAction") {
		t.Errorf("without the first command: %s", content)
	}
	e.commands = e.commands[:2]
	want := []string{
		"ipsec profile ios-remote-access staff remote vpn.example.com",
		"ipsec profile windows-remote-access staff remote vpn.example.com",
	}
	if !slices.Equal(e.commands, want) {
		t.Errorf("commands = %q", e.commands)
	}
}

func TestIPsecProfile_LoginMethods(t *testing.T) {
	const id = "vpn.example.com"
	for name, tc := range map[string]struct {
		login        map[string]any
		ios, windows string
	}{
		"defaults":          {login: map[string]any{"local-id": id}},
		"passwords":         {login: map[string]any{"local-id": id, "server-mode": "x509", "client-mode": "eap-mschapv2"}},
		"RADIUS":            {login: map[string]any{"local-id": id, "client-mode": "eap-radius"}},
		"without a name":    {login: map[string]any{}, ios: "need the “Name of this router”. Enter one of these in the connection and commit that: vpn.example.com."},
		"certificates":      {login: map[string]any{"local-id": id, "client-mode": "eap-tls"}, ios: "uses eap-tls", windows: "uses eap-tls"},
		"only certificates": {login: map[string]any{"local-id": id, "client-mode": "x509"}, ios: "uses x509", windows: "uses x509"},
		"a shared secret":   {login: map[string]any{"local-id": id, "server-mode": "pre-shared-secret"}, ios: "pre-shared secret", windows: "pre-shared secret"},
	} {
		e := newClientFileEnv(t, true)
		tc.login["x509"] = map[string]any{"certificate": "vpn", "ca-certificate": "root"}
		e.node("vpn", "ipsec", "remote-access", "connection", "staff")["authentication"] = tc.login
		problems, addresses := e.profileInfo(t)
		if !slices.Equal(addresses, []string{id}) && tc.windows == "" {
			t.Errorf("%s: addresses = %v", name, addresses)
		}
		for system, want := range map[string]string{"ios": tc.ios, "windows": tc.windows} {
			if got := problems[system]; (got == "") != (want == "") || !strings.Contains(got, want) {
				t.Errorf("%s on %s: problem = %q, want %q", name, system, got, want)
			}
			body := map[string]string{"connection": "staff", "system": system, "address": "vpn.example.com"}
			if want != "" {
				e.refused(t, name+" on "+system, profilePath, body, http.StatusConflict, want)
				continue
			}
			e.output = map[string]string{"ios": appleProfile, "windows": windowsProfile}[system]
			_, _ = e.file(t, profilePath, body)
		}
	}
}

func TestIPsecProfile_SaysWhatToChange(t *testing.T) {
	question := "\n(1) Encryption AES-256, Integrity SHA2-256, DH group 14\n(2) Encryption AES-128, Integrity SHA2-256, DH group 14\n\n" +
		"Select one of the above IKE groups:  Traceback (most recent call last):\n  File \"x.py\", line 1, in <module>\nEOFError: EOF when reading a line\n"
	settings := func(old, new string) string { return strings.Replace(windowsProfile, old, new, 1) }
	for name, tc := range map[string]struct{ system, output, hash, want string }{
		"several for IKE":  {system: "ios", output: question, want: "several of the IKE group ike fit"},
		"several for ESP":  {system: "windows", output: strings.Replace(question, "IKE", "ESP", 1), want: "several of the ESP group esp fit"},
		"none for IKE":     {system: "ios", output: "None of the configured IKE proposals for \"staff\" are supported by the client!\n", want: "No proposal of the IKE group ike fits."},
		"none for ESP":     {system: "ios", output: "None of the configured ESP  proposals for \"staff\" are supported by the client!\n", want: "No proposal of the ESP group esp fits."},
		"PFS":              {system: "windows", output: "The PFS group configured for \"staff\" is not supported by the client!\n", want: "PFS group of the ESP group esp"},
		"bad XML":          {system: "ios", output: strings.Replace(appleProfile, "vpn.example.com", "A & B", 1), want: "can't read"},
		"an open element":  {system: "ios", output: strings.Replace(appleProfile, "</plist>", "", 1), want: "can't read"},
		"Windows with CBC": {system: "windows", output: settings("Constants GCMAES256 -C", "Constants AES256 -C"), want: "don't work"},
		"another for ESP":  {system: "windows", output: settings("Method GCMAES256", "Method GCMAES128"), want: "don't work"},
		"another ESP hash": {system: "windows", output: settings("SHA256", "SHA196"), want: "don't work"},
		"another IKE hash": {system: "windows", output: windowsProfile, hash: "sha1", want: "don't work"},
	} {
		e := newClientFileEnv(t, true)
		e.output = tc.output
		if tc.hash != "" {
			e.node("vpn", "ipsec", "ike-group", "ike", "proposal", "1")["hash"] = tc.hash
		}
		resp, answer := e.post(t, profilePath, map[string]string{"connection": "staff", "system": tc.system, "address": "vpn.example.com"})
		if resp.StatusCode != http.StatusConflict || !strings.Contains(answer, tc.want) {
			t.Errorf("%s = %d %s, want %q", name, resp.StatusCode, answer, tc.want)
		}
	}

	e := newClientFileEnv(t, true)
	e.output = "Traceback (most recent call last):\nKeyError: 'x509'\n"
	resp, answer := e.post(t, profilePath, map[string]string{"connection": "staff", "system": "ios", "address": "vpn.example.com"})
	if resp.StatusCode != http.StatusBadGateway || strings.Contains(answer, "KeyError") || !strings.Contains(e.logs.String(), "KeyError") {
		t.Errorf("a crash = %d %s, log: %s", resp.StatusCode, answer, e.logs)
	}
}

type proposals map[string]map[string]any

func proposal(cipher, hash, group string) map[string]any {
	p := map[string]any{"encryption": cipher, "hash": hash}
	if group != "" {
		p["dh-group"] = group
	}
	return p
}

// setGroups gives the connection these IKE proposals and this PFS.
func (e *clientFileEnv) setGroups(ike proposals, pfs string) {
	node := map[string]any{}
	for number, p := range ike {
		node[number] = p
	}
	e.node("vpn", "ipsec", "ike-group", "ike")["proposal"] = node
	esp := map[string]any{"proposal": map[string]any{"1": proposal("aes256gcm128", "sha256", "")}}
	if pfs != "" {
		esp["pfs"] = pfs
	}
	e.node("vpn", "ipsec")["esp-group"] = map[string]any{"esp": esp}
}

// VyOS writes the DH group of IKE for ESP too. Seen on 2026.02 and rolling, the
// router wants that of PFS, or that of its first IKE proposal.
func TestIPsecProfile_AppleGetsTheDHGroupOfESP(t *testing.T) {
	fits := proposal("aes256gcm128", "sha256", "14")
	for name, tc := range map[string]struct {
		ike       proposals
		pfs       string
		want, err string
	}{
		"its own group":           {ike: proposals{"1": fits}, pfs: "dh-group19", want: "19"},
		"the same group":          {ike: proposals{"1": fits}, pfs: "dh-group14", want: "14"},
		"enabled":                 {ike: proposals{"1": fits}, pfs: "enable", want: "14"},
		"enabled by default":      {ike: proposals{"1": fits}, want: "14"},
		"the first proposal":      {ike: proposals{"10": fits, "2": proposal("aes192", "sha256", "20")}, want: "20"},
		"the default group":       {ike: proposals{"10": fits, "2": proposal("aes192", "sha256", "")}, err: "wants DH group 2 for ESP"},
		"a group of old devices":  {ike: proposals{"1": fits}, pfs: "dh-group5", err: "wants DH group 5 for ESP"},
		"disabled, so it is idle": {ike: proposals{"1": fits}, pfs: "disable", want: "14"},
	} {
		e := newClientFileEnv(t, true)
		e.setGroups(tc.ike, tc.pfs)
		e.output = appleProfile
		body := map[string]string{"connection": "staff", "system": "ios", "address": "vpn.example.com"}
		if tc.err != "" {
			resp, answer := e.post(t, profilePath, body)
			if resp.StatusCode != http.StatusConflict || !strings.Contains(answer, tc.err) {
				t.Errorf("%s = %d %s, want %q", name, resp.StatusCode, answer, tc.err)
			}
			continue
		}
		_, content := e.file(t, profilePath, body)
		ike, esp, _ := strings.Cut(content, "ChildSecurityAssociationParameters")
		if !strings.Contains(ike, "<integer>14</integer>") || !strings.Contains(esp, "<integer>"+tc.want+"</integer>") {
			t.Errorf("%s: %s", name, content)
		}
	}
}

func TestIPsecProfile_WindowsFitsOneIKEProposal(t *testing.T) {
	sha1, sha256 := proposal("aes256gcm128", "sha1", "14"), proposal("aes256gcm128", "sha256", "14")
	for name, tc := range map[string]struct {
		ike proposals
		pfs string
		err string
	}{
		"the only one":                       {ike: proposals{"1": sha256}},
		"its own PFS group":                  {ike: proposals{"1": sha256}, pfs: "dh-group14"},
		"hash and group of different ones":   {ike: proposals{"1": sha1, "2": proposal("aes256gcm128", "sha256", "15")}, err: "don't work"},
		"another first one":                  {ike: proposals{"1": proposal("aes256gcm128", "sha512", "21"), "2": sha256}, err: "from the first IKE proposal"},
		"another first one with PFS by hand": {ike: proposals{"1": proposal("aes256gcm128", "sha512", "21"), "2": sha256}, pfs: "dh-group14"},
	} {
		e := newClientFileEnv(t, true)
		e.setGroups(tc.ike, tc.pfs)
		e.output = windowsProfile
		resp, answer := e.post(t, profilePath, map[string]string{"connection": "staff", "system": "windows", "address": "vpn.example.com"})
		if tc.err == "" && resp.StatusCode != http.StatusOK || tc.err != "" && (resp.StatusCode != http.StatusConflict || !strings.Contains(answer, tc.err)) {
			t.Errorf("%s = %d %s, want %q", name, resp.StatusCode, answer, tc.err)
		}
	}
}

// Such as a commit-confirm from the command line that runs longer than those of
// the app, or a log that has moved on.
func TestClientFiles_AnUnconfirmedChangeThatTheLogDoesntShow(t *testing.T) {
	body := clientFileBody("alice", "a.example", backupPassword)
	for name, log := range map[string]string{
		"no timer":   time.Now().Format(time.Stamp) + " vyos x[1]: a\n" + time.Now().Add(-time.Hour).Format(time.Stamp) + " vyos x[1]: b\n",
		"no history": time.Now().Format(time.Stamp) + " vyos x[1]: a\n",
	} {
		e := newClientFileEnv(t, true)
		e.output = ovpn(e.keys["alice"], e.keys["root"], "")
		e.fakeVyOS.Change(func() {
			e.fakeVyOS.KeepRevisions(testutil.Revision{Time: time.Now(), User: "root", Via: "cli", Config: e.fakeVyOS.Config})
			e.fakeVyOS.ShowFuncs["log tail 3000"] = func() string { return log }
		})
		_, _ = e.file(t, clientFilePath, body)
		e.fakeVyOS.Change(func() { e.fakeVyOS.Config["system"] = map[string]any{"domain-name": "unconfirmed"} })
		e.refused(t, name, clientFilePath, body, http.StatusConflict, "isn't in its history")
	}
}

// VyOS leaves the PRF out of both files, which then use that of the hash.
func TestIPsecProfile_PRF(t *testing.T) {
	with := func(p map[string]any, prf string) map[string]any {
		p["prf"] = prf
		return p
	}
	fits := func() map[string]any { return proposal("aes256gcm128", "sha256", "14") }
	for name, tc := range map[string]struct {
		ike proposals
		err string
	}{
		"none":                {ike: proposals{"10": fits()}},
		"that of the hash":    {ike: proposals{"10": with(fits(), "prfsha256")}},
		"another one":         {ike: proposals{"10": with(fits(), "prfsha384")}, err: "IKE proposal 10 has the PRF prfsha384"},
		"on another proposal": {ike: proposals{"10": fits(), "20": with(proposal("aes256gcm128", "sha512", "21"), "prfsha384")}},
		"on another group":    {ike: proposals{"10": fits(), "20": with(proposal("aes256gcm128", "sha256", "22"), "prfsha384")}},
	} {
		for system, output := range map[string]string{"ios": appleProfile, "windows": windowsProfile} {
			e := newClientFileEnv(t, true)
			e.setGroups(tc.ike, "")
			e.output = output
			body := map[string]string{"connection": "staff", "system": system, "address": "vpn.example.com"}
			if tc.err == "" {
				_, _ = e.file(t, profilePath, body)
				continue
			}
			resp, answer := e.post(t, profilePath, body)
			if resp.StatusCode != http.StatusConflict || !strings.Contains(answer, tc.err) || !strings.Contains(answer, "“From the hash” or prfsha256") {
				t.Errorf("%s on %s = %d %s, want %q", name, system, resp.StatusCode, answer, tc.err)
			}
		}
	}
}

func (e *clientFileEnv) profileInfo(t *testing.T) (problems map[string]string, windowsAddresses []string) {
	t.Helper()
	var info struct {
		Problems         map[string]string
		WindowsAddresses []string
	}
	if err := json.Unmarshal([]byte(e.getBody(t, profilePath+"/staff")), &info); err != nil {
		t.Fatal(err)
	}
	return info.Problems, info.WindowsAddresses
}

// strongSwan refused a router that called itself router.home with a certificate
// for another name.
func TestIPsecProfile_NamesInTheCertificate(t *testing.T) {
	ca := newCA(t, "Office", 30)
	office, err := pkigen.ParseIssuer(ca.Certificate, ca.PrivateKey, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	certificate := func(altNames ...string) map[string]any {
		cert, key, err := pkigen.Generate(pkigen.Request{
			Kind: pkigen.Server, CommonName: "router.example.com", AltNames: altNames, Days: 10, KeyType: pkigen.ECP256,
		}, office, time.Now())
		if err != nil {
			t.Fatal(err)
		}
		return pkiPair{cert, key}.entry(nil)
	}
	several := certificate("vpn.example.com", "192.0.2.1")
	for name, tc := range map[string]struct {
		certificate      map[string]any
		localID, address string
		ios, windows     string
	}{
		"both fit":              {certificate: several, localID: "vpn.example.com", address: "VPN.example.com"},
		"another name":          {certificate: several, localID: "router.home", address: "vpn.example.com", ios: "isn't for router.home, the “Name of this router”. Enter one of these in the connection and commit that: vpn.example.com, 192.0.2.1."},
		"another address":       {certificate: several, localID: "vpn.example.com", address: "router.home", windows: "at router.home, because its certificate is for other names. Use one of these as the address: vpn.example.com, router.example.com."},
		"only the common name":  {certificate: certificate(), localID: "router.example.com", address: "router.example.com", ios: "has no alternative names"},
		"an IP address":         {certificate: several, localID: "192.0.2.1", address: "192.0.2.1", windows: "only accepts an IP address that is a DNS name"},
		"an ACME certificate":   {certificate: map[string]any{"acme": map[string]any{"domain-name": []any{"a.example", "b.example"}}}, localID: "b.example", address: "b.example"},
		"another ACME name":     {certificate: map[string]any{"acme": map[string]any{"domain-name": "a.example"}}, localID: "b.example", address: "b.example", ios: "that: a.example.", windows: "address: a.example."},
		"no certificate at all": {certificate: map[string]any{}, localID: "a.example", address: "a.example", ios: "can't be read", windows: "can't be read"},
	} {
		e := newClientFileEnv(t, true)
		e.node("pki", "certificate")["vpn"] = tc.certificate
		e.node("vpn", "ipsec", "remote-access", "connection", "staff", "authentication")["local-id"] = tc.localID
		problems, _ := e.profileInfo(t)
		if got := problems["ios"]; (got == "") != (tc.ios == "") || !strings.Contains(got, tc.ios) {
			t.Errorf("%s: problem = %q, want %q", name, got, tc.ios)
		}
		for system, want := range map[string]string{"ios": tc.ios, "windows": tc.windows} {
			body := map[string]string{"connection": "staff", "system": system, "address": tc.address}
			if want != "" {
				e.refused(t, name+" on "+system, profilePath, body, http.StatusConflict, want)
				continue
			}
			e.output = map[string]string{"ios": appleProfile, "windows": windowsProfile}[system]
			_, content := e.file(t, profilePath, body)
			if system == "ios" && !strings.Contains(content, "<key>ServerCertificateCommonName</key>\n<string>"+tc.localID+"</string>") {
				t.Errorf("%s: %s", name, content)
			}
		}
	}
}

// VyOS puts the chosen CAs and those above them into the profile.
func TestIPsecProfile_CAOfTheRouter(t *testing.T) {
	now := time.Now()
	make := func(kind pkigen.Kind, name string, ca *pkiPair) pkiPair {
		var issuer *pkigen.Issuer
		if ca != nil {
			var err error
			if issuer, err = pkigen.ParseIssuer(ca.Certificate, ca.PrivateKey, now); err != nil {
				t.Fatal(err)
			}
		}
		request := pkigen.Request{Kind: kind, CommonName: name, Days: 20, KeyType: pkigen.ECP256}
		if kind == pkigen.Server {
			request.AltNames = []string{name}
		}
		certificate, key, err := pkigen.Generate(request, issuer, now)
		if err != nil {
			t.Fatal(err)
		}
		return pkiPair{certificate, key}
	}
	office := make(pkigen.CA, "Office", nil)
	sub := make(pkigen.CA, "Sub", &office)
	clients := make(pkigen.CA, "Clients", nil)
	vpn := make(pkigen.Server, "vpn.example.com", &office)
	belowSub := make(pkigen.Server, "vpn.example.com", &sub)
	self := make(pkigen.Server, "vpn.example.com", nil)
	all := map[string]any{"office": office.entry(nil), "sub": sub.entry(nil), "clients-ca": clients.entry(nil)}
	const missing = "Add that to the CA certificates of the connection and commit that: "
	for name, tc := range map[string]struct {
		certificate pkiPair
		cas         map[string]any
		chosen      any
		want        string
	}{
		"its CA":                      {certificate: vpn, cas: all, chosen: "office"},
		"its CA next to others":       {certificate: vpn, cas: all, chosen: []any{"clients-ca", "office"}},
		"another CA":                  {certificate: vpn, cas: all, chosen: "clients-ca", want: missing + "office."},
		"above the chosen one":        {certificate: vpn, cas: all, chosen: "sub"},
		"an intermediate CA":          {certificate: belowSub, cas: all, chosen: "sub"},
		"only what is above its CA":   {certificate: belowSub, cas: all, chosen: "office", want: missing + "sub."},
		"a CA that isn't here":        {certificate: vpn, cas: map[string]any{"clients-ca": clients.entry(nil)}, chosen: "clients-ca"},
		"self-signed":                 {certificate: self, cas: all, chosen: "clients-ca", want: "is self-signed"},
		"self-signed, and known here": {certificate: self, cas: map[string]any{"self": self.entry(nil)}, chosen: "self"},
	} {
		e := newClientFileEnv(t, true)
		e.node("pki")["ca"] = tc.cas
		e.node("pki", "certificate")["vpn"] = tc.certificate.entry(nil)
		e.node("vpn", "ipsec", "remote-access", "connection", "staff", "authentication", "x509")["ca-certificate"] = tc.chosen
		problems, _ := e.profileInfo(t)
		if got := problems["ios"]; (got == "") != (tc.want == "") || !strings.Contains(got, tc.want) || problems["windows"] != "" {
			t.Errorf("%s: problems = %q, want %q", name, problems, tc.want)
		}
		body := map[string]string{"connection": "staff", "system": "ios", "address": "vpn.example.com"}
		if tc.want != "" {
			e.refused(t, name, profilePath, body, http.StatusConflict, tc.want)
		} else {
			e.output = appleProfile
			_, _ = e.file(t, profilePath, body)
		}
		// Windows gets its CA by hand.
		e.output = windowsProfile
		body["system"] = "windows"
		_, _ = e.file(t, profilePath, body)
	}
}

// The advice and the suggestions are only addresses that the page accepts.
func TestIPsecProfile_AddressesForWindows(t *testing.T) {
	ca := newCA(t, "Office", 30)
	issuer, err := pkigen.ParseIssuer(ca.Certificate, ca.PrivateKey, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	const none = "no DNS name of the router"
	for name, tc := range map[string]struct {
		commonName string
		altNames   []string
		addresses  []string
		problem    string
		// refused is the advice for an address that doesn't fit.
		refused string
	}{
		"only a title":       {commonName: "My Router", addresses: []string{}, problem: none},
		"a title and an IP":  {commonName: "My Router", altNames: []string{"192.0.2.1"}, addresses: []string{}, problem: none},
		"a title and a name": {commonName: "My Router", altNames: []string{"vpn.example.com"}, addresses: []string{"vpn.example.com"}, refused: "as the address: vpn.example.com. Windows"},
		"an IP as the title": {commonName: "192.0.2.1", addresses: []string{"192.0.2.1"}, refused: "as the address: 192.0.2.1. Windows"},
		"only a wildcard":    {commonName: "My Router", altNames: []string{"*.example.com"}, addresses: []string{}, refused: "as the address: a name that fits *.example.com. Windows"},
		"both":               {commonName: "a.example", altNames: []string{"*.example.com"}, addresses: []string{"a.example"}, refused: "as the address: a.example, a name that fits *.example.com. Windows"},
	} {
		certificate, key, err := pkigen.Generate(pkigen.Request{
			Kind: pkigen.Server, CommonName: tc.commonName, AltNames: tc.altNames, Days: 10, KeyType: pkigen.ECP256,
		}, issuer, time.Now())
		if err != nil {
			t.Fatal(err)
		}
		e := newClientFileEnv(t, true)
		e.node("pki", "certificate")["vpn"] = pkiPair{certificate, key}.entry(nil)
		problems, addresses := e.profileInfo(t)
		if got := problems["windows"]; (got == "") != (tc.problem == "") || !strings.Contains(got, tc.problem) || !slices.Equal(addresses, tc.addresses) {
			t.Errorf("%s: %q, %q", name, got, addresses)
		}
		body := map[string]string{"connection": "staff", "system": "windows", "address": "other.example"}
		e.refused(t, name, profilePath, body, http.StatusConflict, tc.problem+tc.refused)
	}
}
