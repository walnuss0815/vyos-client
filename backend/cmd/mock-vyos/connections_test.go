package main

import (
	"context"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// The examples have to be readable by the real client.
func TestConnections(t *testing.T) {
	var elapsed time.Duration
	fake, handler := testutil.NewHandler("test-key")
	seed(fake, "test-key", func() time.Duration { return elapsed })
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	c, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "test-key"})
	if err != nil {
		t.Fatalf("vyos.New: %v", err)
	}

	for _, elapsed = range []time.Duration{0, 200 * time.Second} {
		got, err := c.ShowNATTranslations(context.Background(), vyos.NATFilter{}, 200)
		if err != nil || len(got.Translations) != 14 || !got.ListsTraffic {
			t.Fatalf("translations = %+v, %v, want 14", got, err)
		}
		source, destination := 0, 0
		for _, translation := range got.Translations {
			if translation.TranslatedSource != "" {
				source++
			}
			if translation.TranslatedDestination != "" {
				destination++
			}
			if left := translation.ExpiresSeconds; left == nil || *left < 1 || translation.Sent == nil {
				t.Errorf("after %v: %+v has no time left or no traffic", elapsed, translation)
			}
		}
		if source != 11 || destination != 4 {
			t.Errorf("%d source and %d destination translations, want 11 and 4", source, destination)
		}
	}
}
