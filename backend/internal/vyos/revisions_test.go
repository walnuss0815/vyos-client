package vyos_test

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowRevisions(t *testing.T) {
	fake := testutil.New("k")
	defer fake.Close()
	c, _ := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "k"})
	ctx := context.Background()

	fake.ShowOutputs["system commit"] = ` 0  2026-12-26 22:16:05  by root  via vyos-http-api
 1  2026-12-26 22:15:25  by vyos  via cli
    a comment by root  via cli
 2  2026-12-26 22:15:14  by root  via init
`
	want := []vyos.Revision{
		{Number: 0, Time: "2026-12-26 22:16:05", User: "root", Via: "vyos-http-api"},
		{Number: 1, Time: "2026-12-26 22:15:25", User: "vyos", Via: "cli"},
		{Number: 2, Time: "2026-12-26 22:15:14", User: "root", Via: "init"},
	}
	if got, err := c.ShowRevisions(ctx); err != nil || !slices.Equal(got, want) {
		t.Errorf("got %+v, %v", got, err)
	}

	fake.Config["system"] = map[string]any{"config-management": map[string]any{"commit-revisions": "2"}}
	if got, err := c.ShowRevisions(ctx); err != nil || !slices.Equal(got, want[:2]) {
		t.Errorf("after the limit was lowered: got %+v, %v", got, err)
	}

	fake.ShowOutputs["system commit"] = "commit-revisions is not configured;\ncommit log is empty or stale:\n\n0  2026-12-26 22:16:05  by root  via cli\n"
	if got, err := c.ShowRevisions(ctx); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("without commit-revisions: got %+v, %v", got, err)
	}
}

func TestShowRevision(t *testing.T) {
	fake := testutil.New("k")
	defer fake.Close()
	c, _ := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "k"})
	ctx := context.Background()

	config := testutil.ConfigText(map[string]any{"system": map[string]any{"host-name": "a"}})
	fake.ShowOutputs["system commit file 3"] = config
	if got, err := c.ShowRevision(ctx, 3); err != nil || got != config {
		t.Errorf("got %q, %v", got, err)
	}

	// VyOS answers with a success to both.
	fake.ShowOutputs["system commit file 4"] = "Invalid revision number 4"
	fake.ShowOutputs["system commit file 5"] = "Traceback (most recent call last):\n  password hunter2"
	fake.ShowErrors["system commit file 6"] = "password hunter2"
	for _, number := range []int{4, 5, 6} {
		if got, err := c.ShowRevision(ctx, number); err == nil || got != "" || strings.Contains(err.Error(), "hunter2") {
			t.Errorf("revision %d: got %q, %v", number, got, err)
		}
	}
}

// VyOS keeps a rejected configuration in its session, where the next commit
// would apply it. If only the text is too large, VyOS can still read its file.
func TestLoadRevision_DiscardsWhatVyOSRejects(t *testing.T) {
	const discard = `{"op":"discard","path":["system"]}`
	const load = `{"op":"load","string":"system {\n}\n// vyos-config-version: 1","confirm_time":2}`
	const loadFile = `{"op":"load","file":"/config/archive/config.boot.1.gz","confirm_time":2}`
	for message, want := range map[string][]string{
		"invalid":                         {load, discard},
		"Part exceeded maximum size of 1": {load, discard, loadFile, discard},
	} {
		fake := testutil.New("k")
		defer fake.Close()
		c, _ := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "k"})
		fake.ShowOutputs["system commit"] = "0  2026-12-28 12:00:00  by root  via cli\n1  2026-12-28 11:00:00  by root  via cli\n"
		fake.ShowOutputs["system commit file 1"] = "system {\n}\n// vyos-config-version: 1"
		fake.LoadError = message

		var apiErr *vyos.APIError
		_, err := c.LoadRevision(context.Background(), 1, 2, func(string, []vyos.Revision) error { return nil })
		if !errors.As(err, &apiErr) || apiErr.Message != message {
			t.Errorf("err = %v, want %q", err, message)
		}
		var got []string
		for _, request := range fake.Requests {
			if request.Endpoint == "/config-file" || request.Endpoint == "/configure" {
				got = append(got, string(request.Data))
			}
		}
		if !slices.Equal(got, want) {
			t.Errorf("%s: requests = %q, want %q", message, got, want)
		}
	}
}

// Without the text or against the check, nothing may be loaded.
func TestLoadRevision_StopsBeforeTheLoad(t *testing.T) {
	refused := errors.New("refused")
	for name, tt := range map[string]struct {
		text  string
		check error
	}{
		"no such revision": {"Invalid revision number 1", nil},
		"refused":          {"// vyos-config-version: 1", refused},
	} {
		fake := testutil.New("k")
		defer fake.Close()
		c, _ := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "k"})
		fake.ShowOutputs["system commit"] = "0  2026-12-28 12:00:00  by root  via cli\n"
		fake.ShowOutputs["system commit file 1"] = tt.text
		var notLoaded *vyos.NotLoadedError
		_, err := c.LoadRevision(context.Background(), 1, 0, func(string, []vyos.Revision) error { return tt.check })
		if !errors.As(err, &notLoaded) || (tt.check != nil && !errors.Is(err, tt.check)) {
			t.Errorf("%s: err = %v, want a NotLoadedError", name, err)
		}
		for _, request := range fake.Requests {
			if request.Endpoint == "/config-file" {
				t.Errorf("%s: sent %s", name, request.Data)
			}
		}
	}
}
