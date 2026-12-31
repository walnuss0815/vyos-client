package main

import (
	"context"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/configdiff"
	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// The examples have to be readable by the real client.
func TestRevisions(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	ctx := context.Background()

	revisions, err := c.ShowRevisions(ctx)
	if err != nil || len(revisions) != 5 {
		t.Fatalf("revisions = %+v, %v", revisions, err)
	}
	texts := make([]string, len(revisions))
	for i := range revisions {
		if texts[i], err = c.ShowRevision(ctx, i); err != nil {
			t.Fatal(err)
		}
	}
	for i, want := range []int{6, 2, 3, 0} {
		if lines, err := configdiff.Diff(texts[i+1], texts[i]); err != nil || len(lines) != want {
			t.Errorf("revision %d: %d differences, want %d: %v, %v", i, len(lines), want, lines, err)
		}
	}
	if _, err := c.LoadRevision(ctx, 2, 0, func(string, []vyos.Revision) error { return nil }); err != nil {
		t.Fatal(err)
	}
	if revisions, err := c.ShowRevisions(ctx); err != nil || len(revisions) != 6 {
		t.Errorf("a restore is not a new revision: %+v, %v", revisions, err)
	}
}

// A backup of the example can be restored without a difference.
func TestBackupOfTheExample(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}
	ctx := context.Background()

	backup, err := c.ShowRevision(ctx, 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.LoadRevision(ctx, 2, 0, func(string, []vyos.Revision) error { return nil }); err != nil {
		t.Fatal(err)
	}
	if _, err := c.ConfigFileLoad(ctx, backup, 0); err != nil {
		t.Fatal(err)
	}
	running, err := c.ShowConfig(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if same, err := configdiff.Matches(backup, running); err != nil || !same {
		t.Errorf("the restored configuration is another one: %v", err)
	}
	if _, err := c.ConfigFileLoad(ctx, backup[:len(backup)/2], 0); err == nil {
		t.Error("a cut off backup was loaded")
	}
}
