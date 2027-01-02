package main

import (
	"context"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/configdiff"
	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// An update from the offered address to the first start of the new version.
func TestUpdateOfVyOS(t *testing.T) {
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return 0 })
	fake.RebootTakes = 0
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	file := func(path string) string {
		t.Helper()
		text, err := c.ShowTextFile(ctx, path)
		if err != nil {
			t.Fatal(err)
		}
		return text
	}
	diff := func(from, to string) int {
		t.Helper()
		lines, err := configdiff.Diff(from, to)
		if err != nil {
			t.Fatal(err)
		}
		return len(lines)
	}

	// What the app compares before an install.
	running, err := c.ShowConfig(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if saved, err := configdiff.Matches(file("/config/config.boot"), running); err != nil || !saved {
		t.Errorf("the example has unsaved changes: %v", err)
	}

	update, err := c.CheckSystemUpdate(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if out, err := c.AddSystemImage(ctx, update.URL); err != nil || !strings.Contains(out, "Signature is valid") {
		t.Fatalf("install = %q, %v", out, err)
	}
	images, err := c.ShowSystemImages(ctx)
	if err != nil || len(images) != 4 || images[0] != (vyos.SystemImage{Name: update.Offered, IsDefaultBoot: true}) {
		t.Fatalf("images = %+v, %v", images, err)
	}

	if _, err := c.Configure(ctx, []vyos.ConfigOp{{Op: vyos.OpSet, Path: []string{"system", "domain-name"}, Value: "new.example"}}, 0); err != nil {
		t.Fatal(err)
	}
	if err := c.ConfigFileSave(ctx, ""); err != nil {
		t.Fatal(err)
	}
	if got := diff(file(update.Offered+"://opt/vyatta/etc/config/config.boot"), file("/config/config.boot")); got != 2 {
		t.Errorf("%d differences since the install, want 2", got)
	}

	if err := c.Reboot(ctx, []string{"now"}); err != nil {
		t.Fatal(err)
	}
	if info, err := c.Info(ctx); err != nil || info.Version != update.Offered {
		t.Errorf("runs %+v, %v", info, err)
	}
	if uptime, err := c.ShowUptime(ctx); err != nil || !strings.HasPrefix(uptime.Uptime, "0h 0m ") {
		t.Errorf("uptime = %+v, %v", uptime, err)
	}
	directory, _, err := c.ShowFile(ctx, "/config")
	if err != nil {
		t.Fatal(err)
	}
	index := slices.IndexFunc(directory.Entries, func(e vyos.FileEntry) bool { return strings.HasSuffix(e.Name, ".pre-migration") })
	if index < 0 {
		t.Fatal("the migration has left nothing behind")
	}
	if got := diff(file("/config/"+directory.Entries[index].Name), file("/config/config.boot")); got != 5 {
		t.Errorf("the migration has changed %d lines, want 5", got)
	}
}
