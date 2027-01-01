package api

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"maps"
	"net"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/mask"
	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// VyOS builds a shell line from the words of a generate command. So the names
// have to exist and to fit commandWord, and an address has to fit hostName.
var (
	commandWord = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.-]*$`)
	hostName    = regexp.MustCompile(`^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*$`)
	// numericEnd is the end of a mistyped IPv4 address.
	numericEnd = regexp.MustCompile(`(^|\.)[0-9]+$`)
)

func isServerAddress(text string) bool {
	return net.ParseIP(text) != nil || (len(text) <= 253 && hostName.MatchString(text) && !numericEnd.MatchString(text))
}

const (
	badServerAddress = "Enter the address of the router as an IP address or a name, such as vpn.example.com."
	cantGenerate     = "This version of VyOS can't create this file."
	waitsForConfirm  = "The router has a change that isn't in its history. If it waits for its confirmation, keep it or wait until VyOS has undone it. Otherwise, commit any change. Then try again."
)

// refuseUnconfirmed returns an error if a commit-confirm is pending: the file
// could then be from a configuration that VyOS undoes. VyOS archives a change
// only once it is confirmed. Without that history, only the log tells, and a
// timer can be missed. That is harmless: the commit after a generate command
// neither stops the timer nor archives the change.
func (s *Server) refuseUnconfirmed(ctx context.Context) error {
	_, err := s.readBackup(ctx)
	if err == nil {
		return nil
	}
	if !errors.Is(err, errBackupOutdated) {
		started, err := s.VyOS.ConfirmTimerStarted(ctx, maxConfirmSeconds*time.Second)
		if err != nil || !started {
			return nil
		}
	}
	return pkigen.InputError(waitsForConfirm)
}

// writeGenerateError answers with an InputError, or like handleVyOSError.
func (s *Server) writeGenerateError(w http.ResponseWriter, action string, err error) {
	var inputError pkigen.InputError
	if errors.As(err, &inputError) {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	s.handleVyOSError(w, action, err)
}

// --- OpenVPN ---

type clientCertificate struct {
	Name string `json:"name"`
	// Problem says why no client can connect with it.
	Problem string `json:"problem,omitempty"`
}

type openVPNClientsResponse struct {
	// Problem says why there is no file for any client of this server.
	Problem      string              `json:"problem,omitempty"`
	Certificates []clientCertificate `json:"certificates"`
}

// openVPNServer is a server on the router and the certificates of the PKI.
type openVPNServer struct {
	*pkigen.VPNServer
	node         map[string]any
	certificates map[string]any
	hasTLSKey    bool
}

// handleOpenVPNClients says which certificates of the router a client of an
// OpenVPN server can have in its file.
func (s *Server) handleOpenVPNClients(w http.ResponseWriter, r *http.Request) {
	response := openVPNClientsResponse{Certificates: []clientCertificate{}}
	server, err := s.readOpenVPNServer(r.Context(), r.PathValue("name"))
	var problem pkigen.InputError
	if errors.As(err, &problem) {
		response.Problem = problem.Error()
		writeJSON(w, http.StatusOK, response)
		return
	}
	if err != nil {
		s.handleVyOSError(w, "fetching the OpenVPN server", err)
		return
	}
	for _, name := range slices.Sorted(maps.Keys(server.certificates)) {
		certificate := clientCertificate{Name: name}
		if err := server.checkClient(name); err != nil {
			certificate.Problem = err.Error()
		}
		response.Certificates = append(response.Certificates, certificate)
	}
	writeJSON(w, http.StatusOK, response)
}

type openVPNClientFileRequest struct {
	Certificate string `json:"certificate"`
	// Address is where the client reaches the router.
	Address  string `json:"address"`
	Password string `json:"password"`
}

// handleOpenVPNClientFile returns the file with which a client connects to an
// OpenVPN server. It has the private key of the client, so this asks for the
// password and logs like handlePKIExport.
func (s *Server) handleOpenVPNClientFile(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var req openVPNClientFileRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	user, _ := auth.UserFromContext(r.Context())
	// Not 401, which the frontend takes for the end of the session.
	if !s.verifyPassword(w, r, user, req.Password, http.StatusForbidden, "Wrong password.") {
		return
	}
	if !isServerAddress(req.Address) {
		writeError(w, http.StatusBadRequest, badServerAddress)
		return
	}
	name := r.PathValue("name")
	file, err := s.openVPNClientFile(r.Context(), name, req)
	if err != nil {
		s.writeGenerateError(w, "creating the file", err)
		return
	}
	s.Logger.Warn("OpenVPN client file downloaded", "user", user, "interface", name, "certificate", req.Certificate)
	writeJSON(w, http.StatusOK, downloadResponse{FileName: req.Certificate + ".ovpn", Content: file})
}

func (s *Server) openVPNClientFile(ctx context.Context, name string, req openVPNClientFileRequest) (string, error) {
	server, err := s.readOpenVPNServer(ctx, name)
	if err != nil {
		return "", err
	}
	if err := server.checkClient(req.Certificate); err != nil {
		return "", pkigen.InputError(fmt.Sprintf("%s can't be used. %s", req.Certificate, err))
	}
	out, err := s.VyOS.Generate(ctx, []string{
		"openvpn", "client-config", "interface", name, "ca", server.RootCA, "certificate", req.Certificate,
	}, s.refuseUnconfirmed)
	if err != nil {
		return "", err
	}
	return openVPNFile(out, req.Address, server.hasTLSKey)
}

// readOpenVPNServer returns an InputError if clients can't connect to the
// server with a file of VyOS.
func (s *Server) readOpenVPNServer(ctx context.Context, name string) (*openVPNServer, error) {
	if !commandWord.MatchString(name) {
		return nil, pkigen.InputError("There is no such OpenVPN server on the router.")
	}
	node, err := s.readSecretNode(ctx, []string{"interfaces", "openvpn", name}, "its OpenVPN interface")
	if err != nil {
		return nil, err
	}
	if node["mode"] != "server" {
		return nil, pkigen.InputError("There is no such OpenVPN server on the router.")
	}
	tls, _ := node["tls"].(map[string]any)
	can := s.Options.GenerateCommands()
	server := &openVPNServer{node: node, hasTLSKey: tls["crypt-key"] != nil || tls["auth-key"] != nil}
	if !can.OpenVPNClient {
		return nil, pkigen.InputError(cantGenerate)
	}
	if server.hasTLSKey && !can.OpenVPNClientTLSKey {
		return nil, pkigen.InputError("This version of VyOS leaves the tls-crypt or tls-auth key of the server out of the file, so the client couldn't connect.")
	}
	settings, _ := node["server"].(map[string]any)
	if settings["mfa"] != nil {
		return nil, pkigen.InputError("The server asks its clients for one-time codes, and VyOS leaves that out of the file.")
	}

	root, err := s.readPKI(ctx)
	if err != nil {
		return nil, err
	}
	server.certificates, _ = root["certificate"].(map[string]any)
	ownName, _ := tls["certificate"].(string)
	own, _ := server.certificates[ownName].(map[string]any)
	if own["acme"] != nil {
		return nil, pkigen.InputError("The certificate of the server was requested with ACME, and VyOS keeps those outside of its configuration. Use one from a CA of your own.")
	}
	certificate, _ := own["certificate"].(string)
	server.VPNServer, err = pkigen.ParseVPNServer(
		certificate, pkiCAs(root), configValues(tls["ca-certificate"]), configValues(tls["peer-fingerprint"]), time.Now())
	if err != nil {
		return nil, err
	}
	if !commandWord.MatchString(server.RootCA) {
		return nil, pkigen.InputError(fmt.Sprintf("The name of the CA %s has characters that this app doesn't pass on to a command.", server.RootCA))
	}
	return server, nil
}

// pkiCAs returns the certificates of all CAs by their name.
func pkiCAs(root map[string]any) map[string]string {
	cas := map[string]string{}
	entries, _ := root["ca"].(map[string]any)
	for name, raw := range entries {
		ca, _ := raw.(map[string]any)
		cas[name], _ = ca["certificate"].(string)
	}
	return cas
}

// checkClient says why a client can't connect with this certificate.
func (o *openVPNServer) checkClient(name string) error {
	entry, exists := o.certificates[name].(map[string]any)
	if !exists {
		return pkigen.InputError("There is no certificate with this name on the router.")
	}
	if !commandWord.MatchString(name) {
		return pkigen.InputError("Its name has characters that this app doesn't pass on to a command.")
	}
	if entry["acme"] != nil {
		return pkigen.InputError("It was requested with ACME.")
	}
	if entry["revoke"] != nil {
		return pkigen.InputError("It is marked as revoked.")
	}
	certificate, _ := entry["certificate"].(string)
	private, _ := entry["private"].(map[string]any)
	key, _ := private["key"].(string)
	commonName, err := o.CheckClient(certificate, key, time.Now())
	if err != nil {
		return err
	}
	settings, _ := o.node["server"].(map[string]any)
	clients, _ := settings["client"].(map[string]any)
	client, hasSettings := clients[commonName].(map[string]any)
	if client["disable"] != nil {
		return pkigen.InputError("The server rejects it: its client settings are disabled.")
	}
	if settings["reject-unconfigured-clients"] != nil && !hasSettings {
		return pkigen.InputError(fmt.Sprintf("The server only accepts clients with settings of their own. Add some for %s.", commonName))
	}
	return nil
}

var (
	openVPNRemote = regexp.MustCompile(`(?m)^remote \S+ (\d+)$`)
	// OpenVPN doesn't start with several ciphers here. It uses data-ciphers,
	// which has the same ones.
	openVPNCiphers = regexp.MustCompile(`(?m)^cipher \S+:\S+\n`)
)

// openVPNFile puts the address into what VyOS has created.
func openVPNFile(out, address string, hasTLSKey bool) (string, error) {
	isComplete := len(openVPNRemote.FindAllString(out, -1)) == 1 &&
		(!hasTLSKey || strings.Contains(out, "\n</tls-crypt>") || strings.Contains(out, "\n</tls-auth>"))
	for _, part := range []string{"\n</ca>", "\n</cert>", "\n</key>"} {
		isComplete = isComplete && strings.Contains(out, part)
	}
	if !isComplete {
		// Not with the output, which can have a key in it.
		return "", errors.New("the output of VyOS isn't a file for a client")
	}
	out = openVPNRemote.ReplaceAllString(out, "remote "+address+" $1")
	out = openVPNCiphers.ReplaceAllString(out, "")
	return strings.TrimSpace(out) + "\n", nil
}

// --- IPsec ---

type ipsecProfileRequest struct {
	Connection string `json:"connection"`
	// System is "ios", also for macOS, or "windows".
	System string `json:"system"`
	// Address is where the client reaches the router.
	Address string `json:"address"`
}

// handleIPsecProfile returns the settings for the built-in VPN client of a
// system. There is nothing secret in them: users enter their password.
func (s *Server) handleIPsecProfile(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var req ipsecProfileRequest
	if err := decodeJSON(w, r, &req); err != nil || (req.System != "ios" && req.System != "windows") {
		writeError(w, http.StatusBadRequest, "malformed request")
		return
	}
	if !isServerAddress(req.Address) {
		writeError(w, http.StatusBadRequest, badServerAddress)
		return
	}
	content, err := s.ipsecProfile(r.Context(), req)
	if err != nil {
		s.writeGenerateError(w, "creating the profile", err)
		return
	}
	extension := map[string]string{"ios": ".mobileconfig", "windows": ".ps1"}[req.System]
	writeJSON(w, http.StatusOK, downloadResponse{FileName: req.Connection + extension, Content: content})
}

type ipsecProfileInfo struct {
	// Problems says why there is no profile for a system.
	Problems map[string]string `json:"problems"`
	// WindowsAddresses are the addresses that Windows accepts, because they are in
	// the certificate of the router, without wildcards.
	WindowsAddresses []string `json:"windowsAddresses"`
}

// handleIPsecProfileInfo says for which systems a connection can have a profile.
func (s *Server) handleIPsecProfileInfo(w http.ResponseWriter, r *http.Request) {
	info := ipsecProfileInfo{Problems: map[string]string{}, WindowsAddresses: []string{}}
	server, err := s.readIPsecServer(r.Context(), r.PathValue("connection"))
	var problem pkigen.InputError
	if errors.As(err, &problem) {
		info.Problems["ios"], info.Problems["windows"] = problem.Error(), problem.Error()
		writeJSON(w, http.StatusOK, info)
		return
	}
	if err != nil {
		s.handleVyOSError(w, "fetching the IPsec connection", err)
		return
	}
	if err := server.checkApple(); err != nil {
		info.Problems["ios"] = err.Error()
	}
	addresses, wildcards := server.windowsAddresses()
	info.WindowsAddresses = append(info.WindowsAddresses, addresses...)
	if len(addresses)+len(wildcards) == 0 {
		info.Problems["windows"] = noWindowsAddress
	}
	writeJSON(w, http.StatusOK, info)
}

// ipsecServer is a connection on the router and the certificate for it.
type ipsecServer struct {
	node  map[string]any
	names *pkigen.ServerNames
	// untrusted says why Apple devices don't trust the certificate, if so.
	untrusted error
}

// readIPsecServer returns an InputError if the profiles of VyOS don't fit the
// connection on any system.
func (s *Server) readIPsecServer(ctx context.Context, connection string) (*ipsecServer, error) {
	const missing = pkigen.InputError("There is no such connection on the router.")
	if !commandWord.MatchString(connection) {
		return nil, missing
	}
	node, err := s.readSecretNode(ctx, []string{"vpn", "ipsec", "remote-access", "connection", connection}, "its IPsec connection")
	if err != nil {
		return nil, err
	}
	if node == nil {
		return nil, missing
	}
	if err := checkIPsecLogin(node); err != nil {
		return nil, err
	}
	root, err := s.readPKI(ctx)
	if err != nil {
		return nil, err
	}
	login, _ := node["authentication"].(map[string]any)
	x509, _ := login["x509"].(map[string]any)
	name, _ := x509["certificate"].(string)
	certificates, _ := root["certificate"].(map[string]any)
	entry, _ := certificates[name].(map[string]any)
	if acme, ok := entry["acme"].(map[string]any); ok {
		// VyOS keeps the certificate itself outside of its configuration.
		return &ipsecServer{node: node, names: &pkigen.ServerNames{DNS: configValues(acme["domain-name"])}}, nil
	}
	certificate, _ := entry["certificate"].(string)
	names, err := pkigen.ParseServerNames(certificate, time.Now())
	if err != nil {
		return nil, err
	}
	untrusted := pkigen.CheckTrust(certificate, pkiCAs(root), configValues(x509["ca-certificate"]), time.Now())
	return &ipsecServer{node, names, untrusted}, nil
}

func (s *Server) ipsecProfile(ctx context.Context, req ipsecProfileRequest) (string, error) {
	can := s.Options.GenerateCommands()
	if (req.System == "ios" && !can.IPsecProfileIOS) || (req.System == "windows" && !can.IPsecProfileWindows) {
		return "", pkigen.InputError(cantGenerate)
	}
	server, err := s.readIPsecServer(ctx, req.Connection)
	if err != nil {
		return "", err
	}
	if req.System == "ios" {
		// The address doesn't have to be in the certificate: the profile also has
		// the name of the router, and the devices check that.
		if err := server.checkApple(); err != nil {
			return "", err
		}
	} else if !server.names.HasAddress(req.Address) {
		valid, wildcards := server.windowsAddresses()
		if len(valid)+len(wildcards) == 0 {
			return "", pkigen.InputError(noWindowsAddress)
		}
		for _, wildcard := range wildcards {
			valid = append(valid, "a name that fits "+wildcard)
		}
		return "", pkigen.InputError(fmt.Sprintf("Windows refuses the router at %s, because its certificate is for other names. Use one of these as the address: %s. Windows only accepts an IP address that is a DNS name or the common name there.",
			req.Address, strings.Join(valid, ", ")))
	}
	node := server.node
	out, err := s.VyOS.Generate(ctx, []string{
		"ipsec", "profile", req.System + "-remote-access", req.Connection, "remote", req.Address,
	}, s.refuseUnconfirmed)
	if err != nil {
		return "", err
	}
	_, profile, _ := strings.Cut(out, "==== <snip> ====\n")
	profile, _, isComplete := strings.Cut(profile, "==== </snip> ====")
	if !isComplete {
		return "", s.ipsecProfileProblem(out, node, req.System)
	}
	profile = strings.TrimSpace(profile) + "\n"
	ikeGroup, _ := node["ike-group"].(string)
	ike, err := s.readSecretNode(ctx, []string{"vpn", "ipsec", "ike-group", ikeGroup}, "its IKE group")
	if err != nil {
		return "", err
	}
	espGroup, _ := node["esp-group"].(string)
	esp, err := s.readSecretNode(ctx, []string{"vpn", "ipsec", "esp-group", espGroup}, "its ESP group")
	if err != nil {
		return "", err
	}
	proposals, _ := ike["proposal"].(map[string]any)
	if req.System == "ios" {
		login, _ := node["authentication"].(map[string]any)
		localID, _ := login["local-id"].(string)
		// VyOS writes the common name, which doesn't have to be one of the
		// alternative names. Apple devices ignore it since iOS 13.
		profile = appleServerName.ReplaceAllString(profile, "${1}"+localID)
		return appleProfile(profile, pfsGroup(esp, proposals), proposals)
	}
	// On a PC without this connection, the command would show an error.
	profile = windowsRemove.ReplaceAllString(profile, "$0 -ErrorAction SilentlyContinue")
	return profile, checkWindowsProfile(profile, pfsGroup(esp, proposals), proposals)
}

// pfsGroup returns the DH group that the router wants for ESP, or "" without
// PFS. It is that of the first IKE proposal unless PFS has one of its own, also if
// another proposal is the one in the profile.
func pfsGroup(esp, ikeProposals map[string]any) string {
	switch pfs, _ := esp["pfs"].(string); pfs {
	case "disable":
		return ""
	case "", "enable":
		numbers := slices.SortedFunc(maps.Keys(ikeProposals), func(a, b string) int {
			x, _ := strconv.Atoi(a)
			y, _ := strconv.Atoi(b)
			return x - y
		})
		if len(numbers) > 0 {
			first, _ := ikeProposals[numbers[0]].(map[string]any)
			if group, ok := first["dh-group"].(string); ok {
				return group
			}
		}
		// The default of VyOS.
		return "2"
	default:
		return strings.TrimPrefix(pfs, "dh-group")
	}
}

// checkIPsecLogin refuses what the profiles of VyOS don't fit. They always have
// a certificate for the router, and a user name and password for the client.
func checkIPsecLogin(node map[string]any) error {
	login, _ := node["authentication"].(map[string]any)
	if login["server-mode"] == "pre-shared-secret" {
		return pkigen.InputError("The profiles of VyOS only work if the router proves who it is with a certificate (x509), and this connection uses a pre-shared secret.")
	}
	if mode := login["client-mode"]; mode != nil && mode != "eap-mschapv2" && mode != "eap-radius" {
		return pkigen.InputError(fmt.Sprintf("The profiles of VyOS only work if clients sign in with a user name and password (eap-mschapv2 or eap-radius), and this connection uses %s.", mode))
	}
	return nil
}

const noWindowsAddress = "Windows compares the address with the certificate of the router, and there is no DNS name of the router in it. Generate one under PKI with that name as an alternative name."

// windowsAddresses returns what Windows can connect to. A common name can also be
// a title, such as “My Router”, which is no address.
func (i *ipsecServer) windowsAddresses() (addresses, wildcards []string) {
	for _, name := range i.names.Addresses() {
		if parent, isWildcard := strings.CutPrefix(name, "*."); isWildcard && isServerAddress(parent) {
			wildcards = append(wildcards, name)
		} else if isServerAddress(name) {
			addresses = append(addresses, name)
		}
	}
	return addresses, wildcards
}

// checkApple refuses a name of the router that isn't in its certificate, and a
// certificate that the devices don't trust. The profile has the name, and they
// compare them.
func (i *ipsecServer) checkApple() error {
	login, _ := i.node["authentication"].(map[string]any)
	name, _ := login["local-id"].(string)
	if i.names.HasIdentity(name) {
		return i.untrusted
	}
	valid := i.names.Identities()
	if len(valid) == 0 {
		return pkigen.InputError("The certificate of the router has no alternative names, and Apple devices need one. Generate another one under PKI.")
	}
	advice := fmt.Sprintf("Enter one of these in the connection and commit that: %s.", strings.Join(valid, ", "))
	// VyOS would write "VyOS" into the profile.
	if name == "" {
		return pkigen.InputError("Apple devices need the “Name of this router”. " + advice)
	}
	return pkigen.InputError(fmt.Sprintf("Apple devices refuse the router, because its certificate isn't for %s, the “Name of this router”. %s", name, advice))
}

const (
	appleCiphers = "Apple devices know the ciphers aes128gcm128, aes256gcm128, aes128, aes256 and chacha20poly1305, the hashes sha256, sha384 and sha512, and the DH groups 14 to 21, 31 and 32."
	// The commands of VyOS mix up the settings for IKE and ESP, and know no
	// valid name for other hashes or for ciphers without GCM.
	windowsCiphers = "With the commands of VyOS, Windows needs the same cipher for IKE and ESP, either aes128gcm128 or aes256gcm128, the hash sha256 for both, and DH group 14, 19 or 20."
)

func cipherHint(system string) string {
	if system == "windows" {
		return windowsCiphers
	}
	return appleCiphers
}

var (
	proposalQuestion = regexp.MustCompile(`Select one of the above (IKE|ESP) groups`)
	noProposal       = regexp.MustCompile(`(?m)^None of the configured (IKE|ESP) +proposals`)
	badPFSGroup      = regexp.MustCompile(`(?m)^The PFS group configured`)
)

// ipsecProfileProblem explains the output of VyOS if it is no profile.
func (s *Server) ipsecProfileProblem(out string, node map[string]any, system string) error {
	group := func(kind string) string {
		return fmt.Sprintf("%s group %s", kind, node[strings.ToLower(kind)+"-group"])
	}
	if found := proposalQuestion.FindStringSubmatch(out); found != nil {
		return pkigen.InputError(fmt.Sprintf("The profile can only have one proposal, but several of the %s fit. Leave only one of those, or give this connection a group of its own. %s", group(found[1]), cipherHint(system)))
	}
	if found := noProposal.FindStringSubmatch(out); found != nil {
		return pkigen.InputError(fmt.Sprintf("No proposal of the %s fits. Add one with a cipher, a hash and, for IKE, a DH group. %s", group(found[1]), cipherHint(system)))
	}
	if badPFSGroup.MatchString(out) {
		return pkigen.InputError(fmt.Sprintf("The PFS group of the %s doesn't fit. %s", group("ESP"), cipherHint(system)))
	}
	s.Logger.Error("VyOS could not create an IPsec profile", "output", mask.RedactLog(out))
	return errors.New("the output of VyOS isn't a profile")
}

// checkPRF refuses a proposal whose PRF isn't that of its hash: the router insists
// on it, and VyOS leaves it out of the files.
func checkPRF(number string, proposal map[string]any) error {
	prf, _ := proposal["prf"].(string)
	matching := fmt.Sprintf("prf%s", proposal["hash"])
	if prf == "" || prf == matching {
		return nil
	}
	return pkigen.InputError(fmt.Sprintf("IKE proposal %s has the PRF %s, and VyOS leaves that out of the file, so the client couldn't connect. Set the PRF of the proposal to “From the hash” or %s.", number, prf, matching))
}

var (
	appleIKE = regexp.MustCompile(`(?s)<key>IKESecurityAssociationParameters</key>.*?<key>EncryptionAlgorithm</key>\s*<string>([^<]+)</string>` +
		`.*?<key>IntegrityAlgorithm</key>\s*<string>([^<]+)</string>.*?<key>DiffieHellmanGroup</key>\s*<integer>(\d+)</integer>`)
	// The names of VyOS for what its script writes into the profile.
	appleCipherNames = map[string]string{
		"3DES": "3des", "AES-128": "aes128", "AES-256": "aes256", "AES-128-GCM": "aes128gcm128", "AES-256-GCM": "aes256gcm128", "ChaCha20Poly1305": "chacha20poly1305",
	}
	appleHashNames = map[string]string{"SHA1-96": "sha1", "SHA1-160": "sha1_160", "SHA2-256": "sha256", "SHA2-384": "sha384", "SHA2-512": "sha512"}

	appleServerName = regexp.MustCompile(`(<key>ServerCertificateCommonName</key>\s*<string>)[^<]*`)

	appleESPGroup  = regexp.MustCompile(`(?s)(<key>ChildSecurityAssociationParameters</key>.*?<key>DiffieHellmanGroup</key>\s*<integer>)\d+`)
	appleDHGroups  = []string{"14", "15", "16", "17", "18", "19", "20", "21", "31", "32"}
	windowsDHNames = map[string]string{"1": "Group1", "2": "Group2", "14": "Group14", "19": "ECP256", "20": "ECP384", "24": "Group24"}
	// Without PFS, the group is "".
	windowsPFSNames = map[string]string{"": "None", "1": "PFS1", "2": "PFS2", "14": "PFS2048", "19": "ECP256", "20": "ECP384", "24": "PFS24"}
)

// appleProfile corrects the DH group for ESP, where VyOS writes that of IKE. The
// connection would work until it has to agree on new keys.
//
// It refuses a profile that isn't XML: VyOS writes names from certificates into
// it as they are.
func appleProfile(profile, pfsGroup string, ikeProposals map[string]any) (string, error) {
	found := appleIKE.FindStringSubmatch(profile)
	if found == nil {
		return "", errors.New("the profile of VyOS has no settings for IKE")
	}
	isKnown := false
	for number, raw := range ikeProposals {
		proposal, _ := raw.(map[string]any)
		if proposal["encryption"] == appleCipherNames[found[1]] && proposal["hash"] == appleHashNames[found[2]] && proposal["dh-group"] == found[3] {
			isKnown = true
			if err := checkPRF(number, proposal); err != nil {
				return "", err
			}
		}
	}
	if !isKnown {
		return "", errors.New("the profile of VyOS has settings for IKE that no proposal has")
	}
	if pfsGroup != "" {
		if !slices.Contains(appleDHGroups, pfsGroup) {
			return "", pkigen.InputError(fmt.Sprintf("The router wants DH group %s for ESP. Set PFS of the ESP group to another one. %s", pfsGroup, appleCiphers))
		}
		if !appleESPGroup.MatchString(profile) {
			return "", errors.New("the profile of VyOS has no DH group for ESP")
		}
		profile = appleESPGroup.ReplaceAllString(profile, "${1}"+pfsGroup)
	}
	decoder := xml.NewDecoder(strings.NewReader(profile))
	for {
		_, err := decoder.Token()
		if err == io.EOF {
			return profile, nil
		}
		if err != nil {
			return "", pkigen.InputError("VyOS has created a profile that Apple devices can't read. That happens if the common name of a certificate or CA has a sign like & or < in it.")
		}
	}
}

var windowsRemove = regexp.MustCompile(`(?m)^Remove-VpnConnection .*$`)

var windowsSettings = regexp.MustCompile(
	` -AuthenticationTransformConstants GCMAES(128|256) -CipherTransformConstants (\S+) -EncryptionMethod (\S+) -IntegrityCheckMethod SHA256 -PfsGroup (\S+) -DHGroup (\S+) `)

func checkWindowsProfile(profile, pfsGroup string, ikeProposals map[string]any) error {
	if found := windowsSettings.FindStringSubmatch(profile); found != nil && found[2] == found[3] {
		if found[4] != windowsPFSNames[pfsGroup] {
			return pkigen.InputError("The commands that VyOS creates for this connection don't work: the router takes the DH group for ESP from the first IKE proposal, but Windows uses another one. Set PFS of the ESP group to a DH group, 14, 19 or 20.")
		}
		// The hash in the commands is that of ESP, so look for the whole IKE proposal.
		for number, raw := range ikeProposals {
			proposal, _ := raw.(map[string]any)
			group, _ := proposal["dh-group"].(string)
			if proposal["encryption"] == "aes"+found[1]+"gcm128" && proposal["hash"] == "sha256" && windowsDHNames[group] == found[5] {
				return checkPRF(number, proposal)
			}
		}
	}
	return pkigen.InputError("The commands that VyOS creates for this connection don't work. " + windowsCiphers)
}

// readSecretNode returns a node of the configuration, or nil if it is missing.
// Its errors leave out what VyOS answered, because that can contain a secret.
func (s *Server) readSecretNode(ctx context.Context, path []string, what string) (map[string]any, error) {
	tree, err := s.VyOS.ShowConfig(ctx, path)
	if vyos.IsEmptyPath(err) {
		return nil, nil
	}
	var apiErr *vyos.APIError
	if errors.As(err, &apiErr) {
		return nil, &vyos.APIError{StatusCode: apiErr.StatusCode, Message: "VyOS can't show " + what}
	}
	if err != nil {
		return nil, err
	}
	node, _ := tree.(map[string]any)
	return node, nil
}

// configValues returns the values of a leaf that can have several. VyOS returns
// a single one like that of any other leaf.
func configValues(node any) []string {
	values, isList := node.([]any)
	if !isList {
		values = []any{node}
	}
	var texts []string
	for _, value := range values {
		if text, ok := value.(string); ok {
			texts = append(texts, text)
		}
	}
	return texts
}
