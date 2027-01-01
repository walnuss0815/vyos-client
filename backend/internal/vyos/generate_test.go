package vyos_test

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// VyOS commits after the command.
func noCheck(context.Context) error { return nil }

// VyOS commits after the command.
func TestGenerate_TakesTurnsWithCommits(t *testing.T) {
	s, c := newSlowVyOS(t, "2026.03")
	ctx := context.Background()
	committed := commit(ctx, c)
	s.waitFor(t, "/configure")
	generated := make(chan error, 1)
	go func() {
		// What the check reads must not wait for the end of its own turn.
		_, err := c.Generate(ctx, []string{"openvpn"}, func(ctx context.Context) error {
			_, err := c.Show(ctx, []string{"version"})
			return err
		})
		generated <- err
	}()
	s.neverYet(t, "/show")
	s.release("/configure")
	s.waitFor(t, "/show")
	s.neverYet(t, "/generate")
	s.release("/show")
	s.waitFor(t, "/generate")

	// On versions that crash, reads wait for it too.
	exists := make(chan error, 1)
	go func() { _, err := c.Exists(ctx, []string{"service"}); exists <- err }()
	s.neverYet(t, "/retrieve")
	s.release("/generate")
	s.release("/retrieve")
	if err := errors.Join(<-committed, <-generated, <-exists); err != nil {
		t.Fatal(err)
	}
}

func TestGenerate_NotIfTheCheckFails(t *testing.T) {
	fake := testutil.New("key")
	defer fake.Close()
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "key"})
	if err != nil {
		t.Fatal(err)
	}
	refused := errors.New("refused")
	if _, err := c.Generate(t.Context(), []string{"a"}, func(context.Context) error { return refused }); !errors.Is(err, refused) {
		t.Errorf("error = %v", err)
	}
	for _, request := range fake.Requests {
		if request.Endpoint == "/generate" {
			t.Error("VyOS got the command")
		}
	}
	// The next one gets its turn.
	if _, err := c.Generate(t.Context(), []string{"a"}, noCheck); err != nil {
		t.Error(err)
	}
}

func TestGenerate_ReturnsTheOutput(t *testing.T) {
	fake := testutil.New("key")
	defer fake.Close()
	fake.Generate = func(path string) string { return "output of " + path }
	c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "key"})
	if err != nil {
		t.Fatal(err)
	}
	if out, err := c.Generate(t.Context(), []string{"a", "b"}, noCheck); err != nil || out != "output of a b" {
		t.Errorf("Generate = %q, %v", out, err)
	}
}

// The output can have a private key in it.
func TestGenerate_ErrorsHaveNoOutput(t *testing.T) {
	for _, body := range []string{`{"success": false, "data": null, "error": "x SECRETKEY"}`, `{"data": SECRETKEY`, `{"success": true, "data": {"a": "SECRETKEY"}}`} {
		for _, status := range []int{http.StatusOK, http.StatusBadRequest, http.StatusInternalServerError} {
			router := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(status)
				_, _ = fmt.Fprint(w, body)
			}))
			c, err := vyos.New(vyos.Config{BaseURL: router.URL, APIKey: "key"})
			if err != nil {
				t.Fatal(err)
			}
			out, err := c.Generate(t.Context(), []string{"openvpn"}, noCheck)
			router.Close()
			if err == nil || out != "" || strings.Contains(err.Error(), "SECRETKEY") {
				t.Errorf("status %d, %s: %q, %v", status, body, out, err)
			}
		}
	}
}

const (
	templates = "/opt/vyatta/share/vyatta-op/templates/generate/"
	ovpnNode  = "file " + templates + "openvpn/client-config/interface/node.tag/ca/node.tag/certificate/node.tag/node.def"
	iosNode   = "file " + templates + "ipsec/profile/ios-remote-access/node.tag/remote/node.tag/node.def"
	winNode   = "file " + templates + "ipsec/profile/windows-remote-access/node.tag/remote/node.tag/node.def"
	ovpnFile  = "file /usr/libexec/vyos/op_mode/generate_ovpn_client_file.py"
)

func showFile(content string) string {
	return "########## FILE INFO ##########\nType:\t\tASCII text\n\n########## FILE DATA ##########\n" + content
}

func TestShowGenerateCommands(t *testing.T) {
	const run = "help: x\nrun: ${vyos_op_scripts_dir}/x.py\n"
	missing := func(command string) string {
		return "File or directory " + strings.TrimPrefix(command, "file ") + " not found.\n"
	}
	all := map[string]string{
		ovpnNode: showFile(run), iosNode: showFile(run), winNode: showFile(run),
		ovpnFile: showFile("<tls-crypt>\n{{ tls_key }}\n"),
	}
	for name, tc := range map[string]struct {
		change map[string]string
		want   vyos.GenerateCommands
		fails  bool
	}{
		"2026.11":                  {want: vyos.GenerateCommands{OpenVPNClient: true, OpenVPNClientTLSKey: true, IPsecProfileIOS: true, IPsecProfileWindows: true}},
		"2026.02":                  {change: map[string]string{ovpnFile: showFile("<key>\n")}, want: vyos.GenerateCommands{OpenVPNClient: true, IPsecProfileIOS: true, IPsecProfileWindows: true}},
		"no OpenVPN":               {change: map[string]string{ovpnNode: missing(ovpnNode), ovpnFile: missing(ovpnFile)}, want: vyos.GenerateCommands{IPsecProfileIOS: true, IPsecProfileWindows: true}},
		"only the script":          {change: map[string]string{ovpnNode: missing(ovpnNode)}, want: vyos.GenerateCommands{IPsecProfileIOS: true, IPsecProfileWindows: true}},
		"no IPsec":                 {change: map[string]string{iosNode: missing(iosNode), winNode: missing(winNode)}, want: vyos.GenerateCommands{OpenVPNClient: true, OpenVPNClientTLSKey: true}},
		"a node without a command": {change: map[string]string{winNode: showFile("help: x\n")}, want: vyos.GenerateCommands{OpenVPNClient: true, OpenVPNClientTLSKey: true, IPsecProfileIOS: true}},
		// Not the same as a missing one.
		"an unreadable file": {change: map[string]string{iosNode: ""}, fails: true},
	} {
		t.Run(name, func(t *testing.T) {
			fake := testutil.New("key")
			defer fake.Close()
			for _, outputs := range []map[string]string{all, tc.change} {
				for command, output := range outputs {
					fake.ShowOutputs[command] = output
				}
			}
			c, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "key"})
			if err != nil {
				t.Fatal(err)
			}
			got, err := c.ShowGenerateCommands(t.Context())
			if (err != nil) != tc.fails {
				t.Fatalf("error = %v", err)
			}
			if !tc.fails && *got != tc.want {
				t.Errorf("got %+v, want %+v", *got, tc.want)
			}
		})
	}
}
