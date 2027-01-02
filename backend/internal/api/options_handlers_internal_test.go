package api

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

var errNoAnswer = errors.New("no answer")

// optionsRouter answers after the given times, so that tests with synctest see
// exactly when it is asked.
type optionsRouter struct {
	mu       sync.Mutex
	version  string
	tree     vyos.OptionTree
	infoErr  error
	showErr  error
	showTime time.Duration
	infos    int
	shows    int

	vendorsErr  error
	vendorsTime time.Duration
	vendorShows int

	generate     *vyos.GenerateCommands
	generateErr  error
	generateTime time.Duration
	generates    int

	// scriptUnsafe is the answer of UpdateCheckIsSafe, inverted so that a router
	// without problems needs no field.
	scriptUnsafe bool
	scriptErr    error
	scriptReads  int
}

// testVendors has one entry, and is what a router without problems returns.
var testVendors = func() *vyos.Vendors {
	vendors, err := vyos.ParseVendors("OUI:B827EB*\n ID_OUI_FROM_DATABASE=Raspberry Pi Foundation\n")
	if err != nil {
		panic(err)
	}
	return vendors
}()

const pi = "b8:27:eb:00:00:01"

func (r *optionsRouter) Info(context.Context) (*vyos.InfoResponse, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.infos++
	return &vyos.InfoResponse{Version: r.version}, r.infoErr
}

func (r *optionsRouter) ShowOptions(ctx context.Context) (vyos.OptionTree, error) {
	r.mu.Lock()
	r.shows++
	tree, err, wait := r.tree, r.showErr, r.showTime
	r.mu.Unlock()
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-time.After(wait):
		return tree, err
	}
}

func (r *optionsRouter) ShowVendors(ctx context.Context) (*vyos.Vendors, error) {
	r.mu.Lock()
	r.vendorShows++
	err, wait := r.vendorsErr, r.vendorsTime
	r.mu.Unlock()
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-time.After(wait):
		if err != nil {
			return nil, err
		}
		return testVendors, nil
	}
}

func (r *optionsRouter) ShowGenerateCommands(ctx context.Context) (*vyos.GenerateCommands, error) {
	r.mu.Lock()
	r.generates++
	commands, err, wait := r.generate, r.generateErr, r.generateTime
	if commands == nil {
		commands = &vyos.GenerateCommands{}
	}
	r.mu.Unlock()
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-time.After(wait):
		return commands, err
	}
}

func (r *optionsRouter) UpdateCheckIsSafe(context.Context) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.scriptReads++
	return !r.scriptUnsafe && r.scriptErr == nil, r.scriptErr
}

func (r *optionsRouter) set(change func()) {
	r.mu.Lock()
	defer r.mu.Unlock()
	change()
}

func (r *optionsRouter) expect(t *testing.T, infos, shows int) {
	t.Helper()
	synctest.Wait()
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.infos != infos || r.shows != shows {
		t.Errorf("asked for the version %d times and for the options %d times, want %d and %d", r.infos, r.shows, infos, shows)
	}
}

type optionsTest struct {
	*optionsRouter
	server *Server
	log    *bytes.Buffer
	stop   func()
}

// startOptions runs the loading in a bubble, and stops it at the end. The
// bubble fails if anything goes on running.
func startOptions(t *testing.T, router *optionsRouter, test func(t *testing.T, o optionsTest)) {
	synctest.Test(t, func(t *testing.T) {
		ctx, stop := context.WithCancel(t.Context())
		defer stop()
		log := &bytes.Buffer{}
		options := NewRouterOptions(router, slog.New(slog.NewTextHandler(log, nil)))
		go options.Run(ctx)
		test(t, optionsTest{router, &Server{Options: options}, log, stop})
	})
}

func (o optionsTest) get(t *testing.T) string {
	t.Helper()
	rec := httptest.NewRecorder()
	o.server.handleConfigOptions(rec, httptest.NewRequestWithContext(t.Context(), "GET", "/api/config/options", nil))
	// Most tests don't care about it, and can't know whether it is there yet.
	const nothing = `,"generate":{"openvpnClient":false,"openvpnClientTlsKey":false,"ipsecProfileIos":false,"ipsecProfileWindows":false}`
	return strings.Replace(strings.TrimSpace(rec.Body.String()), nothing, "", 1)
}

func (o optionsTest) expectAnswer(t *testing.T, want string, after time.Duration) {
	t.Helper()
	start := time.Now()
	if got := o.get(t); got != want {
		t.Errorf("options = %s, want %s", got, want)
	}
	if took := time.Since(start); took != after {
		t.Errorf("answered after %v, want %v", took, after)
	}
}

func treeWith(name string) vyos.OptionTree { return vyos.OptionTree{name: vyos.OptionTree{}} }

const (
	oldOptions = `{"version":"2025.11","options":{"old":{}},"updateCheckSafe":true}`
	newOptions = `{"version":"2026.11","options":{"new":{}},"updateCheckSafe":true}`
)

func TestRouterOptions_LoadWithoutARequest(t *testing.T) {
	startOptions(t, &optionsRouter{version: "2025.11", tree: treeWith("old")}, func(t *testing.T, o optionsTest) {
		o.expect(t, 1, 1)
		o.expectAnswer(t, oldOptions, 0)
		o.expectAnswer(t, oldOptions, 0)
		time.Sleep(48 * time.Hour)
		o.expect(t, 1, 1)
	})
}

func TestRouterOptions_WaitForTheAPI(t *testing.T) {
	startOptions(t, &optionsRouter{version: "2025.11", tree: treeWith("old"), infoErr: errNoAnswer}, func(t *testing.T, o optionsTest) {
		o.expectAnswer(t, `{"version":"","options":null,"updateCheckSafe":false}`, 10*time.Second)
		time.Sleep(20 * time.Minute)
		o.expect(t, 20*12+2+1, 0)
		if lines := strings.Count(o.log.String(), "\n"); lines != 1 {
			t.Errorf("%d log entries: %s", lines, o.log)
		}
		o.set(func() { o.infoErr = nil })
		time.Sleep(5 * time.Second)
		o.expectAnswer(t, oldOptions, 0)
	})
}

func TestRouterOptions_TryAgainForAWhile(t *testing.T) {
	startOptions(t, &optionsRouter{version: "2025.11", showErr: errNoAnswer}, func(t *testing.T, o optionsTest) {
		o.expect(t, 1, 1)
		o.expectAnswer(t, `{"version":"2025.11","options":null,"updateCheckSafe":true}`, 0)
		time.Sleep(59 * time.Second)
		o.expect(t, 1, 1)
		time.Sleep(time.Second)
		o.expect(t, 2, 2)
		time.Sleep(48 * time.Hour)
		o.expect(t, 11, 11)
		if warnings := strings.Count(o.log.String(), "level=WARN"); warnings != 1 {
			t.Errorf("%d warnings: %s", warnings, o.log)
		}

		// Another version can have a list again.
		o.set(func() { o.version, o.tree, o.showErr = "2026.11", treeWith("new"), nil })
		o.server.Options.saw("2026.11")
		o.expectAnswer(t, newOptions, 0)
		o.expect(t, 12, 12)
	})
}

func TestRouterOptions_ALaterTryWorks(t *testing.T) {
	startOptions(t, &optionsRouter{version: "2025.11", tree: treeWith("old"), showErr: errNoAnswer}, func(t *testing.T, o optionsTest) {
		o.expect(t, 1, 1)
		o.set(func() { o.showErr = nil })
		time.Sleep(time.Minute)
		o.expect(t, 2, 2)
		o.expectAnswer(t, oldOptions, 0)
		time.Sleep(time.Hour)
		o.expect(t, 2, 2)
	})
}

func TestRouterOptions_RequestsWaitForTheFirstRead(t *testing.T) {
	startOptions(t, &optionsRouter{version: "2025.11", tree: treeWith("old"), showTime: 12 * time.Second}, func(t *testing.T, o optionsTest) {
		o.expectAnswer(t, `{"version":"2025.11","options":null,"updateCheckSafe":false}`, 10*time.Second)
		o.expectAnswer(t, oldOptions, 2*time.Second)
		o.expect(t, 1, 1)
	})
}

func TestRouterOptions_AnotherVersion(t *testing.T) {
	startOptions(t, &optionsRouter{version: "2025.11", tree: treeWith("old"), showTime: 2 * time.Second}, func(t *testing.T, o optionsTest) {
		o.expectAnswer(t, oldOptions, 2*time.Second)
		o.server.Options.saw("2025.11")
		o.expect(t, 1, 1)

		o.set(func() { o.version, o.tree = "2026.11", treeWith("new") })
		o.server.Options.saw("2026.11")
		o.server.Options.saw("2026.11")
		o.expectAnswer(t, newOptions, 2*time.Second)
		o.server.Options.saw("2026.11")
		time.Sleep(time.Hour)
		o.expect(t, 2, 2)
	})
}

func TestRouterOptions_AnotherVersionDuringARead(t *testing.T) {
	startOptions(t, &optionsRouter{version: "2025.11", tree: treeWith("old"), showTime: 4 * time.Second}, func(t *testing.T, o optionsTest) {
		o.expect(t, 1, 1)
		go func() {
			time.Sleep(time.Second)
			o.set(func() { o.version, o.tree = "2026.11", treeWith("new") })
			o.server.Options.saw("2026.11")
		}()
		// What was read for the old version is of no use.
		o.expectAnswer(t, newOptions, 8*time.Second)
		o.expect(t, 2, 2)
	})
}

// An answer from before an update can arrive after one from later.
func TestRouterOptions_ALateAnswerWithTheFormerVersion(t *testing.T) {
	startOptions(t, &optionsRouter{version: "2026.11", showErr: errNoAnswer}, func(t *testing.T, o optionsTest) {
		o.expect(t, 1, 1)
		o.server.Options.saw("2025.11")
		o.expect(t, 2, 2)
		o.expectAnswer(t, `{"version":"2026.11","options":null,"updateCheckSafe":true}`, 0)
	})
}

func TestRouterOptions_StopWithTheApp(t *testing.T) {
	for name, router := range map[string]*optionsRouter{
		"during a read":        {version: "2025.11", showTime: time.Hour},
		"without an API":       {infoErr: errNoAnswer},
		"between two attempts": {version: "2025.11", showErr: errNoAnswer},
		"when it is done":      {version: "2025.11", tree: treeWith("old")},
	} {
		t.Run(name, func(t *testing.T) {
			startOptions(t, router, func(t *testing.T, o optionsTest) {
				synctest.Wait()
				logged := o.log.String()
				o.stop()
				infos, shows := o.infos, o.shows
				time.Sleep(time.Hour)
				o.expect(t, infos, shows)
				if o.log.String() != logged {
					t.Errorf("logged after the end: %s", o.log)
				}
			})
		})
	}
}

// The pages wait for the options only, not for the list of vendors after them.
func TestRouterOptions_VendorsComeAfterTheOptions(t *testing.T) {
	router := &optionsRouter{version: "2025.11", tree: treeWith("old"), showTime: 2 * time.Second, vendorsTime: 30 * time.Second}
	startOptions(t, router, func(t *testing.T, o optionsTest) {
		o.expectAnswer(t, oldOptions, 2*time.Second)
		if got := o.server.Options.Vendor(pi); got != "" {
			t.Errorf("vendor before the list is read: %q", got)
		}
		time.Sleep(30 * time.Second)
		synctest.Wait()
		if got := o.server.Options.Vendor(pi); got != "Raspberry Pi Foundation" {
			t.Errorf("vendor = %q", got)
		}
		time.Sleep(48 * time.Hour)
		o.expect(t, 1, 1)
		if router.vendorShows != 1 {
			t.Errorf("read the vendors %d times", router.vendorShows)
		}
	})
}

func TestRouterOptions_VendorsFailOnce(t *testing.T) {
	router := &optionsRouter{version: "2025.11", tree: treeWith("old"), vendorsErr: errNoAnswer}
	startOptions(t, router, func(t *testing.T, o optionsTest) {
		o.expectAnswer(t, oldOptions, 0)
		time.Sleep(48 * time.Hour)
		// Only the vendors are read again, and not for ever.
		o.expect(t, 11, 1)
		if router.vendorShows != 11 || o.server.Options.Vendor(pi) != "" {
			t.Errorf("read the vendors %d times, vendor %q", router.vendorShows, o.server.Options.Vendor(pi))
		}
		if warnings := strings.Count(o.log.String(), "level=WARN"); warnings != 1 || !strings.Contains(o.log.String(), "no vendor") {
			t.Errorf("%d warnings: %s", warnings, o.log)
		}

		// Another version, with a list.
		router.set(func() { router.version, router.vendorsErr = "2026.11", nil })
		o.server.Options.saw("2026.11")
		o.expect(t, 12, 2)
		if got := o.server.Options.Vendor(pi); got != "Raspberry Pi Foundation" {
			t.Errorf("vendor = %q", got)
		}
	})
}

func TestRouterOptions_VendorsOfTheFormerVersionAreNotUsed(t *testing.T) {
	router := &optionsRouter{version: "2025.11", tree: treeWith("old"), vendorsTime: 4 * time.Second}
	startOptions(t, router, func(t *testing.T, o optionsTest) {
		time.Sleep(4 * time.Second)
		synctest.Wait()
		if got := o.server.Options.Vendor(pi); got == "" {
			t.Fatal("no vendor")
		}
		router.set(func() { router.version = "2026.11" })
		o.server.Options.saw("2026.11")
		if got := o.server.Options.Vendor(pi); got != "" {
			t.Errorf("vendor of the former version: %q", got)
		}
		time.Sleep(4 * time.Second)
		synctest.Wait()
		if got := o.server.Options.Vendor(pi); got == "" {
			t.Error("no vendor of the new version")
		}
	})
}

// What the router can generate comes after the options too, and is left out of
// the answer until it is known.
func TestRouterOptions_GenerateCommands(t *testing.T) {
	const withCommands = `{"version":"2025.11","options":{"old":{}},"generate":{"openvpnClient":true,"openvpnClientTlsKey":false,"ipsecProfileIos":true,"ipsecProfileWindows":false},"updateCheckSafe":true}`
	router := &optionsRouter{version: "2025.11", tree: treeWith("old"), generateTime: 4 * time.Second,
		generate: &vyos.GenerateCommands{OpenVPNClient: true, IPsecProfileIOS: true}}
	startOptions(t, router, func(t *testing.T, o optionsTest) {
		o.expectAnswer(t, oldOptions, 0)
		if got := o.server.Options.GenerateCommands(); got != (vyos.GenerateCommands{}) {
			t.Errorf("commands before they are known: %+v", got)
		}
		time.Sleep(4 * time.Second)
		synctest.Wait()
		o.expectAnswer(t, withCommands, 0)
		if got := o.server.Options.GenerateCommands(); got != *router.generate {
			t.Errorf("commands = %+v", got)
		}
		time.Sleep(48 * time.Hour)
		if router.generates != 1 {
			t.Errorf("read %d times", router.generates)
		}

		// Another version can have others.
		router.set(func() { router.version, router.tree = "2026.11", treeWith("new") })
		o.server.Options.saw("2026.11")
		o.expectAnswer(t, newOptions, 0)
	})
}

func TestRouterOptions_GenerateCommandsFail(t *testing.T) {
	router := &optionsRouter{version: "2025.11", tree: treeWith("old"), generateErr: errNoAnswer, generate: &vyos.GenerateCommands{OpenVPNClient: true}}
	startOptions(t, router, func(t *testing.T, o optionsTest) {
		time.Sleep(3*time.Minute + time.Second)
		o.expectAnswer(t, oldOptions, 0)
		if warnings := strings.Count(o.log.String(), "level=WARN"); warnings != 1 || !strings.Contains(o.log.String(), "files for VPN clients") {
			t.Errorf("%d warnings: %s", warnings, o.log)
		}
		router.set(func() { router.generateErr = nil })
		time.Sleep(time.Minute)
		if got := o.get(t); !strings.Contains(got, `"generate":{`) {
			t.Errorf("options = %s", got)
		}
		// Neither the options nor the vendors are read again.
		if router.shows != 1 || router.vendorShows != 1 || router.generates != 5 {
			t.Errorf("read the options %d, the vendors %d and the commands %d times", router.shows, router.vendorShows, router.generates)
		}
	})
}

// A router whose script runs text of the update file as a command, or whose
// script can't be read, is never reported as safe. The script is read once for
// each version of VyOS, and before the first answer.
func TestRouterOptions_UpdateCheckScript(t *testing.T) {
	router := &optionsRouter{version: "2026.02", tree: treeWith("old"), scriptUnsafe: true}
	startOptions(t, router, func(t *testing.T, o optionsTest) {
		o.expectAnswer(t, `{"version":"2026.02","options":{"old":{}},"updateCheckSafe":false}`, 0)
		time.Sleep(48 * time.Hour)
		if router.reads() != 1 {
			t.Errorf("read the script %d times", router.reads())
		}

		router.set(func() { router.version, router.scriptUnsafe = "2026.11", false })
		o.server.Options.saw("2026.11")
		synctest.Wait()
		o.expectAnswer(t, `{"version":"2026.11","options":{"old":{}},"updateCheckSafe":true}`, 0)
	})
}

func TestRouterOptions_UpdateCheckScriptFailsOnce(t *testing.T) {
	router := &optionsRouter{version: "2026.11", tree: treeWith("old"), scriptErr: errNoAnswer}
	startOptions(t, router, func(t *testing.T, o optionsTest) {
		o.expectAnswer(t, `{"version":"2026.11","options":{"old":{}},"updateCheckSafe":false}`, 0)
		time.Sleep(48 * time.Hour)
		// Read again, and not for ever.
		if router.reads() != 11 {
			t.Errorf("read the script %d times", router.reads())
		}
		if warnings := strings.Count(o.log.String(), "level=WARN"); warnings != 1 {
			t.Errorf("%d warnings: %s", warnings, o.log)
		}
	})
}

func (r *optionsRouter) reads() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.scriptReads
}
