package main

import (
	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// seedVendors is a short list of vendors. Devices of other vendors are unknown,
// such as d4:6e:0e:90:00:21 on the Wi-Fi of the visitors. The addresses that
// start with 02 or 52 are private, because their second bit is set.
func seedVendors(fake *testutil.FakeVyOS) {
	fake.ShowOutputs["file "+vyos.VendorsFile] = "########## FILE INFO ##########\nPath:\t\t" + vyos.VendorsFile +
		"\nType:\t\tASCII text\nOwner:\t\troot:root\nPermissions:\t-rw-r--r--\nModified:\tTue Dec 15 09:12:44 2026\n\n" +
		"########## FILE DATA ##########\n" +
		"OUI:B827EB*\n ID_OUI_FROM_DATABASE=Raspberry Pi Foundation\n\n" +
		"OUI:3C22FB*\n ID_OUI_FROM_DATABASE=Apple, Inc.\n\n" +
		"OUI:F09FC2*\n ID_OUI_FROM_DATABASE=Ubiquiti Inc\n\n" +
		"OUI:70B3D5*\n ID_OUI_FROM_DATABASE=IEEE Registration Authority\n\n" +
		"OUI:70B3D5123*\n ID_OUI_FROM_DATABASE=Example Sensors GmbH\n\n"
}
