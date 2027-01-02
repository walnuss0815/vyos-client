package vyos

import (
	"context"
	"errors"
	"strings"
)

// UpdateCheckScript is what VyOS runs in the background when `system
// update-check auto-check` is set.
const UpdateCheckScript = "/usr/libexec/vyos/system/vyos-system-update-check.py"

// UpdateCheckIsSafe tells whether the script of this router passes the
// version from the update file as an argument. Older ones build a shell
// command from it and run it as root (https://vyos.dev/T8497). It reads the
// script and not the version, so it also holds for a fix that was backported.
// Only a script that is known to be fixed counts: for anything else, it
// returns false. Its errors never contain anything of the file.
func (c *Client) UpdateCheckIsSafe(ctx context.Context) (bool, error) {
	out, err := c.ShowWithTimeout(ctx, []string{"file", UpdateCheckScript}, fileShowTimeout)
	if err != nil {
		return false, withoutOutput(err, "the script for the update check")
	}
	info, script, found := strings.Cut(out, fileDataHeader+"\n")
	if !found || !strings.HasPrefix(info, fileInfoHeader) {
		return false, errors.New("vyos: the router has no readable script for the update check")
	}
	return strings.Contains(script, "call(['wall'") && !strings.Contains(script, "call(f'wall"), nil
}
