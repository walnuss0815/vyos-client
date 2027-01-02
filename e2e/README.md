# End-to-end testing

## Current state

Automated testing consists of three layers:

- **Backend** (`backend/internal/.../*_test.go`): unit and HTTP
  integration tests (via `httptest`) against `backend/internal/testutil`,
  a fake VyOS REST server modeled directly on vyos-1x's actual pydantic
  request models (`src/services/api/rest/models.py`,
  `src/services/api/rest/routers.py`) — not just the public docs, which
  are imprecise on a few points (see `docs/architecture.md`). This
  exercises the full request/response shape for `/configure`,
  `/config-file`, `/retrieve`, commit-confirm, and API-key rejection.
- **Frontend** (`frontend/src/**/*.test.{ts,tsx}`): Vitest + React
  Testing Library + MSW, covering the masking helper, the pending-changes
  store, the CSRF-aware API client, and every page's parsing/forms/
  interactive flows against a mocked backend.
- **Real-VyOS end-to-end** (this directory): Playwright, driving the
  actual production VyOS Client build against a real, freshly-booted
  VyOS instance — no mocking anywhere in this layer. Covered below.

The first two run on every push/PR via `.github/workflows/ci.yml` and
cover the commit/save engine, auth, CSRF, and masking at the
HTTP-contract level. This third layer is the only one that validates
against VyOS's *actual* behavior rather than a fake modeled on it —
important given the fake is hand-maintained and could in principle
drift from the real thing, and given several of this app's op-mode
parsers (DHCP leases, `show system uptime/cpu/memory/storage`) were
written against reconstructed VyOS output with no live-router
validation at the time.

## Real-VyOS end-to-end testing

Runs on a schedule (weekly) and `workflow_dispatch` -
see `.github/workflows/e2e.yml` - not on every push/PR, since booting a
VM is much slower than the unit/integration suite and this is meant to
catch drift over time, not gate every commit.

### Which VyOS builds are tested

VyOS has three release channels - see
<https://docs.vyos.io/en/latest/installation/install.html> - of which
only two are usable here:

- **Rolling**: nightly builds, no stability guarantees, free for
  everyone. Published as GitHub Releases on
  [`vyos/vyos-nightly-build`](https://github.com/vyos/vyos-nightly-build/releases).
- **Stream**: a quarterly technology-preview/quality-gate for the
  upcoming LTS release, also free for everyone. Published at
  <https://vyos.net/get/stream/> (a plain download page, not an API).
- **LTS**: requires a paid or contributor subscription
  (support.vyos.io) to even download, so it can't be tested here. The LTS
  versions 1.4 and 1.5 are not supported.

This suite tests against **5 targets**: the current rolling build, plus
the **last 4 VyOS Stream releases** - one GitHub Actions matrix job per
target and half (`.github/workflows/e2e.yml`, see "Two halves" below), so a regression against, say, an
older Stream release doesn't get hidden by rolling passing fine.

### How it works

1. **`vyos-versions.env`** pins each of the 5 targets (as
   `VYOS_ROLLING_TAG`, `VYOS_STREAM_0_TAG` .. `VYOS_STREAM_3_TAG` -
   `stream-0` is the newest Stream release, `stream-3` the oldest of
   the 4 kept) plus the two channels' published minisign public keys.
   Kept up to date two different ways:
   - **`VYOS_ROLLING_TAG` and `VYOS_STREAM_0_TAG`** are Renovate-maintained
     (see `renovate.json`'s `customManagers`/`customDatasources`) -
     rolling against `vyos/vyos-nightly-build`'s real GitHub Releases
     feed, Stream's newest release against an HTML-scrape of
     <https://vyos.net/get/stream/> (Stream has no structured release
     feed/API at all - that page is the only source of truth). Neither
     auto-merges (see `renovate.json`'s own comment on why): run
     `e2e.yml` manually (or wait for the next scheduled Monday run)
     against a pending bump before merging it. `parity.yml` checks its
     options without a VM. The lists of options follow with the next
     complete run on `main`, see "Updating the lists" below.
   - **`VYOS_STREAM_1_TAG` through `VYOS_STREAM_3_TAG`** are manually
     curated - not something Renovate can discover automatically, for
     the same "no API" reason. See "Re-pinning VyOS Stream" below for
     the rotation procedure.
2. **`download-vyos-iso.sh <version-key>`** downloads the pinned ISO
   for the given key (`rolling`, `stream-0`, `stream-1`, `stream-2`, or
   `stream-3`) and its `.minisig`, then verifies the signature with
   `minisign -P <pubkey>` (the pubkey matching that key's channel)
   before anything else touches it. Idempotent - caches each
   version-key's verified ISO separately under `e2e/.cache/<version-key>/`
   (gitignored) and skips re-downloading on a subsequent run for the
   same pinned tag.
3. **`lib.sh`** and **`console.py`**: `lib.sh` (sourced by `run.sh` and
   `dev-vm.sh`) boots the verified ISO under QEMU in live mode
   (no install-to-disk needed for an ephemeral test VM) as a daemon
   with its serial port on a unix socket, and `console.py` drives the
   **serial console** over that socket - plain Python sockets, no
   pseudo-terminal (`expect` needs one, and some sandboxes deny
   `/dev/ptmx`) - not SSH, matching this app's own
   REST-only/no-SSH design constraint, and it's also simply how you
   have to interact with a VM that has no network access configured
   yet. It logs in with the live-ISO's default `vyos`/`vyos`
   credentials, DHCP-configures the QEMU virtio-net interface (so the
   REST API becomes reachable via a `hostfwd` port mapping - QEMU's
   user-mode networking provides the DHCP server), enables `service
   https api rest`, adds a test API key, adds a real `system login
   user` with a plaintext password (which VyOS itself hashes into
   `encrypted-password` on commit - not a pre-computed fixture, so
   this exercises VyOS Client's `AUTH_MODE=vyos-users` login against a
   genuinely VyOS-hashed password), and commits. Verified interactively
   against a real build before being scripted (see this file's git
   history for the transcript) — the ~20s boot time, the
   `vyos@vyos:~$ ` / `vyos@vyos# ` prompts, and the DHCP-provided
   `10.0.2.15` address are all real observed behavior, not assumptions.
4. **`run.sh`** orchestrates the whole run, on free ports of the host: calls the two scripts
   above (defaulting to `rolling`, or whichever `VYOS_E2E_VERSION_KEY`
   is set to - the CI matrix sets this explicitly per job), waits for
   the VyOS REST API to become reachable, builds VyOS Client's real
   production artifact (`make build-backend` - the same
   frontend-build-then-embed-into-Go-binary process `deploy/Dockerfile`
   uses, just not containerized, for a faster/simpler local and CI
   loop), starts it pointed at the VM
   (`VYOS_API_URL=https://localhost:<port>`), waits for *it* to become
   reachable, then runs the Playwright suite in `tests/` against it.
   `VYOS_E2E_HALF=1` or `2` runs only that half of the specs, see "Two halves".
   Always tears down the VyOS Client process and the QEMU VM on exit
   (success or failure), and dumps both processes' logs on failure for
   debugging.
5. **`tests/`** is a small, separate Playwright project (its own
   `package.json`/lockfile - deliberately not folded into the
   frontend's own Vitest suite, since this drives a real browser
   against a real backend, a fundamentally different kind of test).
   `@playwright/test` is pinned to the exact version nixpkgs'
   `playwright-driver` currently bundles browsers for, so `flake.nix`'s
   dev shell (which exports `PLAYWRIGHT_BROWSERS_PATH` pointing at that
   nix-provided Chromium) can run the suite locally with no download
   and no `sudo apt-get install` needed; CI (no nix devShell there)
   falls back to `npx playwright install --with-deps chromium`. Bump
   both together if you update one.

### Two halves

A run of all specs takes about an hour, so `e2e.yml` runs each version twice at
once, on two routers: the specs of `second-half.txt` are half 2, all others are
half 1 (a new spec runs in half 1 until it is listed). That makes ten jobs, and a
failing half doesn't stop the others. Locally, `VYOS_E2E_HALF=1 e2e/run.sh` runs
half 1, and `e2e/run.sh` without it all specs. A half writes
`tests/logs/committed-<version-key>-<half>.txt`, and the `parity` job of the
workflow joins both with `check.mjs join <version-key>` into
`committed-<version-key>.txt`, which is complete only if both halves are.

The specs must not need what another spec leaves behind, because halves run
apart. To balance the halves, move specs in `second-half.txt` by the times of the
Playwright report (`e2e-playwright-results-<version-key>-<half>`). The time of a
run is the time of its slower half.

### Parity with VyOS versions

[docs/vyos-parity.md](../docs/vyos-parity.md) shows for each pinned version
which options the app covers. It is generated from:

| File | Content |
|---|---|
| `.cache/<version-key>/options.json` | all options of a version. `list-options.sh` reads them from the ISO, without a VM. Delete these files after a change of `parity/extract.py`: otherwise the old ones are used |
| `.cache/form-fields.jsonl` | the fields of all forms. `npm run fields` in `frontend/` collects them while the unit tests run. The names, values and keys in it are invented by these tests |
| `tests/logs/committed-<version-key>.txt` | what the specs have set from a page. `run.sh` without a half writes it, and ends it with `complete` if all specs passed. `e2e.yml` joins the lists of its two halves (`-1`, `-2`) into it. Specs that use the Config Tree don't count |
| `parity/exceptions.json` | written by hand: options that the app leaves out or that have no page, and options of the app that VyOS has removed or renamed (`missing`), with a reason |

`parity/check.mjs` compares them. It keeps two lists in the repository, which
only CI updates: `parity/covered.txt` has the options with a field, and
`parity/tested.txt` those that a spec has set, with the tags of the Stream
releases, or `rolling`.

| When | Check | Fails if |
|---|---|---|
| a pull request changes a tag in `vyos-versions.env` (`parity.yml`) | `check.mjs version` | the version lacks an option that the app has a field for, but the version before still had it, and there is no `missing` exception |
| after a complete run of the specs (`e2e.yml`) | `check.mjs run` | an option that was tested on this version before wasn't set now |
| in the same run | `check.mjs fields` | not because of a difference: it lists where `covered.txt` is out of date. It needs the command lists of all versions |
| in the same run on `main`, if it is complete | `check.mjs update` | results are absent or don't fit the pinned versions. It writes the lists, see below |

The results are in the summary of each job. A pull request that changes
something else in `e2e/` only runs the tests of the check itself.

The app hides the fields of options that the router lacks. So a version may lack
an option that others have, and docs/vyos-parity.md lists it as hidden there. But if
VyOS removes or renames an option, a function of the app disappears without a word,
which is why the check of a new version fails then. Without the options of the
version before, it can't tell, and passes.

In the specs, ask with `vyosHas` whether to fill in such a field, and otherwise expect
that it isn't there. Each test also fails if the app sets an option that the version
lacks (`fixtures.ts`). Only `run.sh` checks that, not `dev-vm.sh`.

#### Updating the lists

CI updates `parity/covered.txt`, `parity/tested.txt` and docs/vyos-parity.md. Don't
change them on other branches. After each complete run of `e2e.yml` on `main` (every
Monday, or started by hand), the job `Update the parity lists` runs
`check.mjs update` and opens one pull request, or updates the open one:

```sh
gh workflow run e2e.yml --ref main
```

- Read the warning at its top first. It lists the options that are no longer covered or
  tested. The run fails if tested options are lost, but the pull request is
  there anyway: merge it only if the loss is intended. Otherwise repair the page or its
  test. The next run then updates the pull request.
- It is opened with the workflow token, so its checks wait: click **Approve
  workflows to run** in the pull request, and again after each update of it.
- Long lists are shortened. The summary of the run has all options.
- All five versions have to pass the specs, both halves, otherwise the job is skipped
  and nothing is updated. If only some fail, for example because of a slow router,
  repeat the failed jobs. Their results replace the old ones, the others stay, and the
  update follows:

  ```sh
  gh run rerun <run-id> --failed
  ```

  If a pinned version has changed on `main` in between, the update fails, because the
  results are for the older build. Start a new run then.
- Without differences, no pull request is opened, and an open one is closed.
- Don't push to its branch, `chore/parity-lists`: the next update replaces it. If you
  close the pull request without merging, the next run opens a new one.

What stays to do by hand, on the branch that adds a page or a field:

1. Remove the exceptions of the options that now have a field, and add one with a
   reason for an option that the app leaves out on purpose. Exceptions without
   an effect are only listed in the pull request and in the check of a new version.
2. Check that the fields are found. Tables passed to `fieldOps` and changes with
   `op` and `path` are found if a unit test runs that code. Add what no test
   reaches to
   [calls.tsx](../frontend/src/test/formFields/calls.tsx), such as further kinds
   of an entry.
   - `SHOWN_WITH` in that file follows the layout of
     [RuleFields.tsx](../frontend/src/components/firewall/RuleFields.tsx). Change
     it too if a field of a firewall rule depends on another option.
   - If a form hides a field for one kind of entry, add it to `HIDDEN` in
     [hook.ts](../frontend/src/test/formFields/hook.ts). Otherwise it counts as
     covered.

To see what an update would change, run `e2e.yml` on the branch: the summaries of its
jobs list the differences, and nothing is opened. Without GitHub, run `e2e/run.sh` for
each version key and `npm run fields` in `frontend/`, then
`node e2e/parity/check.mjs update e2e/tests/logs`, and don't commit the three files.

### Re-pinning VyOS Stream

`VYOS_STREAM_1_TAG` through `VYOS_STREAM_3_TAG` (`vyos-versions.env`)
can't be Renovate-automated the way `VYOS_ROLLING_TAG`/`VYOS_STREAM_0_TAG`
are - Stream has no structured release feed/API at all, only an HTML
page. Whenever `VYOS_STREAM_0_TAG` moves to a new Stream release, shift
the old values down one slot (`STREAM_0`→`STREAM_1`→`STREAM_2`→`STREAM_3`)
and drop what falls off the end, checking <https://vyos.net/get/stream/>
for the exact tags. Since Stream itself only ships ~quarterly, this
needs a human touch a few times a year at most - re-run the suite (at
least against the newly-shifted-in `stream-3`) to confirm it still
passes before merging.

In the same pull request, add the new tag to each exception in
`parity/exceptions.json` that names versions, if it applies to the new release, and
remove the tag of the dropped one.

The lists follow with the next complete run on `main`. `parity/tested.txt` names the
releases by their tags, so what was tested on them stays valid. The new release
starts empty, and the update removes the dropped one. The new command lists are
made by themselves, because the tags have changed.

### What's actually tested

`tests/specs/` has a spec for each area. Three more cover the login/masking/commit
pipeline itself:

- **`AUTH_MODE=vyos-users` login against a real VyOS-hashed password**
  (`login.spec.ts`): the app under test runs with `AUTH_MODE` left at
  its default (`vyos-users`, not `static`) - login succeeds with the
  real `system login user` account `console.py bootstrap` created, whose
  password VyOS itself hashed into a real `$6$...` `encrypted-password`
  on commit (not a value this project's own code produced), verified
  end to end through the backend's `github.com/GehirnInc/crypt`-based
  check; a wrong password is correctly rejected; and the session's
  identity (shown in the sidebar) is asserted to be that real username,
  not a hardcoded value - proving the whole hash-verification pipeline
  determined *who* logged in, not just *that* someone did. Also
  confirms real operational data: the Dashboard shows the live VM's
  actual hostname, VyOS version, uptime, CPU, memory, connections and interfaces, draws
  the live charts, and doesn't request the routing tables.
- **Masking against real VyOS config** (`masking.spec.ts`): the test
  API key added during bootstrap is a genuine `service https api keys
  id <name> key <secret>` entry in the VM's actual running config - the
  Config Tree's "Set Commands" tab is asserted to show the masked
  `••••••••` placeholder and never the real key value.
- **Real commit round-trips** (`commit.spec.ts`): changes `system
  host-name` and creates, changes and deletes a static host name in the
  Config Tree, commits (safe-apply off, so it applies immediately), and
  confirms on the Dashboard and in the reloaded tree that the changes
  landed. Also imports a file with Safe apply and keeps it, and checks
  that a masked file is refused.

`safe-apply.spec.ts` commits a VRF with Safe apply, reloads the page
during the countdown and keeps the change. A second commit fails: if VyOS lets
the timer run, the app has to offer to stop it, and otherwise must not.

`history.spec.ts` looks at two commits in the history, one of them with a
secret, goes back to the state before the last one with Safe apply and keeps
it. A second restore isn't confirmed, and VyOS undoes it.

`backup.spec.ts` downloads a backup with a wrong and the right password, changes
the domain name, deletes a pre-shared key and restores the file with Safe apply.

`logs-files.spec.ts` reads real logs, and browses the files of the router
by link and by address. `run.sh` and `dev-vm.sh` turn the file browser on
for it.

`diagnostics.spec.ts` pings QEMU's gateway, or sees that the version has no
ping, traces the route to it, finds a connection by its address after NAT and
lists the processes.

`search.spec.ts` finds a rule by its description, an interface by its name, a
reservation by its address and a node without a page, and opens them.

The others cover most major configuration areas - one spec
per area, each driving that area's own real page/form (not raw Config
Tree edits), committing against the real VM, and reloading to confirm
the change genuinely persisted: `interfaces.spec.ts` (eth0 description,
VLANs, a bond and a bridge, created, changed and deleted, and the gateway in
the list of neighbors), `interfaces-live.spec.ts` (the state of a bond without
an LACP partner and of a bridge, link changes, and the DHCP lease of eth0),
`interfaces-ports.spec.ts` (a VLAN-aware bridge whose VLANs do or don't let a device
behind it answer, and the rare options of a port, a VLAN and a bond, created, changed
and deleted),
`interfaces-vrf.spec.ts` (VRF, created, changed and deleted),
`interfaces-wireguard.spec.ts` (an interface and a device, whose configuration
is given to a second interface so that both really connect, then changed and
deleted, and that the private key of the device never leaves the page),
`interfaces-openvpn.spec.ts` (a server and a client that connect over the loopback
with certificates and a key, and a site-to-site tunnel without another side, then
changed, switched to another mode and deleted),
`interfaces-pppoe.spec.ts` (PPPoE and DHCP connections to servers on the same
router, with a prefix that is only configured, then changed and deleted),
`interfaces-virtual.spec.ts` (two tunnels that connect the router with a VRF of
its own, traced through, a VTI with a peer, a dummy interface and an address of the
loopback interface, created, changed and deleted),
`interfaces-rare.spec.ts` (VLANs in VLANs and MACsec over a virtual cable to a VRF,
both traced through, VXLAN, GENEVE, L2TPv3 and pseudo-Ethernet, and an input interface
with a QoS policy, created, changed and deleted),
`interfaces-wireless.spec.ts` (a Wi-Fi network with WPA3 and a client that connects to it,
both on simulated cards, then on 5 GHz in a bridge, an SSTP client that connects to the
server of the same router, and the settings of a mobile connection and 802.1X),
`static-routes.spec.ts` (IPv4 and IPv6 routes, created, changed and
deleted, and looked up in the live routes), `failover-routes.spec.ts` (a VRF with two
lines, of which the first fails behind its gateway, and static routes of the VRF, likewise),
`routing-more.spec.ts` (a static route that disappears when BFD notices a loss, fixed ARP
entries and the neighbor proxy, and multicast that the IGMP proxy forwards from one VRF to
another, created, changed and deleted),
`routing-rip-babel-rpki.spec.ts` (filtered routes that a second routing service in a network
namespace really exchanges over RIP with a key, RIPng and Babel, a wrong key, and RPKI data
from a small cache of the test, created, changed and deleted),
`routing-isis.spec.ts` (IS-IS between the router and a VRF with passwords, a route map and BFD,
a wrong password, the rare options, set and cleared, and OpenFabric with a second routing
service in a network namespace, likewise),
`routing-pim.spec.ts` (multicast from a sender behind a second router that really arrives
over IPv4 and IPv6, with and without a rendezvous point, and through a static multicast
route, created, changed and deleted),
`routing-mpls.spec.ts` (labels that a second routing service in a network namespace really
exchanges over LDP with a password, a wrong password and a filter, an SRv6 locator that is
up, segment lists and the data of a link for traffic engineering, created, changed and
deleted),
`firewall.spec.ts` (an IPv4
and an IPv6 ruleset with rules, a move, an IPv6 group and global options,
created, changed and deleted, and the hits of an input rule),
`firewall-rule-options.spec.ts` (rules with nearly every condition and action,
defaults of rulesets and global options, likewise, and what is left of a rule
when all of them are removed), `firewall-chains.spec.ts` (raw and bridge rulesets and a
flowtable, created, changed and deleted, with a device behind a bridge that is blocked,
untracked and reached again), `firewall-groups.spec.ts` (nested, remote and dynamic groups, rules and a policy route with
countries, and where their database comes from, created, changed and deleted, with a
list from a small server of the test), `firewall-zones.spec.ts` (zones with
members and rulesets of both families, likewise),
`nat.spec.ts` (source, destination and static rules, created, changed
and deleted, the hits of a destination rule, and the state and traffic of an active
translation), `nat-options.spec.ts` (load balancing,
mappings, domain names, interface and MAC groups of NAT rules, likewise), `nat-ipv6.spec.ts` (NAT66 rules
and a NAT64 rule with pools, likewise, and DNS64), `rule-numbers.spec.ts` (rulesets and rules of
all kinds of NAT with as many options as possible, of which only the numbers change), `nat-cgnat.spec.ts` (pools and rules,
likewise, with the address and port that a server behind a virtual cable sees), `dhcp.spec.ts` (the server switched on
from the list of services with two networks, ranges and reservations, then
changed and paused), `dhcp-options.spec.ts` (network boot, routes, a client class,
DNS updates with a key and high availability, and the lease of a real client in a VRF,
made static), `dhcp-vrf.spec.ts` (the DHCP server of a VRF next to that of the router, each with a
real client, an address that exists twice, a lease made static, and the server removed again),
`dhcpv6-vrf.spec.ts` (the same for DHCPv6, with an address and a delegated prefix),
`service-dhcpv6-relay.spec.ts` (a client that gets an address through the relay of VyOS from a
server in a VRF, only if the relay sends to its link-local address), `qos.spec.ts` (policies of every type, some with classes, matches and a
match group, assigned to eth1, created, changed and deleted, and the live status of CAKE),
`policy.spec.ts` (prefix, AS path and community
lists and a route map, created, changed and deleted),
`policy-route-maps.spec.ts` (access lists and a route map with the rarer conditions and
changes, created, changed, moved and deleted, and that they arrive in the routing service),
`policy-local-route.spec.ts` (IPv4 and IPv6 rules, created, changed and
deleted), `policy-routes.spec.ts` (a policy, its rules and routing tables with
their routes, created, changed, moved and deleted), `service-console-server.spec.ts` (devices, likewise),
`service-mdns.spec.ts` (switched on, changed and paused), `vpn.spec.ts` (IPsec
peers with a pre-shared key, a certificate and a key pair, IKEv2 remote
access, L2TP and OpenConnect, created, changed and deleted, with a tunnel that
is down and empty lists of connected users), `vpn-extras.spec.ts` (a DMVPN hub and a
spoke on the same router that signs in to it, and the rare options of all VPN servers, set
and cleared), `vpn-client-files.spec.ts` (a file for an
OpenVPN client, with and without a tls-crypt key, with which a client on the router really
connects, and the profiles for Apple devices and Windows), `load-balancing.spec.ts` (HAProxy
services, backends and rules, created, changed and removed),
`load-balancing-wan.spec.ts` (an interface with failing checks and rules,
likewise),
`high-availability.spec.ts` (VRRP groups, a sync group, a virtual server and conntrack-sync,
set up in one commit, then changed and removed),
`container.spec.ts` (networks and a container that never starts, so its
state is "Not running", created, changed and deleted, the log of such a container, and a pull that fails), `pki.spec.ts` (CA,
certificate, key pair, OpenSSH key and DH parameters from real key files, and an ACME
request up to certbot, and generated CAs, certificates, a revocation list and downloaded
files that `openssl` checks), `generated-keys.spec.ts` (a key pair, an OpenSSH key, an
OpenVPN key, a MACsec key and pre-shared and post-quantum keys of IPsec that the app has
generated), `system-users.spec.ts` (a
password-protected user, confirming the password is never exposed
anywhere including the Config Tree, then changed and deleted),
`system-more.spec.ts` (scheduled tasks, the commit archive, banners, operators,
RADIUS, one-time codes, system options and rare options of syslog, likewise, and
that their secrets are masked, and a login with a wrong, a right and a used one-time code), `system-network.spec.ts` (connection tracking
with its rules, NetFlow, sFlow and the IP options, likewise),
`system.spec.ts` (settings, static host names and syslog, created, changed
and deleted), `service-snmp.spec.ts` (settings, a
community, and a view, group, user and trap targets of version 3, set up in
one commit, then changed), `service-dhcpv6-server.spec.ts` (a network with
a range, a reservation and a delegated prefix, likewise, and its empty list
of leases),
`service-router-advert.spec.ts` (prefixes, name servers and a route,
likewise), `service-ntp-https.spec.ts` (rare options of NTP and tokens
for the HTTPS API, set and removed, while the API key keeps working), `service-status.spec.ts` (the live state of NTP, Dynamic DNS, DNS
forwarding and LLDP without a partner, and checks for updates against a small
server of the test), `service-dns-records.spec.ts` (own DNS records of every
type and the rare options of DNS forwarding, created, changed and deleted), `live-states.spec.ts` (the hardware of the VM, SSH host
keys and blocked addresses, the members of a dynamic firewall group and the
routes of a VRF), `routing-bgp.spec.ts` (a neighbor in a VRF
that really exchanges routes through filters, a summary and redistribution with a
route map, changed and removed, neighbors that are shut down or don't answer, and the
rare options), `routing-bgp-vrf.spec.ts` (VRFs that exchange routes with each other and the
router, VPN, labeled, flowspec and EVPN routes with a small BGP neighbor of the test, and the
rare options of all address families),
`routing-ospf.spec.ts` (OSPF and OSPFv3 with areas, interfaces and keys,
likewise, the rarer options, and routes between the router and a VRF, over a virtual
link too), `vpp.spec.ts` (VyOS says why the VM is too small for VPP, see below),
`missing-options.spec.ts` (pages and fields for options that this version lacks aren't there,
and a queued change that needs one is named),
`service-telegraf.spec.ts` (all targets of Telegraf, of which a stand-in for Loki
really gets values, the Blackbox exporter and a TWAMP server, created, changed and
partly removed), `service-suricata.spec.ts` (an interface, groups and the log, likewise, without
downloading rules), `service-pppoe-ipoe-server.spec.ts` (both servers with a customer who
really connects, also in a VLAN, over IPv6 and with a fixed address, changed and removed),
`service-config-sync.spec.ts` (what VyOS sends to a stand-in for the
second router), `service-webproxy.spec.ts` (the web proxy with a login and a URL filter,
created, changed and removed, and requests of the router that really pass through stunnel
and the proxy until the filter blocks them) and `dashboard-hints.spec.ts` (a neighbor without an answer and a
container without an image, listed on the Dashboard until they are deleted).

`vpp.spec.ts` has a second test that creates, changes and removes everything in the VPP
dataplane. It is skipped unless `E2E_VPP` is set, because it needs a VM with
`VYOS_E2E_QEMU_MEM=9216`, and because the reserved memory and processor cores would change
the VM for all other specs. VyOS drops both from the kernel's command line at each start of
the live ISO, so they are set in the running VM, as root:

```sh
sysctl vm.nr_hugepages=1800
echo 2-3 > /tmp/isolated
mount --bind /tmp/isolated /sys/devices/system/cpu/isolated
```

Each of these areas needed real, this-suite-discovered VyOS behavior to
actually pass - not just "does the request get accepted syntactically."
Three turned out to be genuine app bugs, fixed as part of writing these
specs (not worked around in the tests):

- **DHCP subnets need a range or a static mapping to commit at all**,
  and neither could be added until the subnet existed on the router - a
  real deadlock. The form for a new subnet now has both and requires one.
- **Container networks need a prefix to commit at all**, same deadlock
  shape at the time. The form now has the prefixes and requires one.
- **HAProxy's `verify()` requires both a service and a backend (and
  every backend needs a server) on *every* commit that touches the
  subtree, not just eventually** - so a backend can never be committed
  alone before any service exists. The page says what is missing.

None of these gaps were visible against `backend/internal/testutil`'s
fake VyOS server (which doesn't enforce VyOS's own conf_mode `verify()`
logic) - exactly the class of drift this layer exists to catch.

### Running it locally

For a single one-shot run matching CI exactly (boots a VM, runs the
whole suite, always tears everything down):

```sh
nix develop
e2e/run.sh
```

For iterating, `dev-vm.sh` is the one tool for test routers. `start` boots a
router, builds and starts the app against it and leaves both running (much
faster than rebooting per spec). Everything is per worktree: the state is in
`e2e/.cache/dev-vm.env` (mode 600, it has the API key and the password), and
the ports are free ones of the moment, so each worktree can have its own
routers at the same time.

```sh
nix develop
e2e/dev-vm.sh start
e2e/dev-vm.sh test firewall nat        # Playwright, for specs whose path matches
e2e/dev-vm.sh cmd 'ip -br a'           # a shell command on the router
e2e/dev-vm.sh status
e2e/dev-vm.sh stop                     # stops the routers and the app, also after a failed start
```

- `test <spec...>` runs `playwright test` with the arguments, with the
  variables of the state file set. Run `npm ci` in `e2e/tests` once.
- `cmd <command>` runs the command (or the script on stdin) on the router
  as the user `vyos`, which has `sudo`, over the serial console. It prints the
  output and ends with the exit status of the command. Operational commands
  need `/opt/vyatta/bin/vyatta-op-cmd-wrapper show ...`. Calls take turns.
  Output of the console, such as kernel messages, can show up in it. A
  command that runs longer than `VYOS_E2E_CMD_TIMEOUT` seconds (default 120),
  or that you interrupt with Ctrl-C, is stopped on the router. `cmd` prints
  the output so far and ends with 124 (timeout) or 130 (interrupted).
- `start --second` boots a second router, `cmd --second` runs a command on
  it, `stop --second` stops only that one. Start the first router first. Both
  have a fourth network card (`eth3`), joined by a socket of the host and
  separate from the one of the API: `192.168.77.1/24` on the first,
  `192.168.77.2/24` on the second, so they reach each other at once. The second
  router has no app. It boots the version of the first, or
  `VYOS_E2E_VERSION_KEY` if set, so the routers can run different versions.
  After `start --second`, the state of the second router is in
  `e2e/.cache/dev-vm-second.env`, which sets `E2E_SECOND_VYOS_API_URL` and
  `E2E_SECOND_VYOS_API_KEY` for `test` (the spec can't open the app of the
  second router).
- `start --installed` installs the pinned ISO to a sparse disk (10 GB, about 600 MB
  used at first) of its own and boots from it, with the same setup. Only such a router
  has `add system image`, survives a reboot (`POST /reboot`) and keeps its saved
  configuration. Its password for the console is `vyos`. `stop` removes the disk. The
  file grows with every image that is installed and never shrinks (5 GB after a
  day of installs), so use one router at a time and stop it when done. To install a
  second ISO on it, serve the ISOs of `.cache` with `.minisig` files next to them
  from the host, and use `http://10.0.2.2:<port>/<file>` as the address, which is the
  host for the router. Don't change its host name: `cmd` looks for the prompt
  `vyos@vyos`. What the routers do is in
  [architecture.md](../docs/architecture.md#installing-a-vyos-image-what-the-router-really-does).
- The routers have two more cards for specs: `eth1` and `eth2` (nothing
  connected) next to `eth0`, which carries the API. Only `dev-vm.sh` adds
  `eth3`.

Both `run.sh` and `dev-vm.sh` default to the pinned `rolling` build; set
`VYOS_E2E_VERSION_KEY` to `stream-0` .. `stream-3` to run against one of the
pinned Stream releases instead (e.g. to reproduce a CI matrix failure
locally):

```sh
VYOS_E2E_VERSION_KEY=stream-2 e2e/dev-vm.sh start
```

Both need `/dev/kvm` (present on GitHub-hosted Actions runners and most
Linux dev machines with virtualization enabled in firmware; not
available in a container without `--device /dev/kvm` or similar, and
not available at all on non-Linux hosts without a nested-virtualization
setup this repo doesn't attempt to support). `VYOS_E2E_QEMU_ACCEL=tcg`
boots without KVM, many times slower: raise `VYOS_E2E_CONSOLE_TIMEOUT` (seconds
for each step of the setup, default 180) to 900 or more. The same applies on a
host with a high load. A host that sets `LD_LIBRARY_PATH` can keep the
dev shell's QEMU from starting: run the script with `env -u LD_LIBRARY_PATH`.
On a memory-constrained
host running many other things at once, QEMU can be OOM-killed
mid-suite - if a run dies with `connection refused` errors partway
through with no VyOS-side error message, that's almost certainly what
happened, not a real test failure; just retry once load settles.

### Crashes of VyOS's API

On 2026.02 and 2026.03, the API of VyOS crashes if it is asked for something
while it applies a change, and nginx answers with `502 Bad Gateway` until it is
back. Rarely, it hangs for good. The app keeps its own requests apart
([architecture.md](../docs/architecture.md#reads-on-versions-that-crash)), but
`helpers.ts` calls the API past the app, while a page can still be loading. It
repeats these calls for up to a minute. `run.sh` stops the tests if the API hasn't
answered for 5 minutes.
Playwright therefore tries each test up to three times. If one still fails, look
for the text `502 Bad Gateway` in `tests/logs/vyos-client.log` at that time, and
repeat the failed jobs. The status 502 alone says nothing: the app also logs it
for requests that the browser has cancelled. On all versions,
`service-ntp-https.spec.ts` causes the same text, because VyOS restarts its API
for the options that it changes.

### Known gaps

- **`AUTH_MODE=static` is deliberately not exercised here** - that mode
  never talks to VyOS at all (see `docs/security.md`), so a real VM
  adds nothing over the existing unit/integration tests
  (`backend/internal/auth`, `backend/internal/api`) already covering
  it against a fake VyOS server.
- **CPU/memory/uptime/storage parser formats were reconstructed from
  vyos-1x's Python source, not confirmed against a real router** at
  the time they were written - `login.spec.ts`
  asserts that the Dashboard shows the first three in the expected form,
  but not storage, which a live image may not report.
- **The routes JSON-shape ambiguity** (`vyos.ShowRoutes`'s doc comment)
  is similarly not yet directly exercised - the bootstrap VM has no
  routes beyond the QEMU NAT default, so there's nothing interesting
  to assert on yet without adding more config during bootstrap.
- Only the `generic-amd64` VyOS build/architecture is tested.
- **Named resources use fixed names (e.g. `E2ETEST`), not per-run-unique
  ones** - fine for a one-shot `run.sh` invocation against a fresh VM
  (the normal/CI usage), but re-running a spec against the *same*,
  already-populated VM (e.g. while iterating with `dev-vm.sh`) can hit
  "name already exists" validation errors from a previous run's
  leftover state. Reboot the dev VM (`dev-vm.sh stop && start`) between
  full-suite iterations if this happens, rather than relying on
  Playwright's own retry to recover.
- **A successful container image pull and deleting an image aren't
  covered** - deliberately out of scope for now, since it needs
  the VM to have outbound internet access to a real registry, which
  isn't guaranteed reliable in this QEMU/CI environment and can be
  slow. A good candidate for its own dedicated future spec once in-VM
  internet reliability is confirmed.
- **Policy routes** are only tested on eth1 too. That traffic really takes the
  chosen table isn't tested.
- **Load balancing of NAT rules** is only committed. That connections really reach
  all servers isn't tested.
- **Offloading to a flowtable** is only committed, because the VM has no traffic with
  many packets to forward. Hardware offload needs a network card that can do it.
- **WAN load balancing** is only tested on eth1, which nothing is connected
  to. That a rule really spreads traffic isn't tested.
- **VPN tunnels that are up and connected users aren't covered**, because
  there is no second machine to connect. The parsers are tested with
  examples instead.
- **Mobile connections and 802.1X** are only committed, because the VM has no modem and no
  switch that asks for a certificate. On 2025.11, mobile connections aren't covered at all: it
  fails to save them without a modem.
- **Wi-Fi with a real card isn't covered**, only with simulated ones.
- **DMVPN over IPsec and direct connections between spokes aren't covered**, because IPsec
  doesn't connect a router with itself. The spec only commits the IPsec profile.
- **Files with settings for OpenConnect users aren't covered**, because VyOS wants them on
  the router before the commit.
- **One-time codes, bridges and logins of OpenVPN** are only configured. That a client
  can sign in with them isn't tested.
- **A second router that takes over a config sync isn't covered**, because the suite has
  one VM. The spec checks what VyOS sends.
- **What Suricata finds isn't covered**, because its rules come from the internet.
- **The categories of the URL filter and logins at the web proxy aren't covered**, because
  they need the internet and an LDAP server. They are only configured.
- **DHCPv6 relays are only covered with the server on the same router**, in a VRF, and
  only with the link-local and the global address of the server. The group
  `ff02::1:2` and a server behind other routers aren't, nor are the routes that VyOS adds
  for delegated prefixes.
- **DHCP high availability with a second router isn't covered**, only that VyOS
  accepts the settings, and neither is a DNS server that gets the updates, nor a DHCP
  relay that asks the server of a VRF.
- **IPv6 from a provider isn't covered**: the DHCPv6 client of VyOS doesn't start in
  a VM without a hardware UUID.
- **LLDP neighbors and successful dynamic DNS updates aren't covered**, because
  they need a second machine or a provider. The parsers are tested with
  examples instead.
- **Bonds with a partner, blocked bridge ports and devices behind a bridge
  aren't covered**, because they need a second machine or a loop. The parsers
  are tested with examples instead.
- **A fixed speed, flow control and most offloads aren't covered**, because VyOS
  rejects or ignores them with the virtual cards of the VM. The spec checks that the
  form says so.
- **Sensors, failing disks and addresses that SSH blocks aren't covered**,
  because the VM has none. The parsers are tested with examples instead.
- **A traceroute with several hops isn't covered**, because QEMU's gateway
  answers for everything itself. The parser is tested with examples instead.
- **Certificates of clients for the HTTPS API aren't covered**, because requiring them
  would cut off the tests and the app.
- **RPKI over SSH** is only configured, because VyOS doesn't connect that way. That BGP
  refuses an invalid route isn't tested.
- **Packets with labels or SRv6 segments aren't sent**: only the tables of the router are
  checked. Segment lists are only accepted, because VyOS has no policies that use them.
- **Routing with a second router is only tested inside one VM**: BGP and OSPF
  exchange real routes with a VRF of the same router. A BGP neighbor in the same AS,
  BFD sessions of BGP or OSPF, and a real graceful restart aren't covered.
