package vyos_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const optionsHeader = "########## FILE INFO ##########\nPath:\t\t/usr/lib/python3/dist-packages/vyos/xml_ref/cache.py\n" +
	"Type:\t\tPython script, ASCII text executable, with very long lines (65536), with no line terminators\n" +
	"Owner:\t\troot:root\nPermissions:\t-rw-r--r--\nModified:\tWed Nov 12 15:17:17 2025\n\n########## FILE DATA ##########\n"

// optionNode is a node as VyOS prints it. Its children come with their commas.
func optionNode(name, kind, children string) string {
	return fmt.Sprintf(`, '%s': {'node_data': {'node_type': '%s', 'multi': False, 'valueless': False, `+
		`'owner': "it's ${vyos_conf_scripts_dir}/x.py", 'priority': '489', 'default_value': None}%s}`, name, kind, children)
}

// optionsFile adds count leaves below "filler", because short lists are refused.
func optionsFile(nodes string, count int) string {
	var filler strings.Builder
	for i := range count {
		filler.WriteString(optionNode(fmt.Sprintf("leaf%d", i), "leaf", ""))
	}
	return optionsHeader + "reference = {'node_data': {'node_type': 'other', 'multi': False, 'valueless': False, 'owner': None, " +
		"'priority': None, 'default_value': None}" + nodes + optionNode("filler", "other", filler.String()) +
		", 'component_version': {'bgp': '6', 'system': '29'}}"
}

func showOptions(t *testing.T, output string) (vyos.OptionTree, error) {
	t.Helper()
	fake := testutil.New("key")
	t.Cleanup(fake.Close)
	fake.ShowOutputs["file "+vyos.OptionsFile] = output
	client, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "key"})
	if err != nil {
		t.Fatal(err)
	}
	return client.ShowOptions(context.Background())
}

func TestShowOptions(t *testing.T) {
	vif := optionNode("vif", "tag", optionNode("mtu", "leaf", ""))
	ethernet := optionNode("ethernet", "tag", optionNode("mtu", "leaf", "")+optionNode("ip", "other", optionNode("disable-forwarding", "leaf", ""))+vif)
	tree, err := showOptions(t, optionsFile(optionNode("interfaces", "other", ethernet+optionNode("dummy", "tag", "")), 1000))
	if err != nil {
		t.Fatal(err)
	}
	delete(tree, "filler")
	got, err := json.Marshal(tree)
	if err != nil {
		t.Fatal(err)
	}
	const want = `{"interfaces":{"dummy":{"*":{}},"ethernet":{"*":{"ip":{"disable-forwarding":{}},"mtu":{},"vif":{"*":{"mtu":{}}}}}}}`
	if string(got) != want {
		t.Errorf("options = %s\nwant      %s", got, want)
	}
}

// The file has 1.8 MB, and what the file browser shows ends at 2 MB.
func TestShowOptions_ReadsLargeFiles(t *testing.T) {
	file := optionsFile("", 14000)
	if len(file) < 2*1024*1024 {
		t.Fatalf("the file has only %d bytes", len(file))
	}
	tree, err := showOptions(t, file)
	if err != nil || len(tree["filler"]) != 14000 {
		t.Errorf("%d options, error %v", len(tree["filler"]), err)
	}
}

func TestShowOptions_RefusesWhatItDoesNotUnderstand(t *testing.T) {
	complete := optionsFile("", 1000)
	for name, output := range map[string]string{
		"nothing":        "",
		"not found":      "File or directory /usr/lib/python3/dist-packages/vyos/xml_ref/cache.py not found.\n",
		"a directory":    "########## DIRECTORY LISTING ##########\nPath:\t /usr\ntotal 0\n",
		"no data":        strings.TrimSuffix(optionsHeader, "########## FILE DATA ##########\n"),
		"no reference":   optionsHeader + "top-secret = {}",
		"other type":     optionsHeader + "reference = ['top-secret']",
		"cut off":        complete[:len(complete)-200],
		"no node type":   strings.Replace(complete, "'node_type': 'leaf'", "'kind': 'top-secret'", 1),
		"new node type":  strings.Replace(complete, "'node_type': 'leaf'", "'node_type': 'top-secret'", 1),
		"not a node":     optionsFile(", 'top-secret': 'top-secret'", 1000),
		"code":           optionsHeader + "reference = dict(top-secret)",
		"too few":        optionsFile("", 900),
		"nothing inside": optionsHeader + "reference = {}",
	} {
		t.Run(name, func(t *testing.T) {
			tree, err := showOptions(t, output)
			if err == nil || tree != nil {
				t.Fatalf("%d options, error %v", len(tree), err)
			}
			if strings.Contains(err.Error(), "top-secret") {
				t.Errorf("the error quotes the file: %v", err)
			}
		})
	}
}

func TestShowOptions_ErrorsNeverQuoteTheAnswer(t *testing.T) {
	for name, body := range map[string]string{
		"not JSON":      "top-secret",
		"error of VyOS": `{"success": false, "data": null, "error": "top-secret"}`,
		"other type":    `{"success": true, "data": {"top-secret": 1}, "error": null}`,
	} {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(body)) }))
			defer server.Close()
			client, err := vyos.New(vyos.Config{BaseURL: server.URL, APIKey: "key"})
			if err != nil {
				t.Fatal(err)
			}
			if _, err := client.ShowOptions(t.Context()); err == nil || strings.Contains(err.Error(), "top-secret") {
				t.Errorf("error = %v", err)
			}
		})
	}
}
