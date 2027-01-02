# Get started

This guide walks through running VyOS Client as a container on VyOS itself,
end to end: enabling the API, deploying the container, and logging in.

> **Supported VyOS versions:** rolling and Stream. The LTS versions 1.4 and
> 1.5 are not supported. See
> [architecture.md](architecture.md#tested-against) for the tested builds.

## 1. Enable the VyOS HTTPS API

VyOS Client talks to VyOS exclusively over its own HTTPS REST API — the
same one you'd use for any other automation. On the VyOS console/SSH:

```
configure
set service https api rest
set service https api keys id vyos-client key 'CHANGE-ME-TO-A-LONG-RANDOM-VALUE'
commit
save
```

Generate a real random value for the key — anything that can call this API
with it has full configuration access (VyOS API keys aren't scoped to
specific operations or paths). A password manager's "generate password"
feature, or `openssl rand -hex 32`, both work fine.

If you don't already have a TLS certificate bound to `service https`,
VyOS will auto-generate a self-signed one. That's fine here: the examples in
step 3 set `VYOS_API_INSECURE_SKIP_VERIFY`, so that VyOS Client accepts it on
the connection inside the router. Over a network, that isn't safe, see
[security.md](security.md#the-connection-to-the-vyos-api).

## 2. (Optional) Choose how you'll log in

By default (`AUTH_MODE=vyos-users`, no configuration needed), VyOS Client
logs you in with a real local VyOS user's own password — the same
`system login user <name>` account you already use for the CLI/SSH,
read via the API key from step 1. If you already have such a user (every
VyOS install has at least one), **skip this step and go straight to step
3** — there's nothing to generate.

If you'd rather use a single shared UI account independent of VyOS's own
user database instead — useful as a break-glass login that doesn't
depend on VyOS's API being reachable, or if you don't want VyOS Client
login tied to real router accounts at all — set `AUTH_MODE=static` and
generate a bcrypt hash for a chosen password. Never put the plaintext
password into VyOS's own config, since `show configuration` does not
mask arbitrary container environment values:

```sh
docker run --rm ghcr.io/walnuss0815/vyos-client:latest hash-password
Password: ********
$2a$10$N/PWSTvPq41SstHSaMTAQuiy/RhmgGlIKwQcWgmpGMbr975/E2DoG
```

(Any OCI runtime works here, not just `docker` — this just runs the
binary's `hash-password` subcommand once and exits.)

See [security.md](security.md#why-not-vyos-login-credentials) for the
full design rationale behind both modes, including their trade-offs.

## 3. Deploy the container

### Pull the image

Each release is published as a container image at
`ghcr.io/walnuss0815/vyos-client`. The GitHub releases page has no separate
download. VyOS doesn't pull images on commit, so pull it first, in
operational mode:

<!-- x-release-please-start-version -->
```
add container image ghcr.io/walnuss0815/vyos-client:3.2.0
show container image
```
<!-- x-release-please-end -->

### Configure it

Two networking options are documented, depending on how isolated you want
the container to be:

- **[Host networking](../deploy/container-config-examples/host-networking.txt)**
  (recommended default): simplest, guaranteed to reach the API regardless
  of `listen-address` restrictions.
- **[Dedicated bridge network](../deploy/container-config-examples/bridge-networking.txt)**:
  more isolated, with two extra prerequisites (the bridge gateway address
  must be reachable by `service https`, and VyOS must track connections, see
  the comments in the file). Set your LAN address in its `port https
  listen-address` line: without it the UI is published on every address of
  the router, WAN included. If you used an older copy of the example, run
  `set container name vyos-client port https listen-address '<LAN address>'`,
  `commit` and `save`.

Copy the relevant file's commands into VyOS configure mode, filling in the
placeholders (`<GENERATE-A-LONG-RANDOM-KEY>` must match what you set in
step 1; use a different value for `SESSION_SECRET`). If you opted into
`AUTH_MODE=static` in step 2, also uncomment and fill in the
`UI_ADMIN_USER`/`UI_ADMIN_PASSWORD_HASH` lines (the latter is the output
of step 2). Then:

```
commit
save
```

Check it came up:

```
show container
show container log vyos-client
```

## 4. Log in

Browse to `https://<router-ip>:<listen-port>/` (port `8443` in the example
configs above). Your browser will warn about the self-signed certificate
unless you've bound a real one — that's expected for a first run; see
[security.md](security.md#tls) to fix it properly.

Log in with any existing `system login user` account's own username and
password (the default `vyos-users` auth mode from step 2) — or with
`UI_ADMIN_USER` and the password you hashed, if you opted into
`AUTH_MODE=static` instead.

## 5. Tour

The menu has the Dashboard and four groups.

**Search** — above the menu, the magnifier on a phone, or Ctrl+K (Cmd+K on a
Mac). It finds pages, also by other words such as "port forwarding", and
entries of the configuration by name, address or description. A result opens
the page of the entry, or its place in the Config Tree if it has none.
Queued changes, passwords and keys are not found.

**Dashboard** — VyOS version, uptime, CPU, memory, storage and the number of
connections, live charts, and the physical and VLAN interfaces.

If something is wrong, such as a container that isn't running or a VPN tunnel
that is down, a red bar below every page says so. It opens to a list with links.

**Network**

- **Interfaces** — live state, the devices in the networks (neighbors), of which each
  can get a fixed ARP entry, such as for Wake-on-LAN from another network, and
  the settings of Ethernet, bonding and bridge interfaces with their VLANs,
  WireGuard, OpenVPN, PPPoE, and VRFs. For a new WireGuard device such as a phone, the app
  creates the keys and shows the configuration once, as a QR code and a file.
  It works after the commit, if the firewall lets the port in.
  OpenVPN can be a server, a client or one side of a site-to-site tunnel. Add the
  certificates under PKI first. A server has a table of its clients: who is
  connected, fixed addresses and the networks behind them. “Create client file” downloads
  the file for a new client, with its private key.
  A bridge works like a managed switch if you switch on "VLAN-aware": each member gets
  its untagged and tagged VLANs. The addresses of the bridge itself are in VLAN 1, so
  at least one member has to carry it. Otherwise you can't reach them anymore.
  For the internet connection, choose `dhcp` as the address of a port or VLAN, or
  add a PPPoE connection. Both can ask the provider for IPv6 addresses and give
  each of your networks a part of them.
  The last tabs are the types that are needed less often: tunnels without encryption
  (GRE, IPIP, 6in4 from a tunnel broker, VXLAN, GENEVE and L2TPv3), MACsec to encrypt
  a cable, VTI for IPsec, virtual cards and cables, Wi-Fi, mobile modems and an SSTP
  client.
  For Wi-Fi, choose the country first. The page shows which devices are connected. To
  have Wi-Fi and LAN in one network, put both into a bridge.
  After you have added the tunnel of a broker, add the static route `::/0` through it.
  For a VLAN in a VLAN (QinQ), open that group at the end of "Add VLAN".
- **Protocols** — live routes, static routes, also in other routing tables, failover
  routes, BGP with filters for each neighbor, OSPF and OSPFv3, all of them also for
  each VRF.
  To connect two VRFs, or a VRF and the router, switch on BGP for both, add
  "connected" to their redistribution, and choose the other one under Networks,
  "Routes from other VRFs". The page says what is still missing.
  For a second internet line that takes over when the first one fails, add a failover
  route: give each line an address on the internet to check, a different one for each,
  and a source NAT rule.
  BFD notices within a second that a neighbor is gone. Devices at home may need the IGMP
  proxy, which brings the TV channels of your provider (IPTV) into your networks. The
  page of the proxy names the firewall rules it needs. RIP, RIPng, IS-IS, OpenFabric,
  Babel and RPKI are there too, but a home network rarely needs them. RPKI only changes
  something together with a route map that matches the RPKI state. PIM routes multicast
  between several networks of your own with several routers. Enter the same rendezvous
  point on all of them.
  MPLS with LDP, segment routing and traffic engineering are for networks of providers.
- **Load Balancing** — WAN spreads outgoing traffic over several uplinks,
  HAProxy spreads incoming requests over several servers.
- **QoS** — policies, the interfaces that use them, and match groups. Shows how
  much each class of a Shaper or CAKE policy sends and drops. To shape downloads too,
  redirect them to an input interface (Interfaces > Input), which explains the steps.
- **High Availability** — VRRP, virtual servers and conntrack-sync.

**Security**

- **Firewall** — zones with a table of the traffic between them, rulesets
  whose rules you can move and renumber, groups with what uses them, and global options.
  A default ruleset in a zone saves you one for each pair of zones.
  A rule can match the connection state, interfaces, addresses, limits, times
  and much more: the list shows everything it matches.
  Rules can also match countries. A database on the router knows their addresses:
  Global Options shows from when it is and where VyOS gets it from.
  Besides fixed groups, there are remote groups, which VyOS loads from a web
  server, such as a block list, and dynamic groups, which rules fill, for example to
  block whoever tries a closed port. A button shows who is in them.
  Under Rulesets, there are also raw rulesets, which drop traffic early or leave it
  untracked, and bridge rulesets, which filter between the ports of a bridge.
  Flowtables make known connections faster, if a rule offloads them there.
- **NAT** — source, destination and static rules, which you can renumber. A button shows the hits of
  source and destination rules, and of those in rulesets. A rule can spread
  connections over several servers or addresses, and match domain names and groups
  of interfaces and devices. NAT66 has the same
  rules for IPv6, which normally needs none. NAT64 lets devices that only have
  IPv6 reach IPv4 servers, together with DNS64 of DNS forwarding. CGNAT is for
  providers: many customers share a few addresses, each with ports of its own.
  Translations lists on request the connections that the router translates now, by
  kind, address, port and protocol, with their traffic if that is turned on under
  System > Connection Tracking.
- **VPN** — IPsec (crypto groups, site-to-site, remote access, settings), DMVPN
  with its hubs and spokes, L2TP, PPTP, SSTP and OpenConnect. Certificates and
  keys come from PKI, also those that are only queued yet. Shows which tunnels are up and who is
  connected, also for WireGuard and OpenVPN. For IPsec remote access with user names and
  passwords, a profile sets up the VPN client of an iPhone, iPad, Mac or Windows PC.
  Windows also needs the CA of the router, which can be downloaded under PKI.
- **Policy** — prefix lists, other lists, also access lists, route maps with all
  conditions and changes, local routes and policy routes, which send some devices
  through a VPN or a second line. The rules of a list can be moved.
- **PKI** — certificate authorities, certificates (also requested with
  ACME), key material and defaults. CAs, server and client certificates,
  revocation lists and keys can be generated, or you enter those that you already
  have. A certificate can be downloaded with its chain and its key. Pre-shared
  keys of IPsec and keys of MACsec have a button for generating too. What the
  other side needs is shown only while the form is open: copy it there. After
  the commit, you can reveal it in the Config Tree with your password.

**Services**

- **Service** — a list of all services that shows which are on, off or
  paused, with a page for each. The DHCP and DHCPv6 servers also show their
  leases and how full each network is. You can make leases static.
  If you have VRFs, choose one at the top of both servers: each can have servers
  of its own, next to those of the router.
  For DHCPv6, choose the interface of each network, and turn on "Get addresses with
  DHCPv6" under Router advertisements: devices don't ask otherwise.
  Networks, subnets, ranges and single devices can have settings for network
  boot, static routes, UniFi and more, and client classes give some devices
  other settings than the rest.
  NTP shows whether the clock is in sync, Dynamic DNS the last result for each
  host name, DNS forwarding how full its cache is, and LLDP the neighbors.
  Under DNS forwarding > Own Records you give devices names, such as
  `nas.home.example.com`. The router then answers for the whole domain: names
  without a record don't exist for your devices, even if they do on the internet.
  SSH shows the fingerprints of the router and the addresses it blocks.
  Monitoring sends values of the router to Prometheus, InfluxDB, Loki, Splunk and
  others. Suricata logs what looks like an attack, but blocks nothing. Config sync
  copies parts of the configuration to a second router. It can overwrite settings
  there, so read the warnings on its page.
  The web proxy blocks and logs websites for devices that are set to use it. To
  block domains for all devices, DNS forwarding is the simpler way. Stunnel adds
  encryption to programs that have none, but never checks who is on the other side.
  The PPPoE and IPoE servers are for providers and dormitories: customers sign in with a
  password, or their devices are known by the MAC address. To connect the
  router itself to a provider, use Interfaces > PPPoE.
  Be careful with the HTTPS API: this app needs it, so use Safe apply for
  changes to it.
- **Container** — containers, networks, registries and images. Images are
  pulled and deleted at once, without a commit.

**System**

- **System** — host name, DNS, time zone and what happens after Safe apply
  isn't confirmed (General), the model, temperatures and disks (Hardware), Users, Syslog, what each commit has changed
  and a way back to it (History), the complete configuration as a file
  (Backup), Power with "Save now" and "Roll back", Images of VyOS itself with a button to check for updates, and
  Upgrades of this app. The Upgrades page only
  exists if it is switched on, see
  [configuration-reference.md](configuration-reference.md). The last tabs are
  needed less often: scheduled tasks, a copy of the configuration on a
  server after each commit, login banners and operators, RADIUS and TACACS+,
  system options such as a proxy and kernel parameters, the table of
  connections with its helpers and timeouts, traffic data for a NetFlow or
  sFlow collector, IP options, and VPP. That is a much faster way to forward
  packets, for lines of 10 Gbit/s and more. The firewall, NAT and QoS don't see
  what it forwards between its network cards: it has ACLs and NAT of its own.
  First reserve CPUs and memory for it under System Options, and restart the router.
  One-time codes are
  set up for each user under Users. SSH, the console and this app ask for them.
- **Diagnostics** — ping, traceroute, the connections of an address, also
  behind NAT, and the processes with the most memory. Ping needs VyOS 2026.11
  or newer.
- **Logs** — of the router and its containers.
- **Files** — reads `/config` and `/var/log`. Off by default.
- **Config Tree** — the entire configuration as an editable tree or as `set`
  commands, for everything without a page of its own. **Import** applies a
  configuration file at once: Merge adds it, Full replace removes everything
  that isn't in it.

[roadmap.md](roadmap.md) lists what each area can't do yet.

### From a change to a saved configuration

1. **Queue changes** in a form only collects the change. Lists mark it as
   new, changed or to be deleted. If you close the tab or open another page
   while a form has input that isn't queued, you are asked first.
2. The bar at the bottom lists what is queued, in words or as VyOS commands.
   You can discard single changes there. **Commit** applies them to the
   running configuration, like `commit` on the command line.
3. **Save configuration** writes the running configuration to
   `/config/config.boot`, like `save`. Without it, changes are lost with the
   next reboot. **Commit & Save** does both.

With **Safe apply**, VyOS undoes a commit unless you click **Keep changes**
in time. Use it for everything that could lock you out. By default the
router **reboots** for this and starts with the last saved configuration, so
earlier unsaved commits are lost too. With `reload` as the setting under
System > General > Safe apply, it restores the previous configuration without
a reboot. The app shows which of the two applies. Until you confirm, or until
60 seconds after the time is up, you can queue changes but not commit, save,
import, restore or roll back. Changes of other users are refused meanwhile and
stay queued.

A commit that fails can still have applied some parts. Newer versions of VyOS
then undo them when the time is up, also with a reboot. The app says so, with
the time left and a button such as **Stop the reboot**. Use it if you can still
reach everything: the parts that were applied stay active, unsaved, and your
changes stay queued. If you have lost access, wait, and the router undoes them.

Until you save, the bar shows what is committed but not saved. **Roll back**
goes back to the last saved configuration, always with Safe apply. The bar
only knows commits from this app and browser. For others, use "Save now" and
"Roll back" under System > Power.

**System > History** lists the commits that VyOS still knows, also those from
the command line. **Show changes** shows what a commit has changed, and
**Restore** goes back to the configuration after it: it shows first what would
change, and Safe apply is on. A restore is a new commit, so it isn't saved by
itself and can be undone from the same list. Passwords and keys are hidden.

### Backup and restore

**System > Backup** downloads the running configuration, also what isn't saved
yet, as a file that VyOS can load again. It contains all passwords and keys in
plain text, so the app asks for your login password again. The page lists what
isn't in it, such as scripts and VPN files in `/config/auth`.

**Restore** replaces the entire configuration with such a file, or with a copy
of `/config/config.boot`. Safe apply is on: if the file has another API key or no
HTTPS API, this app loses its access. VyOS converts a file of another version,
but leaves out what it doesn't know without a message. Look at the changes in
the history afterwards. VyOS accepts files of up to 1 MB by default.

## Upgrade

The [releases page](https://github.com/walnuss0815/vyos-client/releases) lists
the versions and says what is new. Pull the new version by its number, without
the `v` of the release, in operational mode:

```
add container image ghcr.io/walnuss0815/vyos-client:<version>
```

Then set it as the image:

```
configure
set container name vyos-client image 'ghcr.io/walnuss0815/vyos-client:<version>'
commit
save
```

If a new version causes problems, go back to the older one in the same way,
with its number.

### Upgrade in the app

The app can also look for new releases and pull them, under System >
Upgrades. This page is hidden by default. To show it:

```
configure
set container name vyos-client environment SELF_UPGRADE_ENABLED value 'true'
set container name vyos-client environment SELF_UPGRADE_CONTAINER_NAME value 'vyos-client'
commit
save
```

The app restarts, so reload the page.

## Updates of VyOS

VyOS can look for a new version of itself, under System > Images or with
`show system updates`. For this, it needs the address of a file that lists the
versions. Use the one for what your router runs:

- **Rolling**, from VyOS:
  `https://raw.githubusercontent.com/vyos/vyos-nightly-build/current/version.json`
- **Stream**, from this project:
  `https://raw.githubusercontent.com/walnuss0815/vyos-client/main/vyos-stream/version.json`

```
configure
set system update-check url 'https://raw.githubusercontent.com/walnuss0815/vyos-client/main/vyos-stream/version.json'
commit
save
```

In the app, System > Images sets the same address with the choice "Rolling",
"Stream" or "Own address". Before you switch on the automatic check, read
[who you trust with each file](security.md#the-automatic-update-check-of-vyos).

VyOS has no such file for Stream, so this project maintains one. VyOS has nothing
to do with it. It lists the releases on <https://vyos.net/get/stream/> whose ISO
can be downloaded, and links to the servers of VyOS. A new release appears only
after a maintainer has merged it here, so it can take days.

VyOS offers the first version in the file whenever it differs from the running
one, also if it is older. Compare the two before you install it.

System > Images then leads through the update, and the router keeps starting the
old version until you click "Restart into", or "Set as default boot" in the list.
Changes that you save after the install are missing in the new version, so both
show the differences first.

## Troubleshooting

- **The commit warns that the image "does not exist locally"** — VyOS doesn't
  start the container without it. Pull the image with exactly the name and
  tag from the configuration, see [step 3](#pull-the-image), then run
  `restart container vyos-client`.
- **"server is misconfigured (VyOS API key rejected)"** — the
  `VYOS_API_KEY` env var doesn't match a key configured under
  `service https api keys`. Check `show configuration commands | match "api keys"`.
- **"unable to verify credentials right now, try again shortly" at
  login** (only in the default `AUTH_MODE=vyos-users` mode) — the
  backend couldn't ask VyOS's API to check your password, distinct from
  actually getting the password wrong. If the log of the container says
  `failed to verify certificate`, VyOS has its self-signed certificate and
  `VYOS_API_INSECURE_SKIP_VERIFY` isn't set. If `VYOS_API_URL` points at
  the router the container runs on, set it, then `commit` and `save`:
  `set container name vyos-client environment VYOS_API_INSECURE_SKIP_VERIFY value 'true'`.
  Otherwise see [security.md](security.md#the-connection-to-the-vyos-api).
  For other errors, check the same things as "Container can't reach the API
  at all" below.
- **Login works with `AUTH_MODE=static` but not with a real VyOS user's
  password** — confirm the account isn't disabled (`system login user
  <name> disable`) and has a password set at all (`encrypted-password`
  defaults to `!`, VyOS's "locked" sentinel, until one is configured);
  RADIUS/TACACS+-backed users aren't supported, only local accounts with
  their own `encrypted-password`.
- **Container can't reach the API at all** — with host networking, check
  `service https` is actually listening (`show https certificates` or just
  `curl -k https://127.0.0.1/info`, unauthenticated). With bridge
  networking, verify the gateway address is reachable and not excluded by
  a `listen-address` restriction.
- **TLS certificate warnings** — expected with the self-signed
  certificate. If they come back after every restart, set `SESSION_SECRET`
  to the output of `openssl rand -hex 32`. To avoid them, add a real
  certificate to the PKI of VyOS (see [security.md](security.md#tls)).
- **Logs** — `show container log vyos-client`. The backend logs
  structured JSON to stdout; it never logs request bodies (so login
  passwords and commit payloads aren't logged), but does log VyOS API
  error messages for failed commits.
