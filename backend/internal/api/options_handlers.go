package api

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const (
	// optionsAPIRetry is for the time until the API of VyOS answers, which
	// starts after the containers do.
	optionsAPIRetry = 5 * time.Second
	// optionsFileRetry is for when the API answers, but without a usable list.
	optionsFileRetry      = time.Minute
	maxOptionsFileRetries = 10
	// maxOptionsWait is how long a request waits for the first attempt.
	maxOptionsWait = 10 * time.Second
)

// optionsSource is what RouterOptions needs of *vyos.Client.
type optionsSource interface {
	Info(ctx context.Context) (*vyos.InfoResponse, error)
	ShowOptions(ctx context.Context) (vyos.OptionTree, error)
	ShowVendors(ctx context.Context) (*vyos.Vendors, error)
	ShowGenerateCommands(ctx context.Context) (*vyos.GenerateCommands, error)
	UpdateCheckIsSafe(ctx context.Context) (bool, error)
}

// versionOptions are the options of one version of VyOS.
type versionOptions struct {
	version string
	// tree is an OptionTree as JSON, or nil. RouterOptions.mu guards it.
	tree json.RawMessage
	// vendors is nil until they are read, guarded by RouterOptions.mu too.
	vendors *vyos.Vendors
	// generate is nil until it is read, guarded by RouterOptions.mu too.
	generate *vyos.GenerateCommands
	// updateCheckSafe is nil until the script of the update check is read,
	// guarded by RouterOptions.mu too.
	updateCheckSafe *bool
	// vendorsWarned, generateWarned and updateCheckWarned are only for Run.
	vendorsWarned, generateWarned, updateCheckWarned bool
	// tried is closed after the first attempt to read the tree.
	tried chan struct{}
	// replaced is closed when the router has another version.
	replaced chan struct{}
}

func newVersionOptions(version string) *versionOptions {
	return &versionOptions{version: version, tried: make(chan struct{}), replaced: make(chan struct{})}
}

// RouterOptions keeps the configuration options of the router, what it can
// generate and the list of vendors of devices in memory. Its methods are safe for
// concurrent use.
type RouterOptions struct {
	router optionsSource
	logger *slog.Logger

	mu      sync.Mutex
	current *versionOptions
}

// NewRouterOptions knows no options until Run has read them.
func NewRouterOptions(router optionsSource, logger *slog.Logger) *RouterOptions {
	return &RouterOptions{router: router, logger: logger, current: newVersionOptions("")}
}

// Run reads the options and then the rest as soon as VyOS answers, and again
// when saw gets another version, until ctx is done.
func (o *RouterOptions) Run(ctx context.Context) {
	waiting := false
	var last *versionOptions
	failures := 0
	for ctx.Err() == nil {
		// Asked for before the file, so that an update in between is noticed.
		info, err := o.router.Info(ctx)
		if err != nil {
			if !waiting && ctx.Err() == nil {
				o.logger.Info("waiting for VyOS to read its configuration options", "reason", err)
			}
			waiting = true
			o.wait(ctx, o.now(), optionsAPIRetry)
			continue
		}
		waiting = false
		current := o.saw(info.Version)
		if current != last {
			last, failures = current, 0
		}

		if !o.hasTree(current) {
			tree, err := o.router.ShowOptions(ctx)
			if ctx.Err() != nil {
				return
			}
			var encoded json.RawMessage
			if err == nil {
				encoded, err = json.Marshal(tree)
			}
			o.mu.Lock()
			current.tree = encoded
			o.mu.Unlock()
			if err == nil {
				o.logger.Info("read the configuration options of VyOS", "version", info.Version, "options", tree.Len())
			} else if failures == 0 {
				o.logger.Warn("can't read the configuration options of VyOS, so the app doesn't know which ones this version lacks",
					"version", info.Version, "error", err)
			}
		}
		// Before the pages are answered: without it, they would show the warning.
		if !o.hasUpdateCheck(current) {
			safe, err := o.router.UpdateCheckIsSafe(ctx)
			if ctx.Err() != nil {
				return
			}
			if err == nil {
				o.mu.Lock()
				current.updateCheckSafe = &safe
				o.mu.Unlock()
			} else if !current.updateCheckWarned {
				current.updateCheckWarned = true
				o.logger.Warn("can't read the script of the update check of VyOS, so the app warns about its automatic check",
					"version", info.Version, "error", err)
			}
		}
		if failures == 0 {
			close(current.tried)
		}
		// After the options, which the pages wait for.
		if o.generateCommands(current) == nil {
			commands, err := o.router.ShowGenerateCommands(ctx)
			if ctx.Err() != nil {
				return
			}
			if err == nil {
				o.mu.Lock()
				current.generate = commands
				o.mu.Unlock()
			} else if !current.generateWarned {
				current.generateWarned = true
				o.logger.Warn("can't tell if VyOS can create files for VPN clients, so the app doesn't offer them", "version", info.Version, "error", err)
			}
		}
		// At last, because the list is large.
		if !o.hasVendors(current) {
			vendors, err := o.router.ShowVendors(ctx)
			if ctx.Err() != nil {
				return
			}
			o.mu.Lock()
			current.vendors = vendors
			o.mu.Unlock()
			if err == nil {
				o.logger.Info("read the list of vendors of VyOS", "version", info.Version, "vendors", vendors.Len())
			} else if !current.vendorsWarned {
				current.vendorsWarned = true
				o.logger.Warn("can't read the list of vendors of VyOS, so devices show no vendor", "version", info.Version, "error", err)
			}
		}
		if o.hasTree(current) && o.hasVendors(current) && o.generateCommands(current) != nil && o.hasUpdateCheck(current) {
			o.wait(ctx, current, 0)
			continue
		}
		failures++
		if failures <= maxOptionsFileRetries {
			o.wait(ctx, current, optionsFileRetry)
		} else {
			o.wait(ctx, current, 0)
		}
	}
}

// wait returns when the router has another version than current, or after d
// unless that is 0.
func (o *RouterOptions) wait(ctx context.Context, current *versionOptions, d time.Duration) {
	var timeout <-chan time.Time
	if d > 0 {
		timeout = time.After(d)
	}
	select {
	case <-ctx.Done():
	case <-current.replaced:
	case <-timeout:
	}
}

func (o *RouterOptions) hasTree(v *versionOptions) bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	return v.tree != nil
}

func (o *RouterOptions) hasVendors(v *versionOptions) bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	return v.vendors != nil
}

func (o *RouterOptions) generateCommands(v *versionOptions) *vyos.GenerateCommands {
	o.mu.Lock()
	defer o.mu.Unlock()
	return v.generate
}

// GenerateCommands says what the router can generate. That is nothing as long as
// it isn't known.
func (o *RouterOptions) GenerateCommands() vyos.GenerateCommands {
	if o == nil {
		return vyos.GenerateCommands{}
	}
	if commands := o.generateCommands(o.now()); commands != nil {
		return *commands
	}
	return vyos.GenerateCommands{}
}

func (o *RouterOptions) hasUpdateCheck(v *versionOptions) bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	return v.updateCheckSafe != nil
}

// Vendor is that of a MAC address, see vyos.Vendors.Lookup. It never waits, and
// is empty as long as the list isn't read, or if the router has none.
func (o *RouterOptions) Vendor(mac string) string {
	if o == nil {
		return ""
	}
	o.mu.Lock()
	vendors := o.current.vendors
	o.mu.Unlock()
	return vendors.Lookup(mac)
}

func (o *RouterOptions) now() *versionOptions {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.current
}

// saw takes the version from an answer of VyOS. If it is another one, the
// options of the former version aren't used anymore, and Run reads the new ones.
func (o *RouterOptions) saw(version string) *versionOptions {
	o.mu.Lock()
	defer o.mu.Unlock()
	if version != o.current.version {
		close(o.current.replaced)
		o.current = newVersionOptions(version)
	}
	return o.current
}

// get waits for the first attempt to read the options, but not longer than ctx.
func (o *RouterOptions) get(ctx context.Context) configOptionsResponse {
	for {
		current := o.now()
		select {
		case <-current.replaced:
			continue
		case <-current.tried:
		case <-ctx.Done():
		}
		o.mu.Lock()
		defer o.mu.Unlock()
		return configOptionsResponse{
			Version: current.version, Options: current.tree, Generate: current.generate,
			UpdateCheckSafe: current.updateCheckSafe != nil && *current.updateCheckSafe,
		}
	}
}

type configOptionsResponse struct {
	// Version is that of VyOS, or empty if it isn't known yet.
	Version string `json:"version"`
	// Options is a vyos.OptionTree, or null if VyOS has no usable list.
	Options json.RawMessage `json:"options"`
	// Generate is missing as long as it isn't known.
	Generate *vyos.GenerateCommands `json:"generate,omitempty"`
	// UpdateCheckSafe is true only if the script of the automatic update check
	// is read and doesn't run text of the update file as a command.
	UpdateCheckSafe bool `json:"updateCheckSafe"`
}

// handleConfigOptions answers from memory. It never makes the app read the
// list, see RouterOptions.
func (s *Server) handleConfigOptions(w http.ResponseWriter, r *http.Request) {
	var response configOptionsResponse
	if s.Options != nil {
		ctx, cancel := context.WithTimeout(r.Context(), maxOptionsWait)
		defer cancel()
		response = s.Options.get(ctx)
	}
	writeJSON(w, http.StatusOK, response)
}
