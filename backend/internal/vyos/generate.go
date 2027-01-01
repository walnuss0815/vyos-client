package vyos

import (
	"context"
	"errors"
	"strings"
)

// Generate runs an operational-mode "generate ..." command and returns what it
// prints, which can have a private key in it. Its errors never do.
//
// VyOS builds a shell line from the path, so each word has to be checked before.
// Most of its scripts print an error and the API calls that a success. Most
// versions commit afterwards, so it takes its turn like a commit. When that has
// come, it only goes on if check returns no error. Until the end, nobody else
// commits through this Client.
func (c *Client) Generate(ctx context.Context, path []string, check func(context.Context) error) (string, error) {
	return c.commit(ctx, "/generate", func(ctx context.Context) (string, error) {
		if err := check(ctx); err != nil {
			return "", err
		}
		var out string
		err := c.doConfig(ctx, "/generate", pathOp{Op: "generate", Path: path}, &out)
		var apiErr *APIError
		if errors.As(err, &apiErr) {
			return "", &APIError{StatusCode: apiErr.StatusCode, Message: "VyOS could not create the file"}
		}
		return out, err
	})
}

// GenerateCommands says which files for VPN clients the router can create.
type GenerateCommands struct {
	OpenVPNClient bool `json:"openvpnClient"`
	// OpenVPNClientTLSKey is for servers with a tls-crypt or tls-auth key. Older
	// versions leave it out of the file, and the client then can't connect.
	OpenVPNClientTLSKey bool `json:"openvpnClientTlsKey"`
	IPsecProfileIOS     bool `json:"ipsecProfileIos"`
	IPsecProfileWindows bool `json:"ipsecProfileWindows"`
}

const (
	generateCommands   = "/opt/vyatta/share/vyatta-op/templates/generate/"
	openVPNFileCommand = generateCommands + "openvpn/client-config/interface/node.tag/ca/node.tag/certificate/node.tag/node.def"
	openVPNFileScript  = "/usr/libexec/vyos/op_mode/generate_ovpn_client_file.py"
	iosProfileCommand  = generateCommands + "ipsec/profile/ios-remote-access/node.tag/remote/node.tag/node.def"
	winProfileCommand  = generateCommands + "ipsec/profile/windows-remote-access/node.tag/remote/node.tag/node.def"
)

// ShowGenerateCommands looks at the files of the commands on the router.
func (c *Client) ShowGenerateCommands(ctx context.Context) (*GenerateCommands, error) {
	var commands GenerateCommands
	for _, look := range []struct {
		file, text string
		found      *bool
	}{
		{openVPNFileCommand, "\nrun:", &commands.OpenVPNClient},
		{openVPNFileScript, "tls-crypt", &commands.OpenVPNClientTLSKey},
		{iosProfileCommand, "\nrun:", &commands.IPsecProfileIOS},
		{winProfileCommand, "\nrun:", &commands.IPsecProfileWindows},
	} {
		out, err := c.Show(ctx, []string{"file", look.file})
		if err != nil {
			return nil, err
		}
		if strings.HasPrefix(out, "File or directory "+look.file+" not found") {
			continue
		}
		_, data, isFile := strings.Cut(out, fileDataHeader)
		if !isFile {
			return nil, errors.New("vyos: a file of the generate commands can't be read")
		}
		*look.found = strings.Contains(data, look.text)
	}
	commands.OpenVPNClientTLSKey = commands.OpenVPNClientTLSKey && commands.OpenVPNClient
	return &commands, nil
}
