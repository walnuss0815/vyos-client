package api_test

import (
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/api"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestConfigOptions_NeedASession(t *testing.T) {
	e := newTestEnv(t)
	resp := e.doJSON(t, http.MethodGet, "/api/config/options", nil)
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("status = %d", resp.StatusCode)
	}
}

func TestConfigOptions_FollowTheVersionInTheSystemInfo(t *testing.T) {
	const node = `{'node_data': {'node_type': 'leaf'}}`
	file := func(name string) string {
		var filler strings.Builder
		for i := range 1000 {
			fmt.Fprintf(&filler, ", 'leaf%d': %s", i, node)
		}
		return "########## FILE INFO ##########\nType:\t\tPython script\n\n########## FILE DATA ##########\n" +
			"reference = {'node_data': {'node_type': 'other'}, '" + name + "': {'node_data': {'node_type': 'other'}" + filler.String() + "}}"
	}
	e := newTestEnv(t)
	var reads atomic.Int32
	e.fakeVyOS.ShowFuncs["file "+vyos.OptionsFile] = func() string {
		return file(fmt.Sprintf("read%d", reads.Add(1)))
	}
	e.apiServer.Options = api.NewRouterOptions(e.apiServer.VyOS, slog.New(slog.NewTextHandler(io.Discard, nil)))
	go e.apiServer.Options.Run(t.Context())
	e.login(t)
	expect := func(version, name string) {
		t.Helper()
		resp := e.doJSON(t, http.MethodGet, "/api/config/options", nil)
		defer func() { _ = resp.Body.Close() }()
		var out struct {
			Version string
			Options vyos.OptionTree
		}
		if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != http.StatusOK || out.Version != version || len(out.Options) != 1 || len(out.Options[name]) != 1000 {
			t.Errorf("status %d, version %q, %d options", resp.StatusCode, out.Version, len(out.Options[name]))
		}
	}

	expect("1.5-rolling", "read1")
	expect("1.5-rolling", "read1")
	e.fakeVyOS.Info = map[string]any{"version": "2026.11"}
	for range 3 {
		_ = e.doJSON(t, http.MethodGet, "/api/system/info", nil).Body.Close()
	}
	expect("2026.11", "read2")
	if reads.Load() != 2 {
		t.Errorf("read %d times", reads.Load())
	}
}
