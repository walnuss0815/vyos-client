package main

import (
	"path"
	"strings"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// installTakes is long enough to look at a page during an install.
const installTakes = 12 * time.Second

// seedImages makes the mock a router that was installed to a disk. It installs
// any address without downloading it, and its name decides what happens: with
// "unsigned" there is no signature, with "wrong-signature" the installer hangs
// until VyOS has run out of memory, and with "missing" the download fails.
// Otherwise, it works, and the version is in the name.
func seedImages(fake *testutil.FakeVyOS) {
	fake.RebootTakes = 15 * time.Second
	fake.Migrate = func(config map[string]any) {
		at(config, "service", "ssh", "dynamic-protection")["threshold"] = "30"
		delete(at(config, "service", "ssh", "dynamic-protection"), "allow-from")
		at(config, "vpn", "ipsec", "authentication", "psk", "hamburg")["secret"] = "mock-migrated-secret"
	}
	older := func() map[string]any {
		config := copyOf(fake.Config)
		at(config, "system")["host-name"] = "edge-router-old"
		return config
	}
	fake.KeepImages(installImage,
		testutil.Image{Name: "2026.11.28-0014-rolling"},
		testutil.Image{Name: "2026.09.14-0021-rolling", Saved: older()},
		testutil.Image{Name: "2025.11", Saved: older()},
	)
}

func installImage(url string) testutil.Install {
	file := path.Base(url)
	version := strings.TrimSuffix(strings.TrimSuffix(strings.TrimPrefix(file, "vyos-"), ".iso"), "-generic-amd64")
	switch {
	case strings.Contains(file, "missing"):
		return testutil.Install{Takes: time.Second, Error: "The image cannot be fetched from: " + url + " 404 Client Error: Not Found for url: " + url + "\n"}
	case strings.Contains(file, "wrong-signature"):
		return testutil.Install{Takes: 30 * time.Second, Dies: true, Floods: true}
	case strings.Contains(file, "unsigned"):
		return testutil.Install{Takes: installTakes, Name: version, Output: testutil.UnsignedOutput}
	}
	return testutil.Install{Takes: installTakes, Name: version, Output: testutil.SignedOutput}
}
