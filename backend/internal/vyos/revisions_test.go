package vyos_test

import (
	"bytes"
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
// would apply it.
func TestLoadRevision_DiscardsWhatVyOSRejects(t *testing.T) {
	fake := testutil.New("k")
	defer fake.Close()
	c, _ := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "k"})
	ctx := context.Background()

	var apiErr *vyos.APIError
	if err := c.LoadRevision(ctx, 7, 2); !errors.As(err, &apiErr) || !strings.Contains(apiErr.Message, "No such file") {
		t.Errorf("err = %v, want the one of the load", err)
	}
	requests := fake.Requests[len(fake.Requests)-2:]
	if !bytes.Contains(requests[0].Data, []byte(`"file":"/config/archive/config.boot.7.gz","confirm_time":2`)) {
		t.Errorf("load = %s", requests[0].Data)
	}
	if requests[1].Endpoint != "/configure" || !bytes.Contains(requests[1].Data, []byte(`"op":"discard"`)) {
		t.Errorf("last request = %s %s, want a discard", requests[1].Endpoint, requests[1].Data)
	}
}
