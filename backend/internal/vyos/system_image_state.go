package vyos

import (
	"context"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"
)

// ErrNoFile is returned if the router has no such file, or no such image.
var ErrNoFile = errors.New("vyos: no such file")

var noFilePattern = regexp.MustCompile(`^(File or directory|Image) \S+ not found\.\s*$`)

// ShowTextFile returns the whole content of a text file. The file can contain
// secrets, so errors don't contain anything of what VyOS answered. The path
// becomes part of a command: see validateSystemImageName for the name of an image.
func (c *Client) ShowTextFile(ctx context.Context, path string) (string, error) {
	raw, err := c.ShowWithTimeout(ctx, []string{"file", path}, fileShowTimeout)
	var apiErr *APIError
	if errors.As(err, &apiErr) {
		return "", &APIError{StatusCode: apiErr.StatusCode, Message: "VyOS could not show " + path}
	}
	if err != nil {
		return "", err
	}
	if noFilePattern.MatchString(raw) {
		return "", fmt.Errorf("%w: %s", ErrNoFile, path)
	}
	_, file, err := ParseShowFile(path, raw)
	if err != nil {
		return "", err
	}
	if file == nil || file.IsBinary || file.Truncated {
		return "", fmt.Errorf("vyos: %s is no text file, or too large", path)
	}
	return file.Content, nil
}

// confirmTimerFile exists as long as the timer of a commit-confirm runs, no
// matter who has started it. Nothing else tells without stopping the timer.
const confirmTimerFile = "/run/systemd/transient/commit-confirm.timer"

// ConfirmPending reports whether a commit waits for its confirmation, or will
// once VyOS has committed it in the background.
func (c *Client) ConfirmPending(ctx context.Context) (bool, error) {
	_, err := c.ShowTextFile(ctx, confirmTimerFile)
	if err == nil {
		// From now on, the file tells.
		c.timerDueUntil.Store(0)
		return true, nil
	}
	if time.Now().UnixNano() < c.timerDueUntil.Load() {
		return true, nil
	}
	if errors.Is(err, ErrNoFile) {
		return false, nil
	}
	return false, err
}

// BetweenCommits runs check while no commit of the app is running, and returns
// its error. Commits wait for it, so it has to be short.
func (c *Client) BetweenCommits(ctx context.Context, check func(context.Context) error) error {
	_, err := c.commit(ctx, "/show", func(ctx context.Context) (string, error) { return "", check(ctx) })
	return err
}

var (
	processesHeaderPattern = regexp.MustCompile(`^ *PID +TTY +STAT +TIME +COMMAND`)
	installerPattern       = regexp.MustCompile(`(?m)^ *\d+ +\S+ +\S+ +[\d:]+ .*/image_installer\.py --action add\b(?: (--no-prompt)\b)?`)
)

// ImageInstallers are the processes that install an image.
type ImageInstallers struct {
	// API are those that the API has started, which only differ by their option
	// --no-prompt. That is the same in all supported versions.
	API int
	// CLI are those of the command line, where sudo counts too.
	CLI int
}

// ShowImageInstallers returns what installs an image now. The list of processes
// has passwords in it, so nothing of it gets into an error.
func (c *Client) ShowImageInstallers(ctx context.Context) (ImageInstallers, error) {
	var installers ImageInstallers
	out, err := c.Show(ctx, []string{"system", "processes"})
	if err != nil {
		return installers, withoutOutput(err, "the processes")
	}
	if !processesHeaderPattern.MatchString(out) {
		return installers, errUnknownProcesses
	}
	for _, m := range installerPattern.FindAllStringSubmatch(out, -1) {
		if m[1] != "" {
			installers.API++
		} else {
			installers.CLI++
		}
	}
	return installers, nil
}

// APIMemory returns how many bytes of memory the API of VyOS uses. It keeps the
// output of a command there until the command ends.
func (c *Client) APIMemory(ctx context.Context) (int64, error) {
	processes, err := c.ShowLargestProcesses(ctx, math.MaxInt)
	if err != nil {
		return 0, err
	}
	// Sorted by size. The name is that of vyos-http-api-server, cut off.
	for _, process := range processes {
		if strings.HasPrefix(process.Name, "vyos-ht") {
			return process.MemoryBytes, nil
		}
	}
	return 0, errUnknownProcesses
}
