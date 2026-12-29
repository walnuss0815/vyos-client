package vyos_test

import (
	"context"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowWebproxyLists(t *testing.T) {
	const dir = "/config/url-filtering/squidguard/db"
	const header = "########## DIRECTORY LISTING ##########\nPath:\t " + dir + "\ntotal 192K\n"
	const own = "drwxr-xr-x 2 proxy  100 Dec 29 08:14 local-block-default/\n"
	for name, test := range map[string]struct {
		out  string
		want vyos.WebproxyLists
	}{
		"downloaded": {
			header + "drwxr-xr-x 2 proxy  180 Dec 26 08:15 adult/\n-rw-r--r-- 1 proxy  19K Apr 17  2014 cc-by-sa-4-0.pdf\n" +
				"drwxr-xr-x 2 proxy  100 Dec 26 08:15 local/\n" + own + "drwxr-xr-x 2 proxy  100 Dec 26 08:15 malware/\n",
			vyos.WebproxyLists{Categories: []string{"adult", "malware"}, Modified: "Dec 26 08:15"},
		},
		"only own lists": {header + own, vyos.WebproxyLists{Categories: []string{}}},
		"no folder":      {"File or directory not found.\n", vyos.WebproxyLists{Categories: []string{}}},
	} {
		t.Run(name, func(t *testing.T) {
			fake := testutil.New("test-key")
			t.Cleanup(fake.Close)
			fake.ShowOutputs["file "+dir] = test.out
			got, err := newTestClient(t, fake).ShowWebproxyLists(context.Background())
			if err != nil || !reflect.DeepEqual(*got, test.want) {
				t.Errorf("got %+v, %v, want %+v", got, err, test.want)
			}
		})
	}

	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	fake.ShowOutputs["file "+dir] = "something new\n"
	if got, err := newTestClient(t, fake).ShowWebproxyLists(context.Background()); err == nil {
		t.Errorf("unknown answer = %+v, want an error", got)
	}
}
