package vyos_test

import (
	"context"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const scriptHeader = "########## FILE INFO ##########\nPath:\t\t" + vyos.UpdateCheckScript + "\n" +
	"Type:\t\tPython script\n\n########## FILE DATA ##########\n"

func TestUpdateCheckIsSafe(t *testing.T) {
	for name, tc := range map[string]struct {
		output string
		safe   bool
	}{
		"a list of arguments": {scriptHeader + "if x:\n    call(['wall', '-n', f\"Update available: {v}\"])\n", true},
		"a shell command":     {scriptHeader + "if x:\n    call(f'wall -n \"Update available: {v}\"')\n", false},
		"both":                {scriptHeader + "call(['wall', '-n', a])\ncall(f'wall -n {b}')\n", false},
		"something else":      {scriptHeader + "print('hello')\n", false},
		"no file header":      {"call(['wall', '-n', a])\n", false},
	} {
		t.Run(name, func(t *testing.T) {
			fake := testutil.New("key")
			t.Cleanup(fake.Close)
			fake.ShowOutputs["file "+vyos.UpdateCheckScript] = tc.output
			client, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "key"})
			if err != nil {
				t.Fatal(err)
			}
			safe, err := client.UpdateCheckIsSafe(context.Background())
			if (err == nil) != (name != "no file header") || safe != tc.safe {
				t.Errorf("safe = %v, error = %v", safe, err)
			}
		})
	}
}

func TestUpdateCheckIsSafe_NoScript(t *testing.T) {
	fake := testutil.New("key")
	t.Cleanup(fake.Close)
	fake.ShowErrors["file "+vyos.UpdateCheckScript] = "No such file\n"
	client, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "key"})
	if err != nil {
		t.Fatal(err)
	}
	if safe, err := client.UpdateCheckIsSafe(context.Background()); safe || err == nil {
		t.Errorf("safe = %v, error = %v", safe, err)
	}
}
