package vyos_test

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const conntrackFile = `########## FILE INFO ##########
Path:		/proc/83841/net/stat/nf_conntrack
Type:		ASCII text
Owner:		root:root

########## FILE DATA ##########
entries  clashres found new invalid
000000e3  00000000 000000d7 00000000 00000000
000000e3  00000000 00000062 00000000 00000000
`

func TestCountConnections(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	const path = "file /proc/net/stat/nf_conntrack"
	fake.ShowOutputs[path] = conntrackFile
	if got, err := c.CountConnections(context.Background()); err != nil || got != 227 {
		t.Errorf("got %d, %v, want 227", got, err)
	}
	for name, out := range map[string]string{
		"empty":         "",
		"no such file":  "File or directory /proc/net/stat/nf_conntrack not found.\n",
		"other columns": strings.Replace(conntrackFile, "entries", "found", 1),
		"no lines":      conntrackFile[:strings.Index(conntrackFile, "000000e3")],
		"directory":     "########## DIRECTORY LISTING ##########\nPath:\t /proc\ntotal 0\n",
	} {
		fake.ShowOutputs[path] = out
		if got, err := c.CountConnections(context.Background()); err == nil {
			t.Errorf("%s = %d, want an error", name, got)
		}
	}
}

func TestShowSSHHostKeys(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["ssh fingerprints"] = `SSH server public key fingerprints:

Type       Key Size  Fingerprint                                         Comment
-------  ----------  --------------------------------------------------  ---------
DSA            1024  SHA256:ExampleExampleExampleExampleExampleExample1  root@vyos
ED25519         256  SHA256:ExampleExampleExampleExampleExampleExample2  root@vyos
`
	got, err := c.ShowSSHHostKeys(context.Background())
	want := []vyos.SSHHostKey{
		{Type: "DSA", Bits: "1024", Fingerprint: "SHA256:ExampleExampleExampleExampleExampleExample1"},
		{Type: "ED25519", Bits: "256", Fingerprint: "SHA256:ExampleExampleExampleExampleExampleExample2"},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}
	fake.ShowOutputs["ssh fingerprints"] = "No SSH server public keys are found.\n"
	if got, err := c.ShowSSHHostKeys(context.Background()); err != nil || got == nil || len(got) != 0 {
		t.Errorf("without keys = %+v, %v, want an empty list", got, err)
	}
}

func TestShowSSHBlocked(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	for out, want := range map[string][]string{
		"No blocked attackers.\n": {},
		"Blocked attackers:\n192.0.2.7\n2001:db8::7\n198.51.100.0/24\n": {"192.0.2.7", "2001:db8::7", "198.51.100.0/24"},
	} {
		fake.ShowOutputs["ssh dynamic-protection"] = out
		if got, err := c.ShowSSHBlocked(context.Background()); err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%q = %v, %v, want %v", out, got, err, want)
		}
	}
	fake.ShowOutputs["ssh dynamic-protection"] = "Blocked attackers:\nsomething new\n"
	if got, err := c.ShowSSHBlocked(context.Background()); err == nil {
		t.Errorf("unknown = %v, want an error", got)
	}
}

func TestShowDynamicGroupMembers(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["firewall group"] = `Firewall Groups

Name    Type                         References            Members        Timeout    Expires
------  ---------------------------  --------------------  -------------  ---------  ---------
ADMINS  address_group                ipv4-input-filter-10  192.0.2.2
                                                           192.0.2.3
BLOCK   address_group(dynamic)       ipv4-input-filter-10  198.51.100.9   3600       3599
                                     ipv4-input-filter-20
                                                           198.51.100.10  3600       12
KNOWN   ipv6_address_group(dynamic)  N/D                   2001:db8::9    N/D        N/D
EMPTY   address_group(dynamic)       N/D                   N/D            N/D        N/D
`
	n := func(n int) *int { return &n }
	want := []vyos.DynamicGroupMember{
		{Group: "BLOCK", Address: "198.51.100.9", ExpiresSeconds: n(3599)},
		{Group: "BLOCK", Address: "198.51.100.10", ExpiresSeconds: n(12)},
		{Group: "KNOWN", Address: "2001:db8::9"},
	}
	if got, err := c.ShowDynamicGroupMembers(context.Background()); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}
	fake.ShowOutputs["firewall group"] = "\n"
	if got, err := c.ShowDynamicGroupMembers(context.Background()); err != nil || got == nil || len(got) != 0 {
		t.Errorf("without groups = %+v, %v, want an empty list", got, err)
	}
}

func TestSmallStates_NotConfiguredOrUnknown(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	ctx := context.Background()
	for path, test := range map[string]struct {
		show          func() (any, error)
		notConfigured string
	}{
		"ssh fingerprints":       {func() (any, error) { return c.ShowSSHHostKeys(ctx) }, "SSH server is not enabled.\n"},
		"ssh dynamic-protection": {func() (any, error) { return c.ShowSSHBlocked(ctx) }, "SSH server dynamic-protection is not enabled.\n"},
		"firewall group":         {func() (any, error) { return c.ShowDynamicGroupMembers(ctx) }, ""},
	} {
		if test.notConfigured != "" {
			fake.ShowOutputs[path] = test.notConfigured
			if _, err := test.show(); !errors.Is(err, vyos.ErrNotConfigured) {
				t.Errorf("%s: error = %v, want ErrNotConfigured", path, err)
			}
		}
		for _, text := range []string{"", "something new\n", "Name    Value\n------  -------\nx       y\n"} {
			if text == "" && path == "firewall group" {
				continue
			}
			fake.ShowOutputs[path] = text
			if got, err := test.show(); err == nil || errors.Is(err, vyos.ErrNotConfigured) {
				t.Errorf("%s: %q = %+v, %v, want another error", path, text, got, err)
			}
		}
	}
}
