package main

import (
	"encoding/json"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// seedRevisions gives the router a history. Each entry says what was different
// before that commit.
func seedRevisions(fake *testutil.FakeVyOS) {
	now := time.Now()
	commits := []struct {
		ago       time.Duration
		user, via string
		before    func(config map[string]any)
	}{
		{2*time.Hour + 13*time.Minute, "root", "vyos-http-api", func(config map[string]any) {
			delete(at(config, "nat", "static", "rule"), "10")
			at(config, "firewall", "ipv4", "input", "filter", "rule", "40")["action"] = "accept"
		}},
		{5 * time.Hour, "admin", "cli", func(config map[string]any) {
			at(config, "vpn", "ipsec", "authentication", "psk", "hamburg")["secret"] = "mock-former-secret"
		}},
		{27 * time.Hour, "root", "vyos-http-api", func(config map[string]any) {
			at(config, "service", "https")["listen-address"] = "192.168.1.1"
			at(config, "system")["time-zone"] = "UTC"
		}},
		// Only a comment.
		{50 * time.Hour, "admin", "cli", func(map[string]any) {}},
		{51 * time.Hour, "root", "init", nil},
	}

	config := fake.Config
	revisions := make([]testutil.Revision, 0, len(commits))
	for _, commit := range commits {
		revisions = append(revisions, testutil.Revision{
			Time: now.Add(-commit.ago), User: commit.user, Via: commit.via, Config: config,
		})
		if commit.before != nil {
			older := copyOf(config)
			commit.before(older)
			config = older
		}
	}
	fake.KeepRevisions(revisions...)
}

func copyOf(config map[string]any) map[string]any {
	c := map[string]any{}
	if err := json.Unmarshal([]byte(mustJSON(config)), &c); err != nil {
		panic(err)
	}
	return c
}

// at returns the node with this path, which must exist.
func at(config map[string]any, path ...string) map[string]any {
	for _, name := range path {
		config = config[name].(map[string]any)
	}
	return config
}
