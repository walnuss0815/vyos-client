package main

import (
	"fmt"
	"strings"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// seedClientFiles makes the router one that can create files for VPN clients,
// like VyOS 2026.11.
func seedClientFiles(fake *testutil.FakeVyOS) {
	const commands = "/opt/vyatta/share/vyatta-op/templates/generate/"
	for path, text := range map[string]string{
		commands + "openvpn/client-config/interface/node.tag/ca/node.tag/certificate/node.tag/node.def": "help: Certificate used by client\nrun: x\n",
		commands + "ipsec/profile/ios-remote-access/node.tag/remote/node.tag/node.def":                  "help: Remote address\nrun: x\n",
		commands + "ipsec/profile/windows-remote-access/node.tag/remote/node.tag/node.def":              "help: Remote address\nrun: x\n",
		"/usr/libexec/vyos/op_mode/generate_ovpn_client_file.py":                                        "<tls-crypt>\n",
	} {
		fake.ShowOutputs["file "+path] = "########## FILE INFO ##########\nPath:\t\t" + path + "\nType:\t\tASCII text\n\n########## FILE DATA ##########\n" + text
	}
	pki := fake.Config["pki"].(map[string]any)
	stored := func(kind, name string) map[string]any { return pki[kind].(map[string]any)[name].(map[string]any) }

	fake.Generate = func(path string) string {
		words := strings.Fields(path)
		switch {
		case len(words) == 8 && words[0] == "openvpn":
			client := stored("certificate", words[7])
			return fmt.Sprintf("\n\nclient\nnobind\nremote x.x.x.x 1194\nremote-cert-tls server\nproto udp\ndev tun\n\n"+
				"<ca>\n-----BEGIN CERTIFICATE-----\n%s\n-----END CERTIFICATE-----\n\n</ca>\n\n"+
				"<cert>\n-----BEGIN CERTIFICATE-----\n%s\n-----END CERTIFICATE-----\n\n</cert>\n\n"+
				"<key>\n-----BEGIN PRIVATE KEY-----\n%s\n-----END PRIVATE KEY-----\n\n</key>\n\n"+
				"<tls-crypt>\n-----BEGIN OpenVPN Static key V1-----\n%s\n-----END OpenVPN Static key V1-----\n</tls-crypt>\n",
				stored("ca", words[5])["certificate"], client["certificate"], client["private"].(map[string]any)["key"], strings.Repeat("a", 512))
		case len(words) == 6 && words[2] == "ios-remote-access":
			return "\n\n==== <snip> ====\n<plist version=\"1.0\">\n<dict>\n    <key>RemoteAddress</key>\n    <string>" + words[5] +
				"</string>\n    <key>IKESecurityAssociationParameters</key>\n    <dict>\n        <key>EncryptionAlgorithm</key>\n" +
				"        <string>AES-256-GCM</string>\n        <key>IntegrityAlgorithm</key>\n        <string>SHA2-256</string>\n" +
				"        <key>DiffieHellmanGroup</key>\n        <integer>19</integer>\n    </dict>\n    <key>ChildSecurityAssociationParameters</key>\n    <dict>\n        <key>DiffieHellmanGroup</key>\n" +
				"        <integer>19</integer>\n    </dict>\n</dict>\n</plist>\n==== </snip> ====\n"
		}
		return "None of the configured IKE proposals for \"" + words[3] + "\" are supported by the client!\n"
	}
}
