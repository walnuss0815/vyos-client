package testutil

import (
	"fmt"
	"maps"
	"net/http"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Revision is a configuration in the archive of the fake server.
type Revision struct {
	Time   time.Time
	User   string
	Via    string
	Config map[string]any
	// version is that of VyOS, if it keeps images.
	version string
}

// KeepRevisions makes the fake server archive every commit from now on, on
// top of the given revisions (newest first), and undo a commit-confirm that
// isn't confirmed in time. The newest one must be the current configuration.
func (f *FakeVyOS) KeepRevisions(revisions ...Revision) {
	for i := range revisions {
		revisions[i].Config = deepCopyMap(revisions[i].Config)
	}
	f.revisions = revisions
}

// Change runs change while no request reads the fake server, for tests in which
// something still reads it in the background.
func (f *FakeVyOS) Change(change func()) {
	f.mu.Lock()
	defer f.mu.Unlock()
	change()
}

// checkConfirm answers like VyOS if a commit-confirm is already pending.
// Callers of this and the functions below must hold f.mu.
func (f *FakeVyOS) checkConfirm(w http.ResponseWriter, confirmTime int) bool {
	if f.revisions != nil && f.PendingConfirm && confirmTime > 0 {
		writeError(w, 400, "Another confirm is pending\n")
		return false
	}
	return true
}

// commit answers a request that has changed the former configuration into the
// current one. It archives it, or starts the timer of a commit-confirm.
func (f *FakeVyOS) commit(w http.ResponseWriter, former map[string]any, confirmTime int) {
	failed := ""
	for name, verify := range f.Verify {
		if message := verify(f.Config[name]); message != "" {
			failed += fmt.Sprintf("[ %s ]\n%s\n[[%s]] failed\n", name, message, name)
			delete(f.Config, name)
			if node, ok := former[name]; ok {
				f.Config[name] = node
			}
		}
	}
	if confirmTime > 0 && (failed == "" || f.TimerSurvivesFailure) {
		f.PendingConfirm = true
		f.logTimer("Started")
		if f.revisions != nil {
			f.undo = time.AfterFunc(time.Duration(confirmTime)*time.Minute, f.undoCommit)
		}
	}
	if failed != "" {
		writeError(w, 400, failed+"Commit failed\n")
		return
	}
	if confirmTime == 0 {
		f.archive()
	}
	if f.CommitOutput == "" {
		writeSuccess(w, nil)
		return
	}
	writeSuccess(w, f.CommitOutput)
}

func (f *FakeVyOS) logTimer(event string) {
	f.timerLog = slices.Insert(f.timerLog, 0, logLine(time.Now(), "systemd[1]: "+event+" /usr/bin/sg vyattacfg /usr/bin/config-mgmt revert."))
}

// showLog answers "show log tail 3000", which only VyOS Client's search for a
// timer uses.
func (f *FakeVyOS) showLog() string {
	lines := []string{logLine(time.Now(), "vyos-http-api[1]: processing form data")}
	lines = append(lines, f.timerLog...)
	lines = append(lines, logLine(time.Now().Add(-24*time.Hour), "systemd[1]: Startup finished."))
	return strings.Join(lines, "\n") + "\n"
}

func logLine(at time.Time, message string) string { return at.Format(time.Stamp) + " vyos " + message }

func (f *FakeVyOS) archive() { f.archiveBy("vyos-http-api") }

func (f *FakeVyOS) archiveBy(via string) {
	if f.revisions == nil || reflect.DeepEqual(f.Config, f.revisions[0].Config) {
		return
	}
	f.revisions = slices.Insert(f.revisions, 0, Revision{
		Time: time.Now(), User: "root", Via: via, Config: deepCopyMap(f.Config), version: f.runningImage,
	})
}

func (f *FakeVyOS) confirmed() {
	if f.undo != nil {
		f.undo.Stop()
	}
	if f.PendingConfirm {
		f.archive()
		f.logTimer("Stopped")
	}
	f.PendingConfirm = false
}

func (f *FakeVyOS) undoCommit() {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.PendingConfirm {
		f.PendingConfirm = false
		f.Config = deepCopyMap(f.revisions[0].Config)
	}
}

var archiveFilePattern = regexp.MustCompile(`^/config/archive/config\.boot\.(\d+)\.gz$`)

// fileConfig returns the configuration in a file, or nil if there is none.
func (f *FakeVyOS) fileConfig(file string) map[string]any {
	m := archiveFilePattern.FindStringSubmatch(file)
	if m == nil {
		return f.SavedConfig
	}
	if n, err := strconv.Atoi(m[1]); err == nil && n < len(f.revisions) {
		return f.revisions[n].Config
	}
	return nil
}

// showRevisions answers "show system commit" and "show system commit file".
func (f *FakeVyOS) showRevisions(key string) (string, bool) {
	rest, ok := strings.CutPrefix(key, "system commit")
	if !ok || f.revisions == nil {
		return "", false
	}
	if rest == "" {
		var out strings.Builder
		for i, r := range f.revisions {
			fmt.Fprintf(&out, "%2d  %s  by %s  via %s\n", i, r.Time.Format(time.DateTime), r.User, r.Via)
		}
		return out.String(), true
	}
	n, err := strconv.Atoi(strings.TrimPrefix(rest, " file "))
	if err != nil || n < 0 || n >= len(f.revisions) {
		return "Traceback (most recent call last):\nvyos.config_mgmt.ConfigMgmtError: revision not available\n", true
	}
	return configText(f.revisions[n].Config, f.revisions[n].version), true
}

// ConfigText returns a configuration in the format of /config/config.boot,
// but with the names of tag nodes as nodes of their own.
func ConfigText(config map[string]any) string { return configText(config, "") }

func configText(config map[string]any, version string) string {
	if version == "" {
		version = "2026.11.28-0014-rolling"
	}
	var out strings.Builder
	writeConfig(&out, config, "")
	return out.String() + "\n\n// Warning: Do not remove the following line.\n// vyos-config-version: \"system@33\"\n// Release version: " + version + "\n"
}

// parseConfig reads what ConfigText writes, and tag nodes as VyOS writes them.
func parseConfig(text string) (map[string]any, error) {
	open := []map[string]any{{}}
	for i, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		node := open[len(open)-1]
		head, isNode := strings.CutSuffix(line, " {")
		name, value, hasValue := strings.Cut(head, " ")
		if len(value) > 1 && value[0] == '"' {
			value = strings.TrimSuffix(value[1:], `"`)
		}
		switch {
		case line == "" || strings.HasPrefix(line, "/"):
		case line == "}" && len(open) > 1:
			open = open[:len(open)-1]
		case isNode:
			path := []string{name}
			if hasValue {
				path = append(path, value)
			}
			for _, name := range path {
				child, ok := node[name].(map[string]any)
				if !ok {
					child = map[string]any{}
					node[name] = child
				}
				node = child
			}
			open = append(open, node)
		case name == "set" || name == "}":
			return nil, fmt.Errorf("ValueError: Failed to parse config: Syntax error on line %d, character 1: Invalid syntax", i+1)
		case !hasValue:
			node[name] = map[string]any{}
		default:
			switch former := node[name].(type) {
			case nil:
				node[name] = value
			case []any:
				node[name] = append(former, value)
			default:
				node[name] = []any{former, value}
			}
		}
	}
	if len(open) > 1 {
		return nil, fmt.Errorf("ValueError: Failed to parse config: the file is incomplete")
	}
	return open[0], nil
}

func writeConfig(out *strings.Builder, node map[string]any, indent string) {
	for _, name := range slices.Sorted(maps.Keys(node)) {
		switch value := node[name].(type) {
		case map[string]any:
			fmt.Fprintf(out, "%s%s {\n", indent, name)
			writeConfig(out, value, indent+"    ")
			fmt.Fprintf(out, "%s}\n", indent)
		case []any:
			for _, v := range value {
				fmt.Fprintf(out, "%s%s \"%v\"\n", indent, name, v)
			}
		case []string:
			for _, v := range value {
				fmt.Fprintf(out, "%s%s \"%s\"\n", indent, name, v)
			}
		default:
			fmt.Fprintf(out, "%s%s \"%v\"\n", indent, name, value)
		}
	}
}
