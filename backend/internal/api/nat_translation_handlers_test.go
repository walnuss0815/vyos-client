package api_test

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

const natTranslationsRoute = "/api/nat/translations"

func TestNATTranslations_RequireAuth(t *testing.T) {
	e := newTestEnv(t)
	resp := e.doJSON(t, http.MethodGet, natTranslationsRoute, nil)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", resp.StatusCode)
	}
}

func TestNATTranslations(t *testing.T) {
	e := newTestEnv(t)
	e.login(t)
	get := func(status int, want string) {
		t.Helper()
		resp := e.doJSON(t, http.MethodGet, natTranslationsRoute, nil)
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if got := strings.TrimSpace(string(b)); resp.StatusCode != status || got != want {
			t.Errorf("%d %s, want %d and exactly %s", resp.StatusCode, got, status, want)
		}
	}

	const path = "conntrack table ipv4"
	e.fakeVyOS.ShowOutputs[path] = `Original src      Original dst      Original packets    Original bytes    Reply src         Reply dst          Reply packets    Reply bytes    Protocol    State        Timeout    Mark    Zone
----------------  ----------------  ------------------  ----------------  ----------------  -----------------  ---------------  -------------  ----------  -----------  ---------  ------  ------
192.0.2.10:51544  198.51.100.7:443  12                  1840              198.51.100.7:443  203.0.113.1:51544  0                0              tcp         ESTABLISHED  431999     0
192.0.2.10        198.51.100.7      0                   0                 192.0.2.20        192.0.2.10         0                0              icmp                     n/a        7       100
192.0.2.10:51700  192.0.2.1:22      5                   300               192.0.2.1:22      192.0.2.10:51700   5                300            tcp         ESTABLISHED  431999     0
`
	get(200, `{"translations":[`+
		`{"protocol":"tcp","state":"ESTABLISHED","source":"192.0.2.10:51544","destination":"198.51.100.7:443","translatedSource":"203.0.113.1:51544","sent":{"packets":12,"bytes":1840},"received":{"packets":0,"bytes":0},"expiresSeconds":431999},`+
		`{"protocol":"icmp","state":"","source":"192.0.2.10","destination":"198.51.100.7","translatedDestination":"192.0.2.20","mark":"7","zone":"100"}],"listsTraffic":true}`)

	e.fakeVyOS.ShowOutputs[path] = "Entries not found\n"
	get(200, `{"translations":[],"listsTraffic":false}`)
	e.fakeVyOS.ShowErrors[path] = "ValueError: 192.0.2.10:51544"
	get(422, `{"error":"VyOS could not list the connections"}`)
}
