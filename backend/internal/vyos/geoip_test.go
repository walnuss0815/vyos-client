package vyos_test

import (
	"context"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowGeoIPDatabase(t *testing.T) {
	const (
		newDir  = "/var/cache/vyos"
		oldDir  = "/usr/share/vyos-geoip"
		missing = "File or directory not found.\n"
	)
	list := func(dir, files string) string {
		return "########## DIRECTORY LISTING ##########\nPath:\t " + dir + "\ntotal 90M\n" + files
	}
	for name, test := range map[string]struct {
		newOut, oldOut string
		want           vyos.DownloadedFile
	}{
		"rolling": {
			list(newDir, "-rw-r--r-- 1 root 90M Dec 24 00:15 geoip-lookup.db\n"), list(oldDir, ""),
			vyos.DownloadedFile{Present: true, Modified: "Dec 24 00:15"},
		},
		"2025.11": {
			missing, list(oldDir, "-rw-r--r-- 1 root 3.7M Nov 11  2025 dbip-country-lite.csv.gz\n"),
			vyos.DownloadedFile{Present: true, Modified: "Nov 11 2025"},
		},
		"empty":     {list(newDir, "-rw-r--r-- 1 root 16K Dec 29 00:04 geoip-lookup.db\n"), list(oldDir, ""), vyos.DownloadedFile{}},
		"no file":   {missing, list(oldDir, ""), vyos.DownloadedFile{}},
		"no folder": {missing, missing, vyos.DownloadedFile{}},
	} {
		t.Run(name, func(t *testing.T) {
			fake := testutil.New("test-key")
			t.Cleanup(fake.Close)
			fake.ShowOutputs["file "+newDir] = test.newOut
			fake.ShowOutputs["file "+oldDir] = test.oldOut
			got, err := newTestClient(t, fake).ShowGeoIPDatabase(context.Background())
			if err != nil || *got != test.want {
				t.Errorf("got %+v, %v, want %+v", got, err, test.want)
			}
		})
	}

	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	fake.ShowOutputs["file "+newDir] = "something new\n"
	if got, err := newTestClient(t, fake).ShowGeoIPDatabase(context.Background()); err == nil {
		t.Errorf("unknown answer = %+v, want an error", got)
	}
}

func TestShowSuricataRules(t *testing.T) {
	const dir = "/var/lib/suricata/rules"
	for out, want := range map[string]vyos.DownloadedFile{
		"total 45M\n-rw-r--r-- 1 root  45M Dec 29 06:38 suricata.rules\n":                                                            {Present: true, Modified: "Dec 29 06:38"},
		"total 76K\n-rw-r--r-- 1 root 3.2K Dec 29 06:36 classification.config\n-rw-r--r-- 1 root  72K Dec 29 06:36 suricata.rules\n": {},
		"total 0\n": {},
	} {
		fake := testutil.New("test-key")
		t.Cleanup(fake.Close)
		fake.ShowOutputs["file "+dir] = "########## DIRECTORY LISTING ##########\nPath:\t " + dir + "\n" + out
		got, err := newTestClient(t, fake).ShowSuricataRules(context.Background())
		if err != nil || *got != want {
			t.Errorf("%q = %+v, %v, want %+v", out, got, err, want)
		}
	}
}
