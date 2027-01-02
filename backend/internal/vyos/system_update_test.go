package vyos_test

import (
	"context"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestCheckSystemUpdate(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	const offered = "Current version: 2025.11\n\nUpdate available: 2026.12.24-0014-rolling\nUpdate URL: "
	for name, test := range map[string]struct {
		out  string
		want vyos.SystemUpdate
	}{
		"the same version": {
			"No available updates for your system \ncurrent version: 2025.11\nremote version: 2025.11\n",
			vyos.SystemUpdate{Installed: "2025.11", Offered: "2025.11"},
		},
		"another version": {
			offered + "https://example.com/vyos.iso\n",
			vyos.SystemUpdate{Installed: "2025.11", Offered: "2026.12.24-0014-rolling", URL: "https://example.com/vyos.iso"},
		},
		"with a password": {
			offered + "https://user:hunter2@example.com/vyos.iso\n",
			vyos.SystemUpdate{Installed: "2025.11", Offered: "2026.12.24-0014-rolling"},
		},
		"without an address": {
			offered + "None\n",
			vyos.SystemUpdate{Installed: "2025.11", Offered: "2026.12.24-0014-rolling"},
		},
	} {
		fake.ShowOutputs["system updates"] = test.out
		if got, err := c.CheckSystemUpdate(context.Background()); err != nil || !reflect.DeepEqual(*got, test.want) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, test.want)
		}
	}
}

// The errors say what is wrong, without the address and its password.
func TestCheckSystemUpdate_Errors(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	const address = "https://user:hunter2@example.com/version.json"
	check := func(name, want string) {
		t.Helper()
		_, err := c.CheckSystemUpdate(context.Background())
		if err == nil || !strings.Contains(err.Error(), want) || strings.Contains(err.Error(), "hunter2") {
			t.Errorf("%s: error = %v, want %q and no password", name, err, want)
		}
	}
	for out, want := range map[string]string{
		"Connecting error: HTTPSConnectionPool(host='example.com', port=443): Max retries exceeded with url: " + address + "\nUpdate not found\n": "could not reach",
		"Timeout error: " + address + "\nUpdate not found\n":                                   "could not reach",
		"HTTP Error: 404 Client Error: Not Found for url: " + address + "\nUpdate not found\n": "There is no file at the update address (HTTP error 404). Check the address, or try again later.",
		"HTTP Error: 500 Server Error: x for url: " + address + "\nUpdate not found\n":         "answered with the HTTP error 500.",
		"Update not found\n": "did not name a version",
		"Current version: 2025.11\n\nUpdate available: None\nUpdate URL: None\n": "did not name a version",
		"something new with " + address:                                          "unexpected answer",
	} {
		fake.ShowOutputs["system updates"] = out
		check(out, want)
	}
	fake.ShowErrors["system updates"] = "Traceback (most recent call last):\nJSONDecodeError: " + address
	check("traceback", "could not list the available updates")
	delete(fake.ShowErrors, "system updates")

	fake.ShowDelays["system updates"] = time.Second
	var err error
	if c, err = vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "test-key", Timeout: 50 * time.Millisecond}); err != nil {
		t.Fatal(err)
	}
	check("timeout", "did not answer in time")
}
