package configdiff_test

import (
	"encoding/json"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/configdiff"
	"github.com/walnuss0815/vyos-client/backend/internal/mask"
)

const footer = "\n\n// Warning: Do not remove the following line.\n// vyos-config-version: \"system@33\"\n// Release version: 2026.12.24-0014-rolling\n\n"

// Written like VyOS 2026.12.24 and 2025.11 do.
const before = `firewall {
    ipv4 {
        name WAN {
            rule 9 {
                action "accept"
            }
            rule 10 {
                action "accept"
            }
        }
    }
}
interfaces {
    /* a comment { with "brace" } */
    dummy dum0 {
        address "192.0.2.1/32"
        address "192.0.2.2/32"
        description "x \ y { /* no */ # z // "quoted" {"
        disable
    }
    ethernet eth1 {
    }
    loopback lo {
    }
}
service {
    snmp {
        community old-community {
            authorization "ro"
        }
    }
}
system {
    host-name "a"
    login {
        user vyos {
            authentication {
                encrypted-password "$6$old"
                plaintext-password ""
            }
        }
    }
}` + footer

const after = `container {
    registry my reg {
    }
}
firewall {
    ipv4 {
        name WAN {
            rule 9 {
                action "accept"
            }
            rule 10 {
                action "drop"
            }
        }
    }
}
interfaces {
    dummy dum0 {
        address "192.0.2.3/32"
        address "192.0.2.1/32"
        description "}"
    }
    ethernet eth1 {
        description "two words"
    }
    loopback lo {
    }
}
service {
    snmp {
        community new-community {
        }
    }
}
system {
    /* comments can have
       several lines {
    */
    host-name "a"
    login {
        user vyos {
            authentication {
                encrypted-password "$6$new"
                plaintext-password ""
            }
        }
    }
}` + footer

func diff(t *testing.T, from, to string) []string {
	t.Helper()
	lines, err := configdiff.Diff(from, to)
	if err != nil {
		t.Fatalf("Diff: %v", err)
	}
	out := []string{}
	for _, line := range lines {
		sign := "-"
		if line.Added {
			sign = "+"
		}
		out = append(out, sign+" "+strings.Join(line.Words, "|"))
	}
	return out
}

func TestDiff(t *testing.T) {
	want := []string{
		"+ container|registry|my reg",
		"- firewall|ipv4|name|WAN|rule|10|action|accept",
		"+ firewall|ipv4|name|WAN|rule|10|action|drop",
		"- interfaces|dummy|dum0|disable",
		"- interfaces|dummy|dum0|address|192.0.2.2/32",
		"+ interfaces|dummy|dum0|address|192.0.2.3/32",
		`- interfaces|dummy|dum0|description|x \ y { /* no */ # z // "quoted" {`,
		"+ interfaces|dummy|dum0|description|}",
		"+ interfaces|ethernet|eth1|description|two words",
		"+ service|snmp|community|••••••••",
		"- service|snmp|community|••••••••|authorization|ro",
		"- system|login|user|vyos|authentication|encrypted-password|••••••••",
		"+ system|login|user|vyos|authentication|encrypted-password|••••••••",
	}
	if got := diff(t, before, after); !slices.Equal(got, want) {
		t.Errorf("got\n%s\nwant\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	if got := diff(t, before, before); len(got) != 0 {
		t.Errorf("the same configuration has differences: %v", got)
	}
}

func TestDiff_SortsRulesByNumber(t *testing.T) {
	rules := func(numbers ...string) string {
		return "nat {\n" + strings.Join(numbers, " {\n}\n") + " {\n}\n}\n"
	}
	want := []string{"+ nat|rule|2", "+ nat|rule|10", "+ nat|rule|1a"}
	if got := diff(t, "", rules("rule 10", "rule 1a", "rule 2")); !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

// secretConfig returns a configuration with a secret below every name and
// path of sensitive-fields.json. The secrets contain `mark`.
func secretConfig(t *testing.T, mark string) string {
	t.Helper()
	raw, err := os.ReadFile("../mask/sensitive-fields.json")
	if err != nil {
		t.Fatal(err)
	}
	var fields struct {
		SensitiveLeafNames, SensitivePaths, SensitiveKeyPatterns []string
	}
	if err := json.Unmarshal(raw, &fields); err != nil {
		t.Fatal(err)
	}
	if len(fields.SensitiveLeafNames) == 0 || len(fields.SensitivePaths) == 0 || len(fields.SensitiveKeyPatterns) == 0 {
		t.Fatal("sensitive-fields.json is not complete")
	}

	var out strings.Builder
	write := func(path []string, value string) {
		for _, name := range path[:len(path)-1] {
			out.WriteString(name + " {\n")
		}
		out.WriteString(path[len(path)-1] + " " + value + "\n" + strings.Repeat("}\n", len(path)-1))
	}
	for _, name := range fields.SensitiveLeafNames {
		write([]string{"leaf", "entry " + name, name}, `"`+mark+` with "quotes" { and \"`)
		write([]string{"unquoted", "entry " + name, name}, mark)
		write([]string{"list", "entry " + name, name}, `"`+mark+`-1"`+"\n"+name+` "`+mark+`-2"`)
	}
	for _, path := range fields.SensitivePaths {
		write(append([]string{"top"}, strings.Fields(strings.ReplaceAll(path, "*", "any"))...), `"`+mark+`"`)
	}
	for _, pattern := range fields.SensitiveKeyPatterns {
		write([]string{"container", "name web", "environment MY_" + strings.ToUpper(pattern), "value"}, `"`+mark+`"`)
	}
	return out.String() + "service {\nsnmp {\ncommunity " + mark + " {\nauthorization \"ro\"\n}\n}\n}\n" + footer
}

func TestDiff_MasksEverySecret(t *testing.T) {
	one, two := secretConfig(t, "hunter2-one"), secretConfig(t, "hunter2-two")
	empty := "system {\n}\n"
	for name, texts := range map[string][2]string{
		"added": {empty, one}, "removed": {one, empty}, "changed": {one, two},
	} {
		lines, err := configdiff.Diff(texts[0], texts[1])
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		out, err := json.Marshal(lines)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(out), "hunter2") {
			t.Errorf("%s: a secret is not masked: %.200s", name, out[strings.Index(string(out), "hunter2"):])
		}
		if name != "changed" {
			continue
		}
		// Each one is there as removed and as added.
		removed := 0
		for _, line := range lines {
			if !line.Added {
				removed++
			}
			if !slices.Contains(line.Words, mask.MaskPlaceholder) {
				t.Errorf("%v looks as if it wasn't a secret", line.Words)
			}
		}
		if removed == 0 || removed*2 != len(lines) {
			t.Errorf("%d of %d lines are removed ones, want half", removed, len(lines))
		}
	}
}

func TestDiff_RejectsWhatItCannotRead(t *testing.T) {
	for name, text := range map[string]string{
		"value over two lines":  "system {\npassword \"SECRET\nSECRET\"\n}\n",
		"value without quotes":  "system {\npassword SECRET SECRET\n}\n",
		"text behind the value": "system {\npassword 'SECRET' SECRET\n}\n",
		"no name":               "system {\n\"SECRET\"\n}\n",
		"quote in a name":       "system {\nuser \"SECRET {\n}\n}\n",
		"only a brace":          "{\n}\n",
		"closed twice":          "system {\n}\n}\nSECRET\n",
		"value outside":         "SECRET\n",
		"cut off":               "system {\npassword \"SECRET\"\n",
		"endless comment":       "/* SECRET\nsystem {\n}\n",
		"python error":          "Traceback (most recent call last):\nSECRET\n",
	} {
		for _, texts := range [][2]string{{text, before}, {before, text}} {
			lines, err := configdiff.Diff(texts[0], texts[1])
			if err == nil {
				t.Errorf("%s: no error, but %v", name, lines)
			} else if strings.Contains(err.Error(), "SECRET") {
				t.Errorf("%s: the error quotes the configuration: %v", name, err)
			}
		}
	}
}

func TestRedact(t *testing.T) {
	config := "system {\npassword \"abc\"\nkey \"abc\\def\"\nhost-name \"router\"\npsk \"\"\n}\n"
	got, err := configdiff.Redact(`router: abc, abc\def and 'abc\\def' are wrong`, before, config)
	want := "router: ••••••••, •••••••• and '••••••••' are wrong"
	if err != nil || got != want {
		t.Errorf("got %q, %v, want %q", got, err, want)
	}
	if _, err := configdiff.Redact("x", "system {"); err == nil {
		t.Error("no error for a configuration that can't be read")
	}
}

func TestMatches(t *testing.T) {
	const text = `interfaces {
    dummy dum0 {
        address "192.0.2.1/32"
        address "192.0.2.2/32"
        description "tab\there \n }"
        disable
    }
    loopback lo {
    }
}` + footer
	tree := func(change string) any {
		var out any
		config := strings.Replace(`{"interfaces": {"dummy": {"dum0": {"address": ["192.0.2.1/32", "192.0.2.2/32"],
			"description": "tab\there \\n }", "disable": {}}}, "loopback": {"lo": {}}}}`, "192.0.2.2", change, 1)
		if err := json.Unmarshal([]byte(config), &out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	for change, want := range map[string]bool{"192.0.2.2": true, "192.0.2.3": false, "192.0.2.1": false, `9", "192.0.2.2`: false} {
		if got, err := configdiff.Matches(text, tree(change)); err != nil || got != want {
			t.Errorf("with %s = %v, %v, want %v", change, got, err, want)
		}
	}
	if got, err := configdiff.Matches(text, map[string]any{}); err != nil || got {
		t.Errorf("empty tree = %v, %v", got, err)
	}
	if _, err := configdiff.Matches(text[:100], tree("")); err == nil {
		t.Error("a cut off file is no error")
	}
}
