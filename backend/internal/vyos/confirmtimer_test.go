package vyos_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

func TestConfirmTimerStarted(t *testing.T) {
	const (
		request  = "Dec 28 16:26:14 vyos vyos-http-api[2823]: processing form data"
		started  = "Dec 28 16:26:12 vyos systemd[1]: Started /usr/bin/sg vyattacfg /usr/bin/config-mgmt revert_soft."
		stopped  = "Dec 28 16:26:13 vyos systemd[1]: Stopped /usr/bin/sg vyattacfg /usr/bin/config-mgmt revert."
		earlier  = "Dec 28 16:24:00 vyos systemd[1]: Started /usr/bin/sg vyattacfg /usr/bin/config-mgmt revert."
		pretends = "Dec 28 16:26:13 vyos sshd[7]: Invalid user systemd[1]: Stopped config-mgmt revert"
	)
	for name, tt := range map[string]struct {
		log           []string
		started, fail bool
	}{
		"started":               {[]string{request, pretends, started, earlier}, true, false},
		"not started":           {[]string{request, "Dec 28 16:20:00 vyos sshd[7]: x"}, false, false},
		"stopped again":         {[]string{request, stopped, started}, false, false},
		"timer of someone else": {[]string{request, "-- Boot 1 --", earlier}, false, false},
		"log too short":         {[]string{request, "Dec 28 16:26:12 vyos sshd[7]: x"}, false, true},
		"no log":                {nil, false, true},
		"timer of last year": {[]string{
			"Jan  1 11:20:00 vyos vyos-http-api[2823]: processing form data",
			"Dec 31 16:26:12 vyos systemd[1]: Started /usr/bin/sg vyattacfg /usr/bin/config-mgmt revert."}, false, false},
		"started before midnight on New Year's Eve": {[]string{
			"Jan  1 00:00:01 vyos vyos-http-api[2823]: processing form data",
			"Dec 31 23:59:59 vyos systemd[1]: Started /usr/bin/sg vyattacfg /usr/bin/config-mgmt revert."}, true, false},
	} {
		t.Run(name, func(t *testing.T) {
			fake := testutil.New("test-key")
			defer fake.Close()
			fake.ShowFuncs["log tail 3000"] = func() string { return strings.Join(tt.log, "\n") + "\n" }
			got, err := newTestClient(t, fake).ConfirmTimerStarted(context.Background(), 3*time.Second)
			if got != tt.started || (err != nil) != tt.fail {
				t.Errorf("= %v, %v, want %v, failure %v", got, err, tt.started, tt.fail)
			}
		})
	}
}
