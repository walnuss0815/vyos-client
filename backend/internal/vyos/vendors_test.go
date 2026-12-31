package vyos_test

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const vendorsHeader = "########## FILE INFO ##########\nPath:\t\t" + vyos.VendorsFile + "\n" +
	"Type:\t\tASCII text\nOwner:\t\troot:root\nPermissions:\t-rw-r--r--\nModified:\tWed Nov 12 15:17:17 2025\n\n########## FILE DATA ##########\n"

// A few lines of the file as systemd ships it, with the three lengths of
// prefix. The block 70B3D5 is split into smaller ones.
const vendorsFile = `# This file was generated from the IEEE list.

OUI:000000*
 ID_OUI_FROM_DATABASE=XEROX CORPORATION

OUI:B827EB*
 ID_OUI_FROM_DATABASE=Raspberry Pi Foundation

OUI:70B3D5*
 ID_OUI_FROM_DATABASE=IEEE Registration Authority

OUI:70B3D5ABC*
 ID_OUI_FROM_DATABASE=Example Sensors <b>Ltd</b>

OUI:70B3D5D*
 ID_OUI_FROM_DATABASE=Example Controls

OUI:70B3D5DEF*
 ID_OUI_FROM_DATABASE=Example Lamps

OUI:F4F5D8*
 ID_OUI_FROM_DATABASE=Google, Inc.

OUI:ZZ*
 ID_OUI_FROM_DATABASE=Broken
`

func showVendors(t *testing.T, output string) (*vyos.Vendors, error) {
	t.Helper()
	fake := testutil.New("key")
	t.Cleanup(fake.Close)
	fake.ShowOutputs["file "+vyos.VendorsFile] = output
	client, err := vyos.New(vyos.Config{BaseURL: fake.URL(), APIKey: "key"})
	if err != nil {
		t.Fatal(err)
	}
	return client.ShowVendors(context.Background())
}

func TestShowVendors_Lookup(t *testing.T) {
	vendors, err := showVendors(t, vendorsHeader+vendorsFile)
	if err != nil {
		t.Fatal(err)
	}
	for mac, want := range map[string]string{
		"00:00:00:12:34:56": "XEROX CORPORATION",
		"b8:27:eb:00:00:01": "Raspberry Pi Foundation",
		"B8:27:EB:00:00:01": "Raspberry Pi Foundation",
		"f4:f5:d8:00:00:01": "Google, Inc.",
		// The longest prefix wins, and a block that was split has no owner of its own.
		"70:b3:d5:ab:c0:00": "Example Sensors <b>Ltd</b>",
		"70:b3:d5:d1:00:00": "Example Controls",
		"70:b3:d5:de:f0:00": "Example Lamps",
		"70:b3:d5:00:00:00": "",
		"70:b3:d5:ab:d0:00": "",
		// Unknown, made up by the device, or not a device.
		"d4:6e:0e:00:00:01": "",
		"02:00:00:12:34:56": vyos.PrivateAddress,
		"52:54:00:11:22:33": vyos.PrivateAddress,
		"fe:ff:ff:ff:ff:ff": vyos.PrivateAddress,
		"01:00:5e:00:00:01": "",
		"ff:ff:ff:ff:ff:ff": "",
		// A DUID, a dash, a different format.
		"00:01:00:01:2a:bc:de:f0:02:00:00:12:34:57": "",
		"":                  "",
		"b827eb000001":      "",
		"b8-27-eb-00-00-01": "",
		"b8:27:eb:00:00:0g": "",
		"b:827:eb:00:00:01": "",
	} {
		if got := vendors.Lookup(mac); got != want {
			t.Errorf("Lookup(%q) = %q, want %q", mac, got, want)
		}
	}
	if vendors.Len() != 6 {
		t.Errorf("%d entries, want 6", vendors.Len())
	}
	if got := (*vyos.Vendors)(nil).Lookup("b8:27:eb:00:00:01"); got != "" {
		t.Errorf("without a list: %q", got)
	}
}

// The file has 2.9 MB, and what the file browser shows ends at 2 MB.
func TestShowVendors_ReadsLargeFiles(t *testing.T) {
	var file strings.Builder
	file.WriteString(vendorsHeader)
	for i := range 50000 {
		fmt.Fprintf(&file, "OUI:%06X*\n ID_OUI_FROM_DATABASE=Vendor number %d\n\n", i*4, i)
	}
	file.WriteString(vendorsFile)
	if file.Len() < 2*1024*1024 {
		t.Fatalf("the file has only %d bytes", file.Len())
	}
	vendors, err := showVendors(t, file.String())
	if err != nil || vendors.Lookup("b8:27:eb:00:00:01") != "Raspberry Pi Foundation" || vendors.Lookup("00:00:04:00:00:01") != "Vendor number 1" {
		t.Errorf("%v, error %v", vendors, err)
	}
}

func TestShowVendors_RefusesWhatItDoesNotUnderstand(t *testing.T) {
	for name, output := range map[string]string{
		"nothing":       "",
		"not found":     "File or directory " + vyos.VendorsFile + " not found.\n",
		"a directory":   "########## DIRECTORY LISTING ##########\nPath:\t /usr\ntotal 0\n",
		"no data":       strings.TrimSuffix(vendorsHeader, "########## FILE DATA ##########\n"),
		"no entries":    vendorsHeader + "top-secret\n",
		"only the IEEE": vendorsHeader + "OUI:70B3D5*\n ID_OUI_FROM_DATABASE=IEEE Registration Authority\n",
	} {
		t.Run(name, func(t *testing.T) {
			vendors, err := showVendors(t, output)
			if err == nil || vendors != nil {
				t.Fatalf("%v, error %v", vendors, err)
			}
			if strings.Contains(err.Error(), "top-secret") {
				t.Errorf("the error quotes the file: %v", err)
			}
		})
	}
}
