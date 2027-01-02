# Architecture

## Overview

```text
Browser (React SPA)                    Container on VyOS (host networking)
  - Login form                                    Go backend
  - Dashboard and a page for      <--HTTPS-->     - serves the embedded SPA
    each area of VyOS              (session          - /api/auth/*  (login/logout)
                                    cookie,           - /api/config/* (BFF, config)
  - client-side "pending changes"   CSRF)            - /api/system/*, /api/interfaces,
    cart (sessionStorage)                              /api/routes (BFF, operational)
                                                       - holds VYOS_API_KEY
                                                       - no durable state of its own
                                                              |
                                                              | HTTPS + API key
                                                              v
                                                    VyOS HTTPS REST API
                                                    (/retrieve /configure
                                                     /config-file /show /info)
                                                              |
                                                              v
                                          VyOS running-config / config.boot
                                          (the ONLY durable state, anywhere)
```

Everything durable lives in VyOS. The Go backend is a pure translation
layer between the browser and VyOS's own REST API; it keeps no database
and no config file of its own — only environment variables at startup
(see [configuration-reference.md](configuration-reference.md)) and,
transiently, signed session tokens that need no server-side storage at
all (see [Auth: stateless sessions](#auth-stateless-sessions) below).

The backend also serves the built frontend, embedded in its binary
(`backend/internal/webapp`). Scripts, styles, SVG images and the start
page are compressed once at startup. Files below `/assets/` have a
content hash in their name, so browsers may keep them for good, and a
missing one is a 404; everything else is revalidated on each visit, and
unknown paths open the app. API responses are deliberately not
compressed: they can contain secrets, and compressing those together
with user input is a known attack surface (BREACH).

## Why REST only (no SSH, no GraphQL)

This was a deliberate scoping decision, not an oversight — worth
recording since it shapes the auth model:

- VyOS's HTTP API actually has two independent halves under the same
  HTTPS service: **REST** (`/configure`, `/retrieve`, `/config-file`, ...)
  and **GraphQL**. Only REST can perform configuration writes; as of the
  vyos-1x version this was built against, GraphQL's config-session
  surface is read-only (`ShowConfig`, `Show`, `SaveConfigFile`,
  `LoadConfigFile` from an existing on-disk file) — there is no GraphQL
  `set`/`delete` mutation. So GraphQL alone can't power an editor.
- GraphQL does have a PAM-backed `AuthToken(username, password)` mutation
  that would have let the login step reuse real VyOS system credentials —
  but per the requirement to stay REST-only, this app doesn't use it.
- REST's authentication is exclusively a static API key
  (`service https api keys`) — no username/password concept exists there
  at all. Given REST-only and no-SSH, there is no way to validate a
  per-user VyOS login *through an authentication endpoint* — but reading
  `system login user`'s stored password hash via `/retrieve` and
  verifying it directly turns out to be possible, and is what
  `AUTH_MODE=vyos-users` (the default) actually does; see
  [security.md](security.md#why-not-vyos-login-credentials) for the full
  reasoning, both approaches, and their trade-offs. While VyOS starts, its
  API answers before the configuration is loaded, and every user looks
  missing. Each login therefore first checks that `service https` exists,
  and otherwise fails with a 503 that doesn't count as a failed attempt.
- `exists` and `returnValue` of `/retrieve` have no error if VyOS can't read its
  configuration, as happens during a commit: everything looks missing. Then a right
  password would be wrong, and a user who is disabled or has a one-time code would
  look like any other. The login therefore reads `system login` once with
  `showConfig`, which has an error for that, and fails with the same 503.
- There is no endpoint that runs any op-mode command. Each has a fixed
  purpose: `/show` only runs what begins with "show" on the CLI. Some of the
  endpoints that this app uses are missing in the API reference of VyOS:
  `/container-image` (see "Container images" below), and `/ping` and
  `/traceroute` (see [Diagnostics](#diagnostics)). DNS lookups have none.

## The commit/save engine

VyOS itself distinguishes **commit** (apply to the running configuration)
from **save** (persist the running configuration to disk). VyOS Client
mirrors this exactly rather than inventing its own semantics:

- Every editable page writes into one shared client-side store —
  `frontend/src/store/pendingChanges.ts` — as a list of
  `{op: set|delete|comment, path, value}` entries. This is genuinely the
  only place in-progress edits exist; nothing is sent to the backend
  until the user clicks Commit. It's persisted to `sessionStorage` so a
  reload doesn't lose your work, but that's scoped to one browser
  tab/session, not shared server-side state. Browsers store about 5 MB: a
  longer queue is only in memory, and the commit bar says so
  (`frontend/src/store/storage.ts`, which all stores use).
  Everything one event handler queues gets the same `group`, so the
  changes of one user action are one entry in the commit bar and are
  removed together. A `set` that adds a value to a list is marked
  `additive`, because VyOS uses the same command to replace a single
  value; the mark isn't sent to the backend.
- `frontend/src/lib/queuedRows.ts` applies the queue to the fetched
  configuration, so a page shows queued items as new, changed or to be
  deleted before the commit, and forms continue from what is queued. The
  configuration warnings always read the committed state. See
  [How to build a page](development.md#how-to-build-a-page).
- `PendingChangesBar.tsx` describes each entry in words, taken from the
  `summary` the page queued with it or else from the config paths, and
  shows the exact commands on request. Both forms mask secrets.
- **Commit** batches the queued ops into one call to VyOS's `/configure`
  (`POST /api/config/commit` on the backend), which VyOS applies and
  commits together. If VyOS rejects an operation itself, such as an
  unknown path, nothing in that batch is committed. If a check fails in the
  commit, other parts can be active, see below. A batch over what VyOS
  accepts, by default 1 MB, or over the 2 MiB of the app, is a 413 that says to
  commit fewer changes at once.
- **Safe apply** sets `confirm_time` on that call, starting a VyOS
  commit-confirm timer (in minutes; the UI works in friendlier seconds
  and rounds up). Confirming (`POST /api/config/commit/confirm`) calls
  VyOS's `{"op":"confirm"}`; not confirming in time lets VyOS
  undo the change on its own — this is a VyOS feature, not something
  reimplemented client-side. How it does so depends on `system
  config-management commit-confirm action`: `reboot` (the default) boots
  the last saved configuration, `reload` restores the previous one
  without a reboot. VyOS goes by the value after the commit, so a commit
  that switches the setting already follows the new one. The UI reads the
  setting, and what is queued for it, to say which one applies
  (`frontend/src/hooks/useUndoNotice.ts`).
  `frontend/src/store/confirmWindow.ts` holds the open window for the
  whole tab: commit, save, import, rollback and restore stay disabled until it is
  confirmed, or until 60 seconds after it ran out, because VyOS can take
  that long to undo the change. Other browsers don't know about it, so the
  backend also refuses a save with 409 while VyOS has a timer
  (`vyos.Client.ConfirmPending`). It is kept in `sessionStorage`, so the
  countdown goes on after a page reload. Changes with secrets are not
  stored: after a reload, "Keep changes" still confirms them, but the
  list of unsaved commits can't show them. After a logout, or if another
  user signs in, the window can't be confirmed in that tab anymore; it
  only blocks further commits until VyOS has undone the change or the
  page is reloaded. The same applies if the answer to a change only arrives then:
  nothing of it is shown, recorded or saved for the next user (`apply` in
  `useSafeApply.ts`).
- **When the time starts** depends on the version. Up to 2026.03, VyOS starts the timer after
  the commit. 2026.11 and later start it before the commit with `reboot`, and with `reload`
  before the scripts at its end, such as the upload of the commit archive. The answer doesn't
  tell, so on these versions `confirmSeconds` is what is left since the start of the request
  (`StartsTimerEarly` in `confirmtimer.go`). A version that isn't known counts as a new one.
- **A failed change with Safe apply** can be undone too. A commit applies the
  parts that VyOS accepts, even if others fail. With the timer, 2026.12 starts
  it before the commit (`reboot`) or despite the error (`reload`), and it goes on
  running, also if another commit has locked the configuration and nothing was
  applied. 2025.11 starts none after a failure. What is rejected before the
  commit, such as an invalid path, never starts one. The answers don't tell the
  versions apart, and `confirm` would stop the timer, so the backend looks for
  its start in `show log tail` (`ConfirmTimerStarted` in `confirmtimer.go`).
  The error of commit, import, restore and rollback then has `undo`, with the
  seconds left, counted from the start of the request. `certain` is false if the
  log can't tell, or after a timeout, when VyOS may still be working on it.
  The commit bar shows the error and the countdown, and offers to stop the timer
  with the same confirmation. The app never does so by itself: if the change has
  locked the user out, the timer is the way back. Stopping records nothing as
  committed. After a page reload the text of the error is missing, because it
  can quote a secret.
- **What VyOS says** to a commit, import, rollback or restore that succeeds, such as a
  warning, is the `message` of the answer. `CommitMessages.tsx` shows it below every page
  until it is dismissed. It is only kept in memory, because it can quote a secret, so a
  reload of the page loses it. Left out is what VyOS says each time (`commitNoise` in
  `configure.go`): that a timer was started, that the commit archive was uploaded, and
  that a change of `service https` is applied in the background. Whatever fails after
  that is only in the log of the router.
- **Commits of several users** take turns: see [below](#commits-take-turns).
- **Save** (`POST /api/config/save`) calls VyOS's `/config-file` with
  `{"op":"save"}`, independent of Commit — useful for persisting changes
  made outside the UI too.

Committing without saving is a well-known VyOS gotcha: the change is
live, but silently lost on the next reboot. VyOS's REST API has no
endpoint to ask "does the running configuration differ from the saved
one" — none of its endpoints is a
config comparison, and the file browser that could read the saved file is
off by default.
`frontend/src/store/unsavedCommit.ts` tracks this client-side instead — a
`localStorage`-backed list of exactly which changes were committed
*through this app* since the last save (`committedChanges`, not just a
boolean), appended to on every successful commit and cleared once a
save (or rollback, below) succeeds, on a sign-out, and when another user signs in
(in the same tab or another one: the list is stored with the name of its user, and
is only shown to that user). A list from an older version has no name, and is kept
only in a tab that knows the user. Each sign-in reads the list from `localStorage`
again, because other tabs commit, save and sign in too: its owner there decides, not the
one this tab remembers. Only this tab's entries with a secret, which are never stored,
stay in memory, if they are the user's. `PendingChangesBar.tsx` shows a
persistent "N changes committed but not saved" message, collapsed by
default (same expand/collapse pattern as the ordinary pending-changes
list), even with an empty pending-changes cart. This is deliberately
scoped to what this app itself committed, never a universal claim
about the router's actual state — a commit made via the CLI, another
session, or another browser is invisible to it.

Two actions are offered on that persistent message:

- **Save configuration** — the same `POST /api/config/save` as above,
  clearing the tracked list on success. "Mark as saved" next to it
  clears the list, after a confirmation, without calling the API at all,
  for when it's gone stale (e.g. already saved via the CLI instead).
- **Roll back** (`POST /api/config/rollback`) — after a confirmation, discards the tracked
  changes entirely by replacing the running configuration with
  whatever's saved on disk. Backed by a new
  `vyos.Client.ConfigFileLoadFile`, which sends VyOS's `/config-file`
  `{"op":"load", "file":"/config/config.boot"}` — a file-based `load`, so VyOS reads
  and parses its own saved file and its secrets never pass through this
  app. This always requests a commit-confirm window, even
  though a normal Commit's "Safe apply" is optional: the saved
  configuration being rolled back to isn't automatically risk-free just
  because it predates these commits (it may be exactly what they
  fixed). With the default `reboot` action, though, an unconfirmed
  rollback still ends in the saved configuration; only `reload` restores
  what was running.
  Confirming reuses the exact same `POST /api/config/commit/confirm` as
  a normal commit-confirm — VyOS treats it as one session-scoped timer
  regardless of which endpoint started it.

`PowerPage.tsx`'s System > Power tab also has standalone "Save now" and
"Roll back" buttons, independent of `committedChanges` entirely — since
that list can only ever reflect what this app itself tracked, these
exist so an operator can still act proactively regardless of what this
app does or doesn't know about (e.g. a commit made via the CLI).

### Commits take turns

VyOS rejects a commit while another one is running. So the client of the API in the
backend (`commitGate` in `internal/vyos/commitgate.go`) sends one after the other, for all
tabs and users together, in the order of their arrival:

- This applies to each commit, save, import, rollback and restore. A restore reads the
  revision and the list in its own turn, so no other commit of the app comes between the
  check and the load.
- One that waits for 25 seconds isn't sent and says so, with a 503. Most commits take less.
- The confirmation of a Safe apply never waits: losing it would undo the change.
- VyOS goes on with a commit if the browser goes away, such as for another page. So the
  backend waits for the answer in any case, but the browser's request ends at once.
- A change and the reads around it share one limit of 55 seconds (`withChangeTimeout`), so
  that the browser gets an answer before the server closes the connection.
  Every GET, the login and the POSTs that read with several requests (`readingPosts`, such
  as a backup or the reveal of a secret) have the same limit (`withReadTimeout`), because
  these requests, each with up to 30 seconds, would end in a closed connection. Installs,
  pulls, ping and traceroute have limits of their own.
- After 2 minutes, others go on during the commit. By then, VyOS runs it in a process of
  its own.

If the connection dies, browsers send a request again by themselves: Chrome did so after about
two minutes, and a commit that had cut off the user ran again. So the frontend gives each
change an ID (`Idempotency-Key`, a new one for each click), and `once` in
`internal/api/once.go` runs each ID only once. A repeat waits for the first one and gets its
answer, with its age in `Age`, which the frontend takes off the time to confirm. This is for
commit, confirm, import, rollback, restore, save, reboot, power off and the install of an
image. The answers are in memory for 15 minutes, at most 1000 of them. Without an ID, such
as from a script, each request counts. A change with an ID also goes on if the browser goes
away while it waits for another commit.

A restart of the app forgets these IDs, and that is no rare case: after a Safe apply that cuts
off the browser, VyOS reboots the router, and Chrome sent the commit again to the app that had
just started. So each answer has the ID of the app's current start (`X-App-Start`, random, see
`app_start.go`), and the frontend sends the last one that it got with each change. The changes
above are refused with a 409 if it is another one, and nothing is done.

- The answer says how long ago the app has started. If the page sent the change after that, it
  only hadn't noticed the restart yet: the change has never run, and the page sends it once more
  with the new ID. So a page that stays open over a restart or an update needs no reload.
- Otherwise the change can have been active before the restart. For the page, that is the same
  as a lost answer (`isLostAnswer`): it says so, and goes on waiting for a new version of the
  app or for the router that restarts into another image.
- Requests without the header run, such as those of scripts or of a page from before an update
  to the first version with this check.

If no answer to a change with Safe apply comes for 30 seconds, the page says so, and when VyOS
undoes the change. After a minute, which is longer than the backend takes, it says that the
connection is probably lost.

While a change waits for its confirmation, the backend refuses every other commit, import,
rollback and restore, and a new default image, with a 409 that says what to wait for
(`RefuseUnconfirmed` in `confirmtimer.go`). The same applies to a save, which would make the
unconfirmed change permanent. The queue of the page stays as it is. VyOS itself only
rejects a second commit with a timer, after applying it on 2025.11 to 2026.03. Any other
commit is accepted, and when the time is up:

- With `reboot`, both are lost, or neither if the second user has saved.
- With `reload`, VyOS goes back to the newest revision. A normal commit has put both changes
  into that, so nothing is undone, and the first user isn't protected any more.

How the check works:

- It looks for the file of the timer (see [below](#how-the-app-installs-an-image)),
  in the turn of the change, so that a Safe apply just before counts too. The file is there
  until VyOS has undone the change, no matter who has started the timer: another user, the
  command line, or the app before a restart.
- After a change of `service https` with a timer, VyOS commits in the background, and the file
  comes later. Until it does, or for 2 minutes, the app remembers that.
- If VyOS can't show the file, or not within 10 seconds, the change goes on. Otherwise such a
  router could never be changed again. A save fails instead, because
  it could make an unconfirmed change permanent.
- Confirming never waits and is open to every user, as before.

Commits of others aren't covered: on the command line, by other clients of the API, and what
VyOS itself does at the end of a Safe apply or after it has answered to a change of
`service https`.

Reads don't wait for a commit, so live data goes on, except on the versions below.

### Reads on versions that crash

From February to September 2026, VyOS was built with a bug
([T9307](https://vyos.dev/T9307)): a commit and a read of the configuration at the same
time can crash the API, and the commit is lost with a `502 Bad Gateway`. Rarely, the API
hangs until a restart. Of the Stream releases, 2026.02 and 2026.03 have it.

On these versions, `commitGate` also keeps reads and commits apart:

- A commit starts when the running reads are answered, and all others wait until it has
  ended. The order is that of their arrival, so neither side can hold up the other for good.
- A commit waits at most 5 seconds for reads. What takes longer, such as a ping, waits
  for a command on the router, which does no harm.
- The confirmation of a Safe apply doesn't wait for reads either. VyOS handles them one
  after the other.
- A commit also waits for reads whose browser has gone away, because VyOS goes on with them.
- Reads wait 25 seconds at most. Then the backend answers with 503. Pages repeat that
  without an error (`retryWhileCommitting`), and show what they had. So must handlers that
  otherwise leave out what they can't read.

The version comes from `/info`: from each answer, and before the first commit if there was
none. As long as it isn't known, and for versions without a date, such as LTS releases, the
backend acts as if they had the bug.

### One-time codes

The secret of a user is created in the browser (`frontend/src/lib/otp.ts`) and
shown once as a QR code. Like a password, it is only sent with the commit and
never stored in the browser. It can only be queued after a code from the
authenticator app was entered, which the browser checks itself. For this, it
needs the page over HTTPS.

The login checks codes in the backend (`auth/otp.go`), after the password: only
who knows it can see that a user has a code. `/retrieve` ignores blanks around the
words of a path: `"alice "` finds the user `alice`. The app therefore refuses names that VyOS
doesn't allow, or a used code would work again under such a name. Used codes are
kept in memory for as long as they could be valid.

### History

VyOS archives the configuration after each commit, numbered from 0, the
running one. System > History (`HistoryPage.tsx`) lists these revisions
from `show system commit`, and can restore one:

- **Differences** (`GET /api/config/revisions/{number}/diff`) are computed by
  `backend/internal/configdiff` from the text of two revisions (`show system
  commit file N`), because VyOS's own comparison is empty on 2026.03. It
  compares the real values and masks them afterwards, so a changed secret is
  still listed. Text that it can't read is an error and is never passed on.
- **Restore** (`POST /api/config/revisions/{number}/restore`) reads the text of
  the revision, then the list, and lets VyOS load exactly this text, with the
  same commit-confirm timer as a commit. VyOS could also load its file
  `/config/archive/config.boot.N.gz`, but any commit just before would make that
  another revision. The backend only falls back to it if the text is larger than
  VyOS accepts, by default 1 MB. The configuration never reaches the browser.
- After `commit-revisions` was lowered, VyOS still lists the older revisions,
  but the files with these numbers are gone or belong to other commits.
  `vyos.ShowRevisions` leaves them out.
- All numbers shift with each commit. Requests therefore contain the time of
  the revision and of the newest one in the list that the user has seen, and
  the backend answers 409 if they don't match the current list.
- A change of `service https` is committed after VyOS has answered, and
  restarts the API. The timer starts only then, about 40 seconds later on
  2026.12, and confirming before that does nothing.
- VyOS lists a commit with a timer only once it is confirmed. If it is undone,
  the list stays as it was.
- VyOS takes a file without the version comment at its end for a very old one, and converts
  it. If the file only has some parts, that fails ("Path [b'interfaces'] doesn't exist"). So a
  merge of such a file gets the comment of the saved configuration, which has the running
  version (`runningVersions`), and the page says so. A full replace goes to VyOS as it is.
- If VyOS rejects a `load` or `merge` of `/config-file`, some releases keep
  the loaded configuration in the session that all API requests share, and the
  next commit would apply it. `vyos.Client` discards it after such an error
  (`loadConfig` in `configfile.go`).

### Backup

System > Backup (`BackupPage.tsx`) downloads revision 0, the only form in which
VyOS returns the configuration with its version and as it can load it again.

- Revision 0 isn't always the running configuration: not while a commit waits
  for its confirmation, and not without `system config-management
  commit-revisions`. The backend compares both (`configdiff.Matches`) and
  refuses with 409 if they differ. A text that is cut off, or without the
  version at its end, is an error.
- A restore is the `load` of `POST /api/config/import`. The page only accepts
  files with the version at the end: without it, VyOS converts the file as if it
  came from the oldest version, which changes settings.
- VyOS converts files of other versions. It leaves out settings that it doesn't
  know, and answers with success. So the page warns if the versions differ.
- A restore that fails can still have applied some parts, see "A failed change
  with Safe apply" above.
- VyOS writes a tab in a value as `\t` and reads it back as these two characters.

See `backend/internal/vyos/configure.go` and `configfile.go` for the exact
request shapes, which were verified against vyos-1x's actual pydantic
request models (`src/services/api/rest/models.py`) rather than assumed
from documentation prose — notably, `confirm_time` is a sibling of a
batch's `commands` list, not a per-operation field, which the docs don't
make obvious.

## Configuration vs. operational data

Two genuinely distinct kinds of data flow through this app, sourced from
different VyOS REST endpoints and never conflated:

- **Configuration** (`GET /api/config/*`) — what's *set*, via VyOS's
  `/retrieve` (`showConfig`) endpoint (`vyos.Client.ShowConfig`). This is
  what lists and forms read and write.
- **Operational data** (`GET /api/system/info`, `/api/system/resources`,
  `/api/interfaces`, `/api/neighbors/{family}`, `/api/routes`,
  `/api/protocols/bfd/sessions`, `/api/protocols/igmp-proxy/status`,
  `/api/protocols/{pim,pim6}/status`,
  `/api/protocols/{rip,ripng,babel,isis,openfabric,ldp}/neighbors`,
  `/api/protocols/ldp/labels`, `/api/protocols/srv6/locators`, `/api/protocols/rpki/connections`,
  `/api/dhcp/leases`, `/api/dhcpv6/leases`, `/api/dhcp/client-leases`,
  `/api/container/states`, `/api/vpn/ipsec/tunnels`, `/api/interfaces/wireguard`,
  `/api/interfaces/openvpn`, `/api/vpn/dmvpn/peers`,
  `/api/vpn/users/{server}` and others) — what's
  actually *running*, via VyOS's `/show` op-mode endpoint
  (`vyos.Client.Show`) and its
  unauthenticated `/info` endpoint. The two can disagree: an interface
  can be configured but link-down, or carry a DHCP-assigned address that
  never appears in the configuration at all. This data is read-only
  from the app's perspective and is never part of the pending-changes/
  commit pipeline above — the one exception is DHCP's "make static"
  action, which reads a lease (operational) but *writes* a regular
  `static-mapping` config entry, going through the normal commit
  pipeline like anything else.

VyOS's `/show` endpoint returns whatever the requested op-mode command
would print at the CLI, and that output isn't uniformly structured:

- For `show interfaces kernel json` (backed by `ip -j -d -s address
  show`) and `show ip route json` / `show ipv6 route json` (backed by
  FRR via vtysh), it's JSON *text* (not human-formatted), confirmed
  against vyos-1x's own op-mode-definitions source. `vyos.ShowInterfaces`/
  `ShowRoutes` decode that text into typed Go structs before the BFF
  ever returns it to the frontend — see their doc comments for the
  exact shapes and, for routes specifically, a still-open shape
  ambiguity that needs validating against a real router.
- For `show dhcp server leases`, there is **no JSON output mode at
  all** — confirmed against both vyos-1x's source and VyOS's own
  documentation — and the underlying lease data lives behind Kea's
  local Unix control socket, unreachable via this app's REST-only,
  no-SSH access. `vyos.ShowDHCPLeases` parses the command's
  tabulate-formatted text table instead, via a general-purpose
  `parseTabulateTable` (position-based column extraction from the
  dash-separator line tabulate prints under the header, not naive
  whitespace-splitting, which would misalign on any blank cell — see
  its doc comment). This is a genuine constraint of VyOS's own API
  surface, not a shortcut taken in place of a JSON one that exists
  elsewhere.
- `show system uptime|cpu|memory|storage` are in the same boat as DHCP
  leases — no JSON output reachable through the REST API (each
  underlying vyos-1x Python script supports a `--raw` flag, but it's
  only reachable via direct argv, not the XML-defined op-mode command
  tree `/show` dispatches through). `backend/internal/vyos/system.go`
  parses each command's plain-text output the same way, including
  reversing VyOS's own human-readable byte formatting
  ("15.32 GB"/"16G", two different conventions across these four
  scripts) back into plain bytes.

Operational data changes on its own (link state, routes, resource
usage) in a way configuration doesn't, so the Dashboard and the pages with
interfaces, routes and DHCP leases auto-refresh on a shared, user-configurable
interval
(`frontend/src/store/refreshSettings.ts`, persisted to `localStorage` -
deliberately not `sessionStorage`, since this is a UI preference the
user would expect to survive across browser sessions, unlike the
pending-changes cart above) rather than only refetching on a page
reload. DHCP and DHCPv6 leases and the NTP status refresh once a minute at
most, because VyOS needs several seconds for them on some releases.

Some states are never refreshed automatically. The check of the disks only
runs when the user asks for it, because it can wake up disks. The names of the
disks come from VyOS, never from the browser. If the router has no sensors, the
app doesn't ask for them again: VyOS would search the hardware each time.

VyOS 2025.11 to 2026.11 (the four Stream builds that the tests pin) run
`show environment sensors` and `show system login users ...` through
`vyos-sudo.py`, which only lets users of the group `sudo` pass. The API runs as
root, who isn't one, with no user name in its environment, so VyOS answers
with a success and the text "This account is not authorized to run this
command". The rolling build of 2026.12.24 runs the sensors directly and isn't
affected. `show` in `vyos/opmode.go` is the one place that knows the text: it
returns `vyos.ErrRefused`, which the API turns into 501 "refused by vyos" and
logs once for each action. The Hardware page then says so, without a retry.
The app uses no other command with this check. A router that must show the
sensors anyway can have root in that group, for example with `usermod -aG sudo
root`. That changes the router outside of its configuration. Whether VyOS keeps
it through a restart or an update of the image wasn't tested: a script in
`/config/scripts/vyos-postconfig-bootup.script` runs at each start and stays
with the configuration.

The check for VyOS updates (`POST /api/system/images/check-update`) only runs
when the user asks for it: the router contacts the address in `system
update-check url` each time. The app itself doesn't contact it. What VyOS
prints about a failure can contain that address and a password in it, so the
backend replaces it with a message of its own.

### The options that the router has

Versions of VyOS differ in the options that they know, and one unknown option
makes the whole commit fail. So the app asks the router for its own list,
`GET /api/config/options` (`options_handlers.go`):

- **Source:** VyOS keeps the list in a file of its Python library, which
  `vyos.ShowOptions` reads with `show file`. The path is a constant, and nothing
  from a request gets into it. This works without `FILE_BROWSER_ENABLED`. The file
  is internal to VyOS, so a later version can move or change it.
- **Form:** nested objects by name, without values, types or help texts. What is
  inside a list is below `*`:
  `{"interfaces": {"ethernet": {"*": {"mtu": {}}}}}`.
- **When:** in the background, as soon as the app runs and the API of VyOS
  answers. The web server doesn't wait for it, and requests are answered from
  memory. Only during the first attempt for a version they wait, for up to 10
  seconds.
- **After an update of VyOS**, `/api/system/info` returns another version. From
  then on, the old list isn't used, and the new one is read once.
- **Without a list**, `options` is `null`, which means "unknown", not "none". The
  rest of the app works as usual. That is so if the file is missing, has another
  form, or has fewer than 1,000 options. The log has one warning with the
  reason, but nothing from the file. The app tries again every minute, 10
  times, and then only when the version changes.
- **In the browser**, `useRouterOptions` loads the list once after signing in,
  after the system info, because only that tells the backend about an update. It
  loads it again when the app gets a system info with another version. Until
  then, `has` says yes to every option. Pages wait for the list together with
  their configuration (`LoadState`), but not longer than 3 seconds. A page that is
  opened later asks again for a list that was missing.
- **Pages** for an option that the router lacks don't exist (`usePageExists`). While
  the list is loading, menus and the search leave them out, so that nothing
  disappears again.
- **Files for VPN clients:** `generate` in the same answer says which ones the router can
  create. The app looks whether the files of the commands are there, and whether the
  script for OpenVPN knows `tls-crypt`, not at the version. While that isn't known, it is
  missing, and nothing of these files shows.
- **Before a commit**, the bar names queued changes that set an option the router
  lacks, such as those from before an update of VyOS, and can discard them. Each is
  discarded with all that was queued in the same step, because half of a form could
  break something. Deletions and changes from the Config Tree aren't checked, and
  import, history and backup don't use the queue.

### The script of the update check

Some versions of VyOS run text from the update file as a command with the
automatic update check ([security.md](security.md#the-automatic-update-check-of-vyos)).
`RouterOptions` also reads the script of that check
(`vyos.UpdateCheckIsSafe`, `show file`), for each version of VyOS, and answers
`updateCheckSafe` in `GET /api/config/options`. It is true only if the script
contains `call(['wall'` (the name is an argument) and not `call(f'wall` (the
name is in a shell command). Otherwise, or if the script can't be read, it is
false, and the page shows its warning. The script is read before the first
answer for a version, so a page doesn't show the warning by mistake. If that
read fails, it is tried again like the vendors, but `useRouterOptions` keeps its
answer until the next version: reload the page after that.

### Vendors of devices

The neighbors, the devices behind bridge ports, the DHCP and DHCPv6 leases and the
Wi-Fi devices have an optional `vendor` next to each MAC address.

- **Source:** `/usr/lib/udev/hwdb.d/20-OUI.hwdb`, the list of the IEEE as systemd
  ships it (about 3 MB, 49,310 usable entries on rolling and 2026.02). `RouterOptions` reads it
  with `show file` right after the options, in the same loop: again after an update
  of VyOS, and again every minute (10 times) if it failed. It takes 0.45 s on a test
  router, and the list needs about 4 MB in memory. Pages never wait for it. `vendor`
  is absent until it is read, and if the router has none the log has one warning.
- **Lookup:** the longest prefix of 9, 7 or 6 hex digits wins. Entries of the
  "IEEE Registration Authority" don't count, because they stand for a block that has
  been split. An address with the "locally administered" bit shows "Private address",
  because phones make them up. Group addresses, DUIDs and anything else that isn't a
  MAC address get none. The names are text, the pages never show them as HTML.
- **Not for** the addresses of the router's own interfaces and of containers.

### Problems below every page

The red bar "… need attention" (`NeedsAttention.tsx`, `useHints.ts`) is part of
the layout, so its states are queried on every page. It has no rules of its own. What
counts as a problem is decided by the functions in `frontend/src/lib/` that also
color the states on the pages, so that a hint and its page never disagree.

- It starts when the first page has loaded its own data (`usePageSettled.ts`),
  because older versions of VyOS answer one request after the other.
- It asks for a state only if the committed configuration has something to
  check, and only with commands that VyOS answers fast. The result of a disk
  check is used if the user has run one, but never requested.
- A problem has to be in two answers in a row, at least 10 seconds apart: right
  after a commit, much is still starting. So the first hints can take one refresh
  interval to appear. With auto-refresh off, the second answer only comes when
  a page asks for the same state again or after a commit. `store/hints.ts` keeps
  this in memory.
- Errors of interfaces count from the first answer after the app was opened. The
  recording of the throughput (below) compares them on every page.
- OSPF neighbors in a VRF are not checked: every page would have to ask for the
  configuration of the VRFs first, also on routers without any.
- If a state can't be loaded, its hints disappear, and a line on the
  Dashboard names it. The app never says that everything is fine.

### Dashboard live charts: bytes/sec is derived client-side

`show interfaces kernel json` (`ip -j -d -s address show`) has always
returned a `stats64` block of cumulative rx/tx byte counters, but
`vyos.ShowInterfaces` ignored it until the Dashboard's live CPU/memory/
throughput charts needed it — `Interface.RxBytes`/`TxBytes`
(`backend/internal/vyos/interfaces.go`) now decode it, as `*int64` so
"no stats reported" and "genuinely zero traffic" stay distinguishable.
These are still just a snapshot, though: VyOS/the kernel only ever
reports a running total, never a rate, and the backend itself is
stateless (it only keeps the last reading for a few seconds, see below) — so turning two cumulative snapshots into a bytes/sec
figure is entirely a frontend calculation
(`frontend/src/store/liveCharts.ts`), which also accumulates the history
of CPU load, memory and storage.

All of it is recorded app-wide, not just on the Dashboard:
`useLiveChartsRecorder` (mounted once in `Layout`) polls the
interfaces every 2 seconds on every page and records the last 5
minutes for every interface, so the Dashboard charts open pre-filled
with whatever was recorded while the app was open. CPU, memory and
storage need four op-mode commands, about a second on VyOS 2025.11, so
they are polled every 10 seconds on pages other than the Dashboard, and
for the first time 10 seconds after the app was opened: the page itself
comes first.

While the browser tab is in the background, everything is polled every
10 seconds. Browsers slow this down further after some minutes, and
nothing is recorded while the computer sleeps.

For this, more open tabs don't mean more requests to the router: they say
with `maxAge` how old a reading may be, and the backend answers with the
last one if it is new enough (`shared_reading.go`). Every request that
can change something makes the last reading too old, so a commit shows
at once. Rates are calculated with the time of the reading
(`measuredAt`), not with that of the answer.

The routing table is the big one: 50,000 BGP routes are 28 MB of JSON, and
the router sends them as one JSON string inside another. Reading that into a
string, copying it for the decoder and decoding it into a map needed 130 MB
for one request (45 MB now), and every request at the same time needed as much again. So
`vyos.ShowRoutes` reads the answer as a stream (`stream.go`): it unescapes the
string while the decoder reads it, and decodes one route at a time. An answer
that doesn't start with `{"success": true, "data": "`, such as an error, is read
as usual. For each VRF, `/api/routes` has a reading of its own that open tabs
share, and requests at the same time wait for it (the frontend asks for two
seconds). The example configurations give the container 256 MB, so the image
sets `GOMEMLIMIT=192MiB`, which a container can override. The page shows 100
routes, but filters all of them in the browser. Filtering and cutting in the
backend would cut the rest, 11 MB for the routes that a reading keeps, but
needs a request for every letter of the filter.

This was chosen over having the backend collect in the background, which would keep the
router busy when nobody is looking and end the backend's statelessness.
The trade-off: a page reload, a new tab, or the first visit starts
empty. Logout clears the recording. Since every poll renews the login,
recording pauses after 5 minutes without mouse or keyboard input on
any page but the Dashboard, so an unattended tab is still signed out,
about 35 minutes after the last input. The time doesn't run in a
background tab, which stays signed in (see
[security.md](security.md#session-model)). Pausing drops the recording,
so a paused Rate column shows "—" rather than an old rate.

While the Dashboard is open, all of these poll every 2 seconds
(`LIVE_CHART_REFETCH_MS`) rather than at the shared 15/30/60s preference above. Even
though it's the same synchronous op-mode round-trip described above,
firing it every 2 seconds is a meaningfully higher rate than anything
else in this app asks of the router, so the "Live charts" toggle (kept
in the same in-memory store, so "off" stays off across page changes
until a reload) turns it off: the shared preference then applies again.
Turning it off also drops the recording, so an old rate is
never shown as current when the Dashboard is opened later; the charts say
"Live charts are off" instead. `UsageChart.tsx` (a hand-rolled
SVG line/area sparkline, not a charting library dependency — matching
this app's existing preference for small hand-rolled SVG over a
library, e.g. `ThemeToggle.tsx`) renders whatever bounded, in-memory
sample history has accumulated; none of it is persisted, the same as
every other "live", non-historical view in this app.

`UsageChart.tsx` places each point by its actual elapsed time from the
newest sample within a fixed `windowMs` span (5 minutes here), not by
array index — the newest point is always pinned to the chart's right
edge, and a point exactly `windowMs` old sits at the left edge. This
matters because index-based spacing (`x = i / (pointCount - 1)`) would
silently rescale/compress *every already-drawn point* each time a new
sample arrived, since the denominator changes with the count; the
time-based mapping instead shifts existing points left at a constant,
real-time-matched rate as new ones arrive at the right, with old ones
dropping off the left edge — the scale itself never changes. The same
component labels its scale and time span, repeats the latest, lowest and highest
values as a text alternative, and tracks pointer position to show a Grafana-style hover
tooltip (crosshair line, a dot per series, a floating box with the
exact timestamp/value at the nearest point) — still hand-rolled SVG
plus a few HTML overlay elements (used for the dots/tooltip
specifically because the chart's `preserveAspectRatio="none"` stretches
x and y independently, which would turn an SVG `<circle>` into a
visible ellipse).

### Interface link speed and duplex: one request per Ethernet port

`show interfaces kernel json` has no link speed or duplex. The only
source reachable through the REST API is `show interfaces ethernet
<port> physical`, which prints plain `ethtool` text for one port at a
time. `GET /api/interfaces/link` (`handleInterfaceLinks`) therefore
lists the interfaces, keeps only the Ethernet ports themselves
(`vyos.IsEthernetInterfaceName`, the same name rule as the frontend's
`isEthernetInterface` - never VLANs or virtual interfaces), and runs
that command once per port, parsing the `Speed:` and `Duplex:` lines
(`vyos.ParseEthtoolLink`). "Unknown" values (link down, virtual NICs)
are left out, and a port whose lookup fails is skipped instead of
failing the whole response. The whole request, including listing the
interfaces, is capped at 45 seconds (under the server's 60s write
timeout); after that the ports collected so far are returned and a
warning names the port the lookups stopped at, so a few hung ports
can't lose the response. Since this is one op-mode round trip per
port, the frontend fetches it at the shared 15/30/60s refresh interval,
never at the live-chart cadence.

### Bonds, bridges, link changes and the lease of the router

- The state of bonds, bridges and their members, and how long an address is
  still valid, come from `show interfaces kernel json` too, so they cost no
  request. `vyos.ShowInterfaces` passes on only the few fields that the pages
  show, because that answer is loaded every 2 seconds for the live charts.
- With LACP, a bond and its ports say "up" even if the other end is gone.
  `frontend/src/lib/interfaceState.ts` therefore goes by what the partner has
  sent, and the mode of the bond decides whether a member that doesn't carry
  traffic is a problem.
- `GET /api/interfaces/{name}/link-changes` runs `show bridge <name> detail`.
  VyOS passes any name to the routing service, so this works for every
  interface. VyOS also puts the name into a shell command, so the backend only
  accepts what can be the name of an interface (`vyos.IsInterfaceName`). It is
  one request per interface, sent only while its drawer is open.
- `GET /api/interfaces/{name}/card` says which speeds, offloads and ring buffers the
  network card of a port has, from `show interfaces ethernet <name> physical` and
  `... physical offload`. The drawer of the port offers only those. VyOS refuses to
  fix the speed with some drivers whatever the card says, so `ethernet_card.go` has
  the same list. What the card can do with interrupts isn't known.
- `GET /api/dhcp/client-leases` has what the router itself got from DHCP
  servers. It reads the text of `show dhcp client leases`, once a minute at
  most and only while the drawer of an interface with DHCP is open.
- `GET /api/bridges/macs` asks for each configured bridge in turn, and the
  frontend only sends it if there is one.

### WireGuard

- The browser creates all keys with Web Crypto (X25519, see
  `frontend/src/lib/wireguardKeys.ts`). The private key of a device is only in
  the window that shows its configuration: only the public key is queued.
  Browsers offer Web Crypto only with HTTPS. Without it, or if X25519 is
  missing, the form asks for a public key instead.
- `GET /api/interfaces/wireguard` asks for each interface in turn with `show
  interfaces wireguard <name> summary`. That is the only command with the time of
  the last handshake that works on all supported versions, and it hides the
  private and preshared keys itself. The backend passes on only public keys,
  times and traffic. 2025.11 prints the output of `wg show`, later versions one of
  their own.
- The public key of an interface comes from there too. For a queued private key,
  which the router doesn't have yet, the browser derives it.
- WireGuard has no connections, only handshakes, about every two minutes while
  there is traffic. After three minutes without one, a peer is "Not connected",
  which is normal for a phone. Only a peer with an address and a keepalive can be
  "Down", because the router then keeps trying.
- VyOS accepts the same allowed address for two peers, but WireGuard gives it only
  to the last one, so the form warns.

### OpenVPN

- `frontend/src/lib/openvpnForm.ts` says which options each mode has. Another mode
  drops those that only the old one has, and with a server also its clients.
- `GET /api/interfaces/openvpn` lists the clients of the servers, from `show
  interfaces openvpn server`. 2025.11 calls it `show openvpn server` and answers the
  other one with nothing. OpenVPN writes the list every 30 seconds. Names and
  addresses are personal data and never in the log.
- VyOS has no state for the other modes. The interface of a client is only up while it
  is connected, but OpenVPN notices a lost server only after the keepalive time. With
  `persistent-tunnel` it stays up, and that of a site-to-site tunnel always is. The
  pages then say "Unknown".
- VyOS accepts some settings that OpenVPN doesn't start with, such as a login outside
  of the client mode or a `server bridge` without a gateway. The form treats them as
  errors. An empty `authentication` still asks for a login, so it is removed as a whole.
- For a single client, VyOS writes IPv6 addresses and networks into the options for
  IPv4. The form warns.
- Without a MAC address, so with `device-type tun`, some options of IPv6 addresses make
  the commit crash. The form doesn't offer them there.
- The file for a client comes from `generate openvpn client-config`. Versions before 2026.11
  leave the key for tls-crypt or tls-auth out, so the button is hidden then. All
  versions write several ciphers after `cipher`, and OpenVPN doesn't start with that: the
  app removes the line, `data-ciphers` has the same ones. `pkigen.VPNServer` refuses
  certificates with which the client couldn't connect, with the reason.
- 2025.11 has no `mtu`, `ip-version` and `data-ciphers-fallback`. Later versions need the
  last one for a site-to-site tunnel with certificates.

### Bridges, bonds and network cards

- On a VLAN-aware bridge, VyOS takes VLAN 1 away from every member that has no
  `native-vlan` or `allowed-vlan`, so it carries nothing. The bridge itself always is in
  VLAN 1. The form therefore puts members into VLAN 1 when the bridge becomes
  VLAN-aware, and warns about addresses that no member leads to.
- VyOS rejects VLANs of members and `vif` without `enable-vlan`. Switching it off
  removes the VLANs of the members with it.
- The kernel accepts less than VyOS: `max-age` from 6, and with STP a
  `forwarding-delay` from 2 to 30. Other values make the commit crash.
- A bond checks its members either by their link or with ARP. VyOS sets
  `mii-mon-interval` at every commit that changes the bond, which stops ARP, but starts
  ARP only when the bond is created or its mode changes.
- VyOS accepts offloads and interrupt options that the card doesn't have, with a
  warning that the API only returns as text. It rejects speeds, flow control and ring
  buffers. An empty `ring-buffer` or `interrupt-coalescing` is checked too, so they are
  deleted with their last value.
- 2025.11 has no `interrupt-coalescing`, `switchdev`, `offload rx` and
  `disable-learning`.

### Internet access

- The options of DHCP, DHCPv6 and prefix delegation are the same for all types of
  interfaces and VLANs: `frontend/src/lib/interfaceOptions.ts` reads and queues
  them, and `DhcpClientFields` shows them.
- VyOS has no command for a delegated prefix. `frontend/src/lib/delegatedPrefix.ts`
  finds the addresses that the networks got from it: those that the live data has
  and the configuration doesn't.
- The interface of a PPPoE connection only exists while it is connected. With
  `connect-on-demand` it always exists, with a placeholder address until there is
  traffic. VyOS makes it anew for each connection, so it is up since the
  connection began. The routing service of 2025.11 often misses that the interface
  was renamed from `ppp0`. Then the page shows no time. None of this needs the log of the
  connection, which contains the user name.
- DHCPv6 gives no default route, only router advertisements do, and VyOS ignores
  them without `ipv6 address autoconf`. With PPPoE, 2025.11 also has no IPv6 at all
  without a node below `ipv6`. The form warns about both.
- VyOS accepts a part (`sla-id`) that is too large for the prefix. The client then
  cuts it off, so that two networks can get the same one. The provider can also
  give more than was asked for, so this is only a warning.

### DHCP server

- The options for devices are the same for a network, subnet, range, reservation and
  client class: `frontend/src/lib/dhcpOptions.ts` reads and queues them, and
  `DhcpOptionFields` shows them. `Dhcpv6OptionFields` is the same for DHCPv6.
- The most specific place wins: reservation, range, subnet, network and only then the
  client class. A boot file is sent twice, in the header and as option 67. In the
  header the class wins, so devices get two different files if the network has one too.
- Devices that get static routes take the default route from them. VyOS adds it only if
  the default router is set in the same place, so the form warns.
- VyOS accepts several settings that don't work, and the pages warn about them: with
  a listen address the server only answers relays, a range loses its client class if
  an address in it is excluded, and a wrong source address of the high availability
  keeps the whole server from starting.
- Updates of a DNS server are on as soon as there is a `dynamic-dns-update` node. A
  zone only matches with a dot at the end of its name, which the app adds. A zone
  without a DNS server stops all updates.
- VyOS rejects a server whose networks or client classes are all disabled, or that uses
  a class or key that doesn't exist. `dhcpServerProblems.ts` finds this in the queue.
- 2025.11 has no client classes and no log level. It accepts the UniFi controller and
  the check for free addresses, but does nothing with them.

**In a VRF**, below `vrf name <name> service dhcp-server`, are the same options. Its
pages are those of the router: `DhcpServerPages` puts them into `VrfScope`, and
`useDhcpServer` tells them where they are. Measured on 2025.11 and rolling:

- Each server is a process of its own with its own leases. They run side by side, also
  with DNS updates and high availability. `show dhcp server vrf <name> leases` answers as
  fast as for the router, so `GET /api/dhcp/leases` takes `?vrf=`.
- **An address that exists twice:** without chosen interfaces, the server takes the first
  interface with its address, also one in another VRF, and gives out addresses there
  instead of in its own network. The other VRF doesn't need a server for that. With
  chosen interfaces, two VRFs can have the same address. The router itself and a VRF
  can't: the server that starts second gives out nothing.
- For DHCP, VyOS doesn't look at the VRFs of the interfaces. It accepts a server whose networks or
  chosen interfaces are all in another VRF. `dhcpScope.ts` finds these cases.
- **Names of the devices** go to the host names of the router, but the script of VyOS
  looks up the domain in the router's own server, by the ID of the subnet. So the names
  get no domain, or that of another network with the same ID.
- Deleting the server or its VRF really stops it. VyOS accepts both.
- The log of the server in a VRF is only in the system log: `show log dhcp server vrf`
  never ends, so the API can't read it.

### DHCPv6 server

Its pages have the same choice of a VRF. Measured on 2025.11 and rolling, for the
server of the router as well:

- **A network needs its interface.** The server doesn't know which of its subnets a
  device is in, not even if an interface has an address in it. Without the option
  `interface` for the network or one of its subnets, only relays can ask for addresses.
  All subnets of a network share one interface: Kea rejects a second one, so each
  interface needs a network of its own.
- **A relay has to send to the link-local address of a VyOS server or to the group
  `ff02::1:2`.** Measured on rolling and 2025.11 with the relay of VyOS, a client behind
  it and the server on a second router, in the same network (`dev-vm.sh start --second`):
  - To a global address of the server, the client got nothing, not even with
    `listen-interface`. Kea only opens sockets for the link-local address and the group of
    an interface, so the relay got "port unreachable".
  - To the link-local address (`fe80::…`), the client got an address, and the relay
    forwarded each message once.
  - To the group, the client got an address too, but the relay forwarded each message again
    and again, `max-hop-count` + 1 times (3 times with a limit of 2, 11 with the default 10).
    The relay seems to hear its own packets on the upstream interface.
  - The field for the servers on the DHCPv6 relay page says so. The test is
    `service-dhcpv6-relay.spec.ts`, on one router with the server in a VRF. Not measured:
    a server behind other routers.
- Without `listen-interface`, the server answers on all interfaces, also on those in
  other VRFs. With several servers, each tells the devices of the others that it has no
  address. One client then needed more than 14 seconds instead of 2.
- Disabled interfaces don't count, also for DHCP: the servers skip them.
- A server also gives out addresses on an interface outside of its VRF, if it is chosen.
- An address that exists twice is no problem, because only the interface counts.
- **Delegated prefixes:** VyOS adds their routes to the main routing table, also for a
  VRF. In the VRF, the networks behind these devices are unreachable without a static
  route.
- `dhcpv6Scope.ts` finds these cases for the pages.
- Router advertisements have no option for VRFs and need none: `radvd` also sends them
  on interfaces in a VRF, and answers there.
- Kea accepts one reservation for each device in a subnet. "Make static" therefore adds a
  second address or prefix of a device to the reservation that it has.

### Rarer options of other pages

- What applies between two zones without a ruleset is not always the default of
  the target zone. For traffic that the router itself sends, VyOS skips the default
  rulesets of a zone that has any ruleset for the local zone, and ends with the
  default action of the local zone. `appliedBetween` in
  `frontend/src/lib/firewallZoneForm.ts` knows this, so that the table is right.
- A change to `service https` is committed by VyOS in the background: it answers
  with success before it checks anything. The API then restarts, and is away for up
  to a minute.
- `certificates verify-client required` locks out this app for certain, because it has
  no certificate to show. With `optional`, and with OpenID Connect, its API key keeps
  working. But every certificate of the CA, or every token for the audience, then
  gives full access too. The page says both.
- VyOS accepts hardware timestamps for NTP on an interface that can't do them, and
  the NTP service then doesn't start.
- OpenSSH keys in the PKI can only be of the type `ssh-rsa`. Their public key is masked
  like a private one, because both are called `key`.

### Tunnels and other virtual interfaces

- `VirtualInterfaces` is the page of every type without VLANs, and `InterfaceCards` of
  those with VLANs. A new type needs its format and fields, a page, a route, and a row
  in `areaTabs.ts` and `searchEntries.ts`.
- `frontend/src/lib/tunnelForm.ts` says which options each kind of tunnel uses.
  VyOS rejects some of the others and ignores the rest. A field that doesn't fit
  the kind stays visible while it has a value, so that nothing is lost unseen.
- A tunnel is "up" as soon as it is switched on, and VyOS has no keepalive for it.
  The page says so instead of showing a green state. A VTI is different: VyOS
  switches it on with the IPsec connection.
- The key of a GRE tunnel is no secret, but it is masked like everything called
  `key`. The app can therefore not tell whether two tunnels have the same one.
- VyOS lets you delete an interface that a route, a firewall zone or an IPsec peer
  still uses. With a peer, every later change of IPsec then fails.
  `frontend/src/lib/interfaceUses.ts` looks for the name in the whole configuration
  to warn about it.
- 127.0.0.1 and ::1 always stay on `lo`, whatever the configuration says.
- VXLAN, GENEVE and L2TPv3 need 50 bytes for each packet, and VXLAN and GENEVE 70 over
  IPv6. If VXLAN has a `source-interface`, Linux refuses a larger MTU than what fits,
  and the commit crashes, also with the default of 1500. So the form asks for a smaller
  one. MACsec always needs 40 bytes less than the interface below.
- VXLAN accepts VLANs and `neighbor-suppress` only in a bridge, and `external` next to
  other VXLAN interfaces only with `vni-filter`. `vxlanProblems` finds that in the queue.
- VyOS accepts some options that Linux doesn't, and then crashes: a flow label for
  IPv4 or `inherit`, a VNI filter without `external`, and the same VNI, port and other
  side twice. The forms treat them as errors.
- The other end of a VXLAN, GENEVE or L2TPv3 tunnel can't be a VRF of the same router.
  To test them, it takes a network namespace.
- MACsec with MKA is only up while another device has the same keys. The name of the
  key (`ckn`) is no secret, the devices send it unencrypted. With MKA but without
  `encrypt`, VyOS doesn't use the keys and nothing gets through. A name with an odd
  number of digits is accepted, but the service doesn't start.
- VyOS accepts another `source-interface` for a pseudo-Ethernet interface, but doesn't
  move it before the next start.
- The two ends of a virtual cable have to name each other, so the form of one end also
  adds the other. VyOS can't take an end out of a network namespace, and can't add
  VLANs to it there. It deletes a cable to a namespace only if the end in the
  namespace has the lower number, or together with the namespace.
- As long as a VLAN of a virtual Ethernet interface redirects or copies traffic, every
  commit with QoS crashes.
- A disabled input interface drops everything that is redirected to it.
- VLANs in VLANs are `vif-s` and `vif-c`. `parseVlans` returns all three kinds, with
  100.200 as the number of an inner one. Linux allows 15 characters for the name of an
  interface, which long numbers can exceed.
- With NAT, a tunnel whose own packets go through a VRF receives nothing (measured
  with SIT and GRE between two ends on one router). An empty `nat` node is enough for
  that. The end outside of the VRF still receives.

### Wi-Fi, mobile connections and 802.1X

- VyOS checks little of a Wi-Fi network: hostapd refuses the rest, and the network just
  doesn't start. `frontend/src/lib/wirelessForm.ts` therefore sets what has to fit
  together: one choice for band and generation, and one for the width of the channel, which
  is up to four options. Each combination was tried with virtual cards.
- With WPA3 and no `capabilities`, the commit crashes. An empty `capabilities ht` is enough
  to avoid that. The default of VyOS, WPA and WPA2 without a cipher, ends in TKIP, which
  switches off everything newer than 802.11g.
- As an access point, VyOS writes RADIUS servers without their address, so WPA Enterprise
  doesn't work, on 2025.11 and on rolling. As a client, it only joins networks with WPA.
- The Wi-Fi password is `passphrase` before 2026.11, and `password` since then.
  `passwordLeaf` goes by what is configured, and otherwise by the version.
- `security station-address mode accept` means everyone but those in `deny`, and `deny`
  nobody but those in `accept`.
- Without a Wi-Fi card, VyOS crashes before it checks anything. The backend replaces that
  error with a sentence.
- `GET /api/interfaces/wireless` asks for the connected devices of each network that is on
  the air (0.3 seconds each). There is no list of nearby networks: a scan takes 5 to 13
  seconds, interrupts the devices, and finds nothing from an access point.
- `GET /api/interfaces/wwan` has the reception of the modems. 2025.11 prints it in the
  format of the modem's own tool, so nothing is shown there.
- Without a modem, each commit that changes a mobile connection waits for it for a minute,
  longer than the app waits for VyOS. 2025.11 fails instead, also if it is disabled.
- VyOS never sets a default route through an SSTP connection, although it has options for
  it. It puts the interface into its VRF only with the next commit after it has connected.
- 802.1X only works with a private key without a passphrase. VyOS rejects the others,
  although it has an option for the passphrase. It also rejects an empty `eapol`.
- Linux can simulate Wi-Fi cards that reach each other (`mac80211_hwsim`, part of the VyOS
  image). The e2e test loads it, and connects a client to an access point.

### DMVPN

- One page for two parts of the configuration: `protocols nhrp tunnel` and the
  `vpn ipsec profile` that encrypts it. VyOS has no option for the role: a tunnel
  with an entry in `nhs` is a spoke, all others are hubs
  (`frontend/src/lib/dmvpnForm.ts`).
- `GET /api/vpn/dmvpn/peers` is `show ip nhrp cache`, which takes about 0.1 seconds and
  is the same on 2025.11 and rolling. A spoke is connected if it has an entry `nhs` for
  its hub. FRR drops a router that is gone only after the hold time.
- While `protocols nhrp` has any tunnel, VyOS rejects each change to **every** tunnel
  interface with an address that doesn't end with `/32`, so also with IPv6. The page names them.
- VyOS crashes if `protocols nhrp` is left without a tunnel, so it goes with the last one.
- 2025.11 accepts an NHRP tunnel without its interface or network ID, and then nothing
  works. Newer versions reject it. The form always asks for both.
- NHRP also works between two tunnels on the same router, which the e2e test uses. IPsec
  doesn't: it was tested once by hand between two VMs, with rolling.

### IPsec, L2TP, PPTP, SSTP and OpenConnect

- VyOS restarts IPsec if `options threads` or `options dos-protection` change, which cuts
  all tunnels. All other changes keep them. `vpn ipsec interface` only counts when IPsec
  starts the next time. The form warns about both.
- `vpn ipsec log subsystem` does nothing. Neither does `disable` below the
  `identity-based-config` of OpenConnect: VyOS still uses the files. The hints say so.
- Every change to L2TP or PPTP restarts the server and disconnects its users.
- 2025.11 and 2026.02 crash at the commit with `local port` of a remote access connection. The hint says so.
- An interface that a tunnel takes its address from has to use DHCP at that time.
- PPPoE and IPoE servers run on the same daemon as L2TP, PPTP and SSTP, see the next section.
- What VyOS calls the maximum of concurrent sessions only limits how many are signing in
  at the same moment (`max-starting` of accel-ppp).
- Profiles for IPsec clients come from `generate ipsec profile`. The scripts print their errors with exit code 0,
  and the API calls that a success, so the app looks at the text. VyOS always writes a
  certificate for the router and a user name and password for the client, so there is no profile for
  other login methods. If several proposals fit, the script asks which one to take, which
  doesn't work over the API: the page then says what to change.
- The commands for Windows mix up the settings of IKE and ESP, and have names that Windows
  doesn't know for ciphers without GCM and for SHA-1. They only work if both use the same
  cipher, `aes128gcm128` or `aes256gcm128`, with `sha256`. The app refuses all others.
- The profile for Apple devices has the DH group of IKE for ESP too. The router wants that of
  `pfs`, and with `enable` that of its first IKE proposal. A connection with the wrong one
  fails at the first change of the ESP keys, so the app corrects it. For Windows it refuses
  the commands if `enable` means another group than theirs.
- Apple devices compare the name of the router (`local-id`) with the alternative names of its
  certificate, and Windows the address, also with the common name (`pkigen.ServerNames`).
  The app refuses others. The name that VyOS writes as `ServerCertificateCommonName` is
  replaced by `local-id`, because Apple devices ignore common names since iOS 13.
- The profile for Apple devices has the CAs of the connection (`ca-certificate`) and those
  above them. If a CA under PKI signed the certificate of the router and isn't among
  these, the app refuses (`pkigen.CheckTrust`). Any other CA can be a public one, which the
  devices know.
- VyOS leaves the `prf` of an IKE proposal out of both, so the app refuses a proposal whose
  `prf` isn't that of its hash.

### PPPoE and IPoE servers

`AccelPppServer` is the page of all five servers on accel-ppp, and `vpnAccelPppForm.ts`
has their options. `accelInterfaceForm.ts` has what only these two have: interfaces, and
the devices of IPoE. Checked with real clients on 2025.11 and rolling:

- VyOS restarts IPoE, L2TP and PPTP for every change, and SSTP never: it only reloads. The
  devices of IPoE only come back when they renew their lease. PPPoE is restarted for
  interfaces, IPv4 and IPv6 pools and the address of RADIUS for changes (CoA), and
  since 2026.11 for RADIUS servers and the ID of a client. It is never restarted for
  local users, and reloaded otherwise. A reload keeps the sessions, but loads no modules, so
  IPv6 and scripts have to wait for a restart.
- After a reload without `any-login`, PPPoE still accepts every password. Only a restart
  ends that. With `any-login`, the address and limits of a user don't count.
- IPoE signs a device in with its interface as the name and its MAC address as the
  password. Of several devices with the same interface and VLAN, only the first in
  the configuration gets in.
- The kernel module that reports missing VLANs has one listener. If the PPPoE and the IPoE
  server both run, `vlan-mon` only works for the one that started last, also if the
  other one doesn't use it.
- 2025.11 has no `any-login` and no times for the leases of IPoE.
- `show pppoe-server sessions` and `show ipoe-server sessions` take 0.1 to 0.5 seconds.

### Connection tracking, traffic export and IP options

- A rule below `system conntrack timeout custom` replaces **all** timeouts of its connections:
  those it doesn't set get the defaults of VyOS, not `firewall global-options timeout`. The first
  matching rule counts. 2025.11 applies the rules before the connection is tracked, so they do
  nothing there.
- A rule below `system conntrack ignore` without a condition matches everything. In the IPv6
  ones, VyOS accepts a MAC group but ignores it. It rejects `!` for the protocol and the
  interface, and `tcp_udp`.
- An event below `system conntrack log event` without protocols logs all of them. Without any
  event, the logger doesn't start. The form therefore removes the node with its last protocol, and
  `log` with the last event.
- `system frr` only writes a file that FRR reads when it starts. VyOS 2025.11 can't use
  NetFlow version 5, and no version can use an engine ID together with it.
- On rolling, each commit that changes `system ipv6` switches off duplicate address detection on
  all interfaces if `strict-dad` isn't set, until an interface changes or the router restarts.
- There is no live state of NetFlow and sFlow: `show flow-accounting` prints every connection in
  memory, `show sflow` takes 2 to 4 seconds, and neither knows whether the collector gets anything.

### VPP dataplane

- The pages are an area of their own at `/system/vpp`, but not in the menu, because few routers use
  VPP. The way there is the last tab of System, and the search.
- Until 2026.02, VyOS had an early VPP with its options in other places (`vpp interfaces`,
  `vpp nat44`, `driver` for each card). The pages don't exist there. They need `interfaces vpp`, which
  only the later one has (`frontend/src/lib/switchedPages.ts`).
- VyOS wants 8 GB of memory, 4 cores, isolated CPUs and huge pages. The last two are `system option
  kernel` and only count after a restart. `vppNeeds` calculates the memory like
  `config_resource_checks/memory.py` of vyos-1x, for one NUMA node.
- A card that moves to VPP disappears from the kernel, and a tap interface with the same name, address
  and MAC takes its place. Measured on a VM: connections through the card stop for 13 to 15 seconds when
  it moves and at each change below `vpp settings`, and for 2 when it returns. While VPP is stopped,
  the interface doesn't exist at all.
- The tap only gets what is for the router itself or for a card outside of VPP. So the firewall
  still protects the router, but not the networks behind it, and the counters in `show interfaces` are too low.
- An outside interface of NAT44 drops connections to the router itself, unless an exclusion with
  `external-interface` allows them. CGNAT drops them on both sides, and an exclusion of the address didn't help.
  An ACL drops what no rule permits, also for the router.
- The pools and exclusions of NAT44 only accept whole interfaces, although the sides can be VLANs.
- VyOS rejects an empty `acl ip`, `acl mac`, `address-pool translation` and direction of an ACL, so
  they go with their last entry. It rejects the removal of `vpp` while `interfaces vpp` or the
  `vpp-exporter` exist. `frontend/src/lib/vppProblems.ts` says so before the commit.
- `GET /api/vpp/status` is `show interfaces vpp`, which takes 0.3 to 0.9 seconds and also says why VPP
  doesn't run. `show vpp status` says more, but 2026.11 doesn't have it yet.

### Diagnostics

Everything on these pages runs only on request (`diagnostics_handlers.go`,
`useDiagnosis.ts`). A diagnosis goes on if another page is opened, and its
result stays in the memory of the tab until the user signs out.

- **Ping** (`/ping`): VyOS 2026.03 and older have no such endpoint. Their web
  server answers with a 404, which is how the app notices.
- **Traceroute** (`/traceroute`): VyOS prints a Python dict, not JSON.
  `pythonliteral.go` translates it part by part and refuses everything else.
- **Connections** of an address (`show conntrack table`): VyOS can only list
  all of them. The backend compares the addresses before and after NAT and
  passes on up to 200 connections.
- NAT > Translations reads the same table, also only on request
  (`useOnRequest`) and with up to 200 connections. The backend filters by kind,
  address, port and protocol (`POST /api/nat/translations`).
- **Processes** (`show system processes extensive`): not `show system
  processes`, whose command lines can contain passwords. The CPU load is left
  out, because it is always 0 there.
- **Time:** ping waits 10 seconds for the last answer. A traceroute takes 6
  seconds, but VyOS looks up the name of each hop: without a DNS server that
  answers, 23 hops took almost 3 minutes. The limits are 1 and 4 minutes, and the
  handlers extend their write deadline to match.
- **Privacy:** targets and addresses show who talks to whom. They are sent in
  the body of a POST request, and neither they nor VyOS's answers are logged.

### Logs: no incremental fetch, no streaming — polling and merging instead

`GET /api/logs` (`backend/internal/api/log_handlers.go`) wraps `show
log ...` and `show container log <name>` behind a small, explicitly
whitelisted `?source=` value (`system`, `firewall`, `ssh`, `https`,
`dhcp-server`, `vpn`, `frr`, plus the parameterized `facility`/
`priority`/`container`) rather than accepting an arbitrary op-mode path
from the frontend — VyOS's own `show log` command tree has several
dozen subcommands (per-protocol, per-rule, per-interface variants for
things this app doesn't have dedicated log UI for), and exposing all of
them would be far more generic op-mode-command-running surface than a
"view this app's own areas' logs" feature needs.

Two real constraints shaped this feature, both confirmed against
vyos-1x's own `op-mode-definitions/show-log.xml.in` and
`container.xml.in`:

- **No time-range/incremental fetch mode exists at all** — no
  `--since`/`--until` equivalent anywhere in the log command tree.
  Every fetch is a fresh, bounded "last N lines" snapshot, the same
  constraint the Dashboard's live charts work around by diffing
  successive polls — here, `frontend/src/lib/mergeLogLines.ts` finds
  the overlap between what's already displayed and what a new poll
  returned (the longest suffix-of-previous that matches a prefix-of-
  next) and appends only what's actually new, so the Logs page's
  opt-in "Load new lines every 5 seconds" (its own interval and toggle, same
  reasoning as the Dashboard's) reads like a live-appending tail
  instead of replacing/flickering the view on every poll.
- **Only two of those several dozen subcommands take a line-count
  parameter at all** (a bare `show log <1-9999>` and `show log tail
  <n>`, and the latter is newest-first, the opposite of every other log
  command's chronological order) — every per-service command (`show
  log frr`, `show container log <name>`, ...) returns its entire
  boot's/container's output completely unbounded.

The "system" source (VyOS's general, not-per-service log) is the one
place this actually bit: it originally used bare `show log`
(`journalctl --no-hostname --boot`, no bound at all), and a production
router with substantial log history since boot took long enough to
dump its *entire* journal that this backend's own request to VyOS's
`/show` endpoint timed out before VyOS ever finished responding -
truncating the response down to size after the fact
(`vyos.ShowLogTail`) doesn't help when the fetch itself never
completes. Fixed like this:

- `vyos.ShowLogTailBounded` (`backend/internal/vyos/logs.go`) uses
  `show log tail <n>` for the "system" source specifically instead of
  bare `show log` — VyOS can satisfy this by reading backwards from
  the end of the journal (`journalctl --reverse --lines <n>`) rather
  than generating the whole thing, so it stays fast regardless of total
  journal size. Its output is re-reversed back into the same
  chronological order every other source returns, for one consistent
  contract.
- Every log fetch (this bounded one and every per-service
  `vyos.ShowLogTail` call, which still has no server-side bound of its
  own) now uses `vyos.Client.ShowWithTimeout` — a longer, dedicated
  timeout (45s) instead of this Client's normal ~30s default, since a
  log fetch's duration is inherently far less predictable than this
  app's other, well-bounded calls. Deliberately kept under this
  backend's own `http.Server.WriteTimeout` (60s,
`cmd/vyos-client/serve.go`) — going past that would have this backend's own server
  abort the response before the longer client-side timeout ever got a
  chance to produce a clear error.
- `vyos.ShowLogTail` reads the answer as a stream (see the routing table
  above) and keeps only the last lines, and only those are masked. A log of
  42 MB took 13 s and 255 MB for 200 lines when the whole log was masked
  first. The masking looks for secrets within one line, so cutting first
  shows the same as masking first, including a value that is cut off at the
  end of a line. `TestShowLogTail_MasksAsTheWholeLogWould` checks that.
  A value that runs over several lines is only masked up to the end of the
  first, with or without this.

Like the Dashboard's charts, none of this is persisted or streamed
(no SSE/WebSocket — see `statusRecorder`'s doc comment in
`internal/api/server.go` for why that's deliberately still true): a
page reload or switching sources starts a fresh, empty accumulated
view.

## Container images: op-mode, synchronous, and immediate (no pending-changes cart)

`GET/POST/DELETE /api/container/images`
(`backend/internal/api/container_image_handlers.go`,
`backend/internal/vyos/container_image.go`) wrap `show container image`, `add container
image <name>`, and `delete container image <name>` — all three are
VyOS *op-mode* commands (a separate `/container-image` REST endpoint,
confirmed directly against vyos-1x's
`configsession.py`/`op_mode/container.py`), not part of `/configure` at all. That has two
consequences that make this feature look different from the rest of
the Container area (Containers/Networks/Registries, all staged through
the pending-changes cart and applied only on commit):

- **Every action here is immediate**, with nothing to stage or
  discard — the frontend (`frontend/src/pages/container/ImagesPage.tsx`)
  calls the pull/delete endpoints directly and refetches the list on
  success, the same way VyOS's own CLI behaves for these commands.
- **A pull can legitimately take several minutes** with zero progress
  reporting mid-flight, because VyOS's own `/container-image` endpoint
  and the underlying `podman image pull` are fully synchronous with no
  timeout on VyOS's side. Rather than introduce a background-job/
  polling architecture (new in-memory state this app has deliberately
  avoided everywhere else), the pull handler just extends *that one
  request's* write deadline via
`http.NewResponseController(w).SetWriteDeadline(...)` past the server's normal 60s
  `WriteTimeout` — a plain, long-lived synchronous request, matching
  VyOS's own model instead of working around it.

Two more details worth knowing if this ever needs revisiting:

- `show container image json`'s output is `podman image ls --format
  json`'s output **completely unreshaped** — VyOS's op-mode script
  (`container.py`) does `json.loads()` and returns it verbatim, so the
  JSON uses podman's own field casing (`Id`, `Names`, `RepoTags`,
  `Size`, ...), not this app's usual camelCase convention (the backend
  handler reshapes it before it reaches the frontend). A locally
  confirmed pull+list against real podman 5.6 showed a freshly-pulled
  image's human-readable reference under `Names` with `RepoTags: null`
  — which field actually holds it is unreliable/version-dependent, so
  `ContainerImage.Tags()` checks both and falls back to `["<none>"]`
  rather than assuming either is populated.
- **There is no force-delete option, anywhere in this app, because
  VyOS's REST API has no way to reach it** — `ContainerImageModel`
  (VyOS's own request schema) has no `force` field at all, even though
  the CLI's `delete container image <name> force` op-mode path exists
  separately. This isn't a choice this app made to simplify the UI;
  force-delete is genuinely unreachable through the endpoint this app
  talks to. A plain delete still surfaces VyOS's own clear error if the
  image is currently in use by a running container.
- **`/container-image` reports a failed pull or delete as a success**, with
  the error only in the text that Podman or VyOS's script printed (seen on
  VyOS 2026.12.24-0014-rolling). `containerImageError` in
  `container_image.go` finds it there. Without that, an upgrade would queue
  an image that was never downloaded.

This app's own name validation (`validateContainerImageName` in
`container_image_handlers.go`) exists because VyOS's `add_image`/
`delete_image` have none on their side at all — the name is
interpolated directly into a shell command by VyOS's own op-mode
script, so this backend rejects anything but a conservative
image-reference-shaped pattern before it ever reaches VyOS.

## Installing a VyOS image: what the router really does

Measured on installed routers (not the live ISO) with `e2e/dev-vm.sh start --installed`:
2025.11 and 2026.02 updated to 2026.11, and a rolling ISO installed on 2025.11.
Versions not named there were only read in the code of VyOS.

**The install** (`POST /image` with `add`, which runs
`image_installer.py --action add --no-prompt --image-path <url>`):

- The new image becomes the default boot image. Nothing reboots. The image appears in
  `show system image` only when its files are copied, and is made the default right
  after it. Whoever sets the old image as default again (`set_default`, which works)
  has to wait until the list shows the new one as default, or the installer overwrites it.
- It copies the saved `config.boot` and the rest of `/config` (scripts, `auth`,
  `user-data`; the `dhcp` folder ends up owned by root), the SSH host keys, the
  `known_hosts` of root, and those of the users (restored at the first boot). It copies
  nothing of `/home`, `/root` or `/etc`. Containers and their images are stored outside
  of the images, but the container configuration is part of `config.boot`: what was
  configured after the install is missing in the new image, for example a container.
- Unsaved changes: 2026.02 and 2026.11 answer 400, "There are unsaved changes to the
  configuration. Either save or revert before upgrade." 2025.11 doesn't check and
  leaves them out of the copy.
- It needs 2 GB free (400, "Image upgrade requires at least 2GB of free drive space.").
  The ISO is downloaded to `/root/<uuid>.iso` of the running image and removed at the
  end, but not if the installer is killed.
- The name is the version of the ISO. An image of the same name fails late with
  `Error: [Errno 17] File exists`, so delete it first. VyOS refuses to delete the
  default image (400), and to make the default image the default (400).
- The API doesn't queue installs: other requests (`/show`, `/retrieve`, `/configure`,
  `set_default`) answer during an install, and two installs at the same time both run
  (the second fails as above). Once, the first request of such a pair got `502`
  from nginx right away.
- It takes 10 to 20 s for an ISO of 550 MB from a server in the same network, and the
  rest is the download. A client that closes the connection doesn't stop it. After 600 s
  (`proxy_read_timeout` of nginx, also on 2025.11 and 2026.02) the client gets
  `504 Gateway Time-out` as HTML, not JSON, and the installer goes on and finishes.
- The text of a success has "Signature is valid" if it is. Without a `.minisig`, the
  install succeeds and says "Could not download minisig signature". With a wrong
  signature, the installer asks a question that nobody can answer, again and again, and
  the request doesn't end. The API keeps all of this output in its memory, 10 to 35 MB more
  per second. A router with 4 GB stopped answering after about two minutes, also on the
  console, until the kernel ended the API and the installer with it, up to ten minutes
  later. The keys of rolling and Stream are
  both on the router: a rolling ISO is valid on a Stream router.
- Errors of the download contain the address, with the login if it has one, and
  HTML-escaped characters.

**The first boot of the new image:**

- The API answers 45 to 80 s after `POST /reboot` (it answers before the reboot),
  minutes on a busy host. An unplanned reboot starts the default image, so the old
  image must be the default until the user decides.
- The migration leaves `/config/config.boot.<time>.pre-migration`, `/config/vyos-migrate.log` (the modules that ran) and
  `/tmp/vyos-config-status` (`0` if the configuration loaded). All three are readable
  with `show file`, on 2025.11, 2026.02 and 2026.11.
- `system option reboot-on-upgrade-failure` is `5` (minutes, allowed 5 to 30) in a
  fresh install already. If the migration or the loading fails, the new image stays
  up for that time, then VyOS makes the old image the default and reboots. Tried
  with the kernel option `vyos-fail-migration` on 2025.11 and 2026.02 as the old image.
  The new image stays in the list. The router answers on the API meanwhile, so
  nothing but the running version says that it failed.
- The way back is `set_default` and a reboot. The old image has the `config.boot` that
  it had when the new one was installed: later changes are missing there.

**Reading another image:** `/show` with `["file", "<image>://opt/vyatta/etc/config/config.boot"]`
works on 2025.11 and 2026.02, and the name of a rolling image too. `<image>://config/...`
is not found. The answer starts with a `FILE INFO` block and `FILE DATA`. An unknown
image gives "Image X not found." Files that aren't text are shown as a hex dump, SSH
keys included, so only a fixed path may be passed to it.

`clone system config` can't be called: `/show`, `/generate` and `/reset` refuse it.

### How the app installs an image

`POST /api/system/images` (`backend/internal/api/system_image_install.go`) runs the install in
the background, so it doesn't need the browser. The running image stays the default: only
`PUT /api/system/images/default` switches.

1. **Checks.** Each of these is a 409 with its own text: another install (of the app, or one that
   `show system processes` lists, such as from the command line), a commit that waits for its
   confirmation or was sent with Safe apply in the last two minutes (unless it is sure that
   it hasn't started a timer), changes that aren't saved, and a live system. VyOS only checks for
   unsaved changes itself on newer versions. The timer of a commit-confirm has the file
   `/run/systemd/transient/commit-confirm.timer` as long as it runs, no matter who started
   it. Unsaved changes are differences between `show file /config/config.boot` and the running
   configuration (`configdiff.Matches`).
2. **The install.** Only the checks take a turn of the [commits](#commits-take-turns). During the
   install itself, commits and reads go on as usual.
3. **The end.** If the connection is cut, the app watches the installer in the list of processes
   until it is gone. A connection that stays silent for 30 seconds after the end of the
   installer, such as after a reboot, counts as cut too. Only then, or after an answer of VyOS, it makes the old image the
   default again and checks the list, because both change the boot menu. It tries this for 5
   minutes. After an install that has failed, it only does so if the default has changed.

- The answer has `isDefaultBoot: true` if that didn't work, and `warning` says what the next reboot
  starts. `signatureValid` is only true if VyOS has said so. After a cut connection, its text
  is lost, so it is false.
- If the API uses 300 MB more than before, or after 30 minutes, the answer is that the
  installer hangs, and how to end it. VyOS has no request for that. The app goes on
  watching, because a slow install can still finish.
- The name in the answer is that of the image that the install has made the default. If
  somebody else installs an image at the same time and the name isn't certain, the answer is an error.
- During an install, rebooting and powering off are refused with 409, unless the installer hangs.
  Setting the default and deleting images are always refused. So are changes
  with Safe apply, which could reboot the router, and the app's own update: the download of
  its image, and a commit that changes its container. Other commits go on.
- `install` of `GET /api/system/images` has the state and the result of the last install, for a page
  that was closed meanwhile. It is only kept in memory.
- At its start, the app looks for an installer with the option `--no-prompt`, which only the API
  uses, on all five pinned versions. It watches it and restores the default as after a cut
  connection (`WatchImageInstall`), also if a user tries to install something meanwhile. If
  another image than the running one is the default already at the first look, the app leaves it
  and says so, because the user can have chosen it. If the install has ended before the app is back, the new
  image stays the default, and the page shows that the next reboot starts another version.
- The names of images are those that VyOS allows, without letters such as "ö" and without a "-" at
  the start. If the running image has another name, nothing is installed.
- What the installer says is cut to 8 KB. The login and the query of addresses in it are masked.

`GET /api/system/images/changes?name=` compares the saved configuration with the copy in an image.
`added` is what was added since the install, and `unsavedChanges` says that the running
configuration has more. `otherVersion` is true if the two have another "Release version" line: VyOS changes it at the
first start of an image, so the differences can then come from the conversion too. Only images in the list are compared: `show file` takes `https://`,
`running://` and `disk-install://` for something else. `GET /api/system/images/migration` compares the newest
`pre-migration` file with the configuration that VyOS has started with: the revision by `init`
or `vyos-boot-config-loader`, or the saved one without a history. An install also copies
older `pre-migration` files, so `fromVersion` and `toVersion` tell which update it was.
`configLoaded` is false if VyOS couldn't load all of the configuration. Secrets are masked
in both, and a changed one shows as removed and added.

### How the page leads through an update

System > Images (`frontend/src/components/system/VyosUpdate.tsx`) has five steps: check, prepare,
install, restart and result. The step follows from `GET /api/system/images`, so it is the same after a
reload and in another browser. Only the restart is remembered by the browser. If no image is running, as on a
live system, the page says at the top that it can't be updated, and only offers the check.

- **Prepare** asks `changes` for the running image, which tells whether the configuration is saved.
  If `reboot-on-upgrade-failure` isn't set, it is offered with 10 minutes, and committed and saved before the
  install. An image with the same version is deleted first, because VyOS can't install it twice. If that is
  the default, the running image becomes the default before.
- **Restart** compares the configuration every 10 seconds, and once more after the click: if it has
  changed since it was shown, nothing happens. Then it sets the default and reboots. `RestartVyos.tsx`
  is the only part of the update that does this, also for the way back. Without a valid signature,
  it needs a checkbox too. After a restart of the app, the result of the install is gone. The first step then
  offers to continue with each installed image that is surely newer than the running one (`isNewer`), and
  its signature counts as unknown. "Set as default boot" in the list shows the same differences, and asks
  for the checkbox unless the app knows that the signature is valid.
- **Waiting.** VyOS can answer a reboot with an error and reboot all the same. So the page goes by the running
  image and the uptime: if that is shorter than the time since the click, the router has restarted. If it
  still answers after a minute without a restart, the page says that it was refused, what the next reboot
  starts, and offers to take it back. It goes on looking, because a service that takes long to stop can
  delay the restart. `useWaitUntil` is shared with the update of the app. The page
  doesn't reload by itself for a new certificate, unlike there: a router can take minutes, and
  the browser would replace the page with its error. There is a button for it.
- **Result.** The old and the new version are in `localStorage` (`store/vyosUpdate.ts`, no secrets), so
  that they survive a new login and a closed tab. If the router runs the old one again, only this
  record tells that the update has failed.
- **A failed update** isn't visible in `configLoaded`: with a failed migration, VyOS can still load
  everything and write `0`. But it makes the old image the default at once, and reboots after the time of
  `reboot-on-upgrade-failure`. So the page looks at the list every 10 seconds: if the new version runs and
  the old one is the default, the update can have failed. Somebody can also have chosen the old one, so the page
  says both, and announces a restart only if the option is set. A switch on the page itself is remembered with the
  restart, and is no failure.

The specs of `e2e/` run from the live ISO, where VyOS can't install an image. They cover the
check, and that the page offers no install there. Try the rest with `e2e/dev-vm.sh start --installed`.

The mock router installs any address in a few seconds. With `unsigned`, `missing` or
`wrong-signature` in the name of the file, it does what VyOS does then.

## Self-upgrade

System > Upgrades (`backend/internal/selfupgrade`,
`backend/internal/api/self_upgrade_handlers.go`,
`frontend/src/pages/system/UpgradesPage.tsx`) checks this app's own
GitHub releases for a newer version and, on request, upgrades this
very container — deliberately disabled by default
(`SELF_UPGRADE_ENABLED`, see
[configuration-reference.md](configuration-reference.md)), since it's
the **only** place this backend ever calls a service other than
VyOS's own API. Every other outbound request this app makes,
everywhere else in the codebase, stays entirely within the router.

Two constraints shaped how this works:

- **This app runs in a distroless, shell-less container** (see
  `deploy/Dockerfile`) — no `docker`/`podman` CLI, no `os/exec`
  anywhere in this codebase. It has no way to pull or restart itself
  directly.
- **The backend has no built-in way to know its own VyOS `container
  name`** — `SELF_UPGRADE_CONTAINER_NAME` exists purely to supply
  that (matching whatever `NAME` the operator used in `set container
  name <NAME> image ...`), the same "everything comes from the
  environment, nothing is auto-detected" principle as the rest of
  `internal/config`.

So self-upgrade is built entirely out of primitives this app already
had, rather than any new privileged access:

1. `internal/selfupgrade.Client` fetches `GET /repos/<repo>/releases`
   from the GitHub REST API (unauthenticated — GitHub's own rate
   limit is 60 req/hr per source IP, so results are cached in-process
   for ~30 minutes), filters out drafts/prereleases, and compares
   against `main.version` (the same ldflags-embedded version
   `/healthz` already reports) using a small hand-rolled
   major.minor.patch comparator — no semver-parsing dependency added
   for this. `Client.ForceRefresh` bypasses that cache (both the
   positive one and the shorter negative/failure one) entirely for an
   explicit, human-initiated check — the Upgrades page's "Refresh"
   button (`?force=true` on the endpoint below) uses this, so it
   never has to wait out up to 30 minutes of staleness to see a
   release/image published after the cache was last populated. A
   plain page load still respects the ordinary cache, so passively
   viewing the page never itself contributes to hammering GitHub's
   rate-limited API — only `ListReleases` (the cached path) is used
   there.
2. `GET /api/system/self-upgrade` surfaces that comparison plus the
   notes for every release newer than current. When disabled, it
   returns `{"enabled": false}` immediately without ever calling
   GitHub. It also verifies, per newer release, that
   `ghcr.io/<repo>:<version>` actually exists — via
   `imageupdate.Client.TagExists` (the same registry client the
   Containers page's own "Check for update" button uses, a manifest
   existence check rather than a full tag-list fetch), always
   anonymous since the repo is fixed by `SELF_UPGRADE_GITHUB_REPO`,
   not operator-supplied. This exists because
`.github/workflows/release.yml` publishes the GitHub Release and the GHCR image as
   two separate jobs (`build-and-push` has `needs: release`, but
   nothing enforces the reverse) — the image build can take minutes,
   or fail outright, leaving a release visible via GitHub's API with
   no matching image yet, or ever. A registry error checking one
   release's image is treated as "doesn't exist" (fail-safe, not
   left ambiguous) and doesn't fail the whole response — it only
   affects that one release's own `imageExists` field.
3. Clicking "Upgrade to X" in the frontend does two things, reusing
   existing endpoints rather than adding new ones: pulls
   `ghcr.io/<repo>:<X>` via the existing `POST /api/container/images`
   (the same synchronous, multi-minute-capable pull described above),
   then queues `set container name <NAME> image ghcr.io/<repo>:<X>`
   into the normal pending-changes cart — exactly what editing a
   container's own `image` field already produces
   (`containerForm.ts`).
   If the certificate of the app would be another one after the restart, it
   also queues `set pki certificate <name>` without a value.
   `expandCertificateToKeep` (`config_handlers.go`) adds the certificate and
   key on commit, so the key never gets to the browser. The new version finds
   the entry when it starts, and the browser gets the certificate it already
   accepted.
4. Applying that change still goes through the ordinary
   `PendingChangesBar` review/commit flow, same as any other change -
   self-upgrade does not auto-commit. Safe apply (commit-confirm) is
   available there but not forced - and, notably, can't actually
   protect this specific commit the way it does everywhere else. VyOS's
   commit-confirm is a dumb timer, not a health check: it only avoids
   reverting if something explicitly calls the confirm endpoint within
   the window (see `configure.go`'s doc comment). Confirming is
   normally done by a human clicking "Keep changes" in
   `PendingChangesBar`. The browser tab remembers the open window, but
   this exact commit recreates the container that has to forward the
   confirmation. If the new one isn't up in time, or nobody signs in
   again when `SESSION_SECRET` isn't set, VyOS reverts the image change
   *even if the new image came up perfectly healthy*. `UpgradesPage.tsx`
   explains this trade-off rather than recommending Safe apply for this
   case.

5. The answer to that commit is always lost: VyOS answers only after the
   old container has stopped, and the old container waits up to 10 seconds
   for the answer before it stops. So after a commit with a container image
   whose answer is lost, `AppUpdateBar.tsx` asks every 2 seconds for the
   containers until one has the new image. Then it records the commit, saves
   it if "Commit & Save" was clicked, and reloads the page to get the files
   of the new version. If other changes of the same commit aren't active,
   the whole commit stays queued and nothing is saved. A certificate the
   browser doesn't trust can't be told from an app that isn't running, so the
   page also reloads after 30 seconds without an answer, which brings up the
   warning of the browser. `store/appUpdate.ts` survives that reload. After 2
   minutes without the new image, it gives up and leaves the change queued.

Measured with an update from 2.9.0 to 2.9.1 on VyOS 2026.12.24 (rolling): the
connection was lost after 10 seconds, and the new version answered 1 second
later. The e2e suite doesn't cover this, because it runs the app outside of
VyOS.

## Container image update checks

The "Check for update" button on the page of a container
(`backend/internal/imageupdate`,
`backend/internal/api/container_update_handlers.go`,
`frontend/src/components/container/ContainerImageUpdateCheck.tsx`)
generalizes self-upgrade's own pull-and-queue mechanism to **any**
container configured on the router, not just this app's own -
deliberately disabled by default
(`CONTAINER_UPDATE_CHECKS_ENABLED`; the page doesn't show it then), for
the same reason as self-upgrade: it makes this backend call an external service (in this
case, whatever registry the container's own image reference resolves
to — not a single fixed one).

The key difference from self-upgrade: there is no single well-known
API to check against. A container's image can live on Docker Hub,
GHCR, Quay, or a self-hosted registry, so `internal/imageupdate`
implements just enough of the standard **Docker Distribution v2 HTTP
API** — the same protocol every one of those registries speaks,
including its challenge/response authentication flow — to list a
repository's published tags:

1. `imageupdate.ParseReference` splits an image string (e.g.
   `nginx:1.25.3`, `ghcr.io/org/app:v2.0.1`) into a registry host, API
   host (only different from the registry host for Docker Hub itself,
   whose public-facing `docker.io` name doesn't serve its own v2 API -
   that's `registry-1.docker.io`), repository path, and tag — using
   the same host-vs-repository-path disambiguation rule Docker's own
   tooling uses (a leading path segment is a registry host only if it
   contains a "." or ":", or is exactly "localhost").
2. `imageupdate.Client.ListTags` requests `GET
   /v2/<repository>/tags/list`, transparently handling a `401`
   challenge: a `WWW-Authenticate: Bearer ...` challenge (used by
   Docker Hub, GHCR, Quay, and most registries, even for anonymous
   access to a public image) triggers a token exchange against
   whatever realm the registry itself specifies in the challenge — no
   registry-specific auth logic is hardcoded beyond the Docker Hub API
   host substitution above. A `WWW-Authenticate: Basic` challenge is
   also supported for simpler registries that authenticate every
   request directly rather than issuing a token.
3. If a `container registry <name>` entry matches the image's
   registry host (the same hostname-based matching convention
   VyOS/Podman use themselves — see the Containers > Registries page's
   own help text), its `authentication username`/`authentication
   password` are used to authenticate the tag-listing request, and its
   `insecure` flag controls whether a plain-HTTP/self-signed-certificate
   registry is tolerated. The password is read directly via
   `vyos.Client.ReturnValue` — the same backend-internal pattern
   `auth.VyOSUserVerifier` already uses for reading a login user's own
   password hash — rather than through the browser-facing `POST
   /api/config/reveal` endpoint, since the value is only ever used
   server-side to build an `Authorization` header, never sent to the
   browser.
4. `imageupdate.NewestMatching` compares the currently configured tag
   against every tag the registry returned, using a permissive
   version parser (optional leading "v", major(.minor(.patch)?)?, optional
   suffix like "-alpine") — deliberately more permissive than
   self-upgrade's own strict `vX.Y.Z` comparator
   (`internal/selfupgrade/semver.go`), since real-world container tags vary far more than
   this project's own clean release tags. A candidate is only ever
   suggested as an update if it shares the current tag's exact
   "flavor" (leading-"v" style, suffix, and minor- and patch-presence
   all identical) — e.g. a `-alpine` tag is never suggested as an
   update for a plain tag, and a bare `node:22` is never compared
   against a patched `node:22.1.0` as if the missing patch meant zero.
5. Clicking "Upgrade to X" reuses the exact same two-step pattern as
   self-upgrade: pull the new image via the existing `POST
   /api/container/images`, then queue `set container name <NAME> image
   <newRef>` into the normal pending-changes cart — not auto-committed,
   same review/commit flow as any other change (and the same
   container-recreation-on-commit assumption noted above for
   self-upgrade applies here too, for the same underlying mechanism).

Unlike self-upgrade (which only ever calls GitHub's API for one fixed
repo, and caches results server-side for 30 minutes), this feature is
**manual and on-demand only** — a "Check for update" button per
container, never triggered automatically on page load — since it can
contact an arbitrary number of different registries (one per
configured container) with no server-side caching, and repeatedly
checking every configured container's image on every page visit could
plausibly exhaust a registry's own rate limits (Docker Hub's in
particular) for no operator-requested benefit.

The last result of an explicit check IS remembered client-side though
(`frontend/src/store/containerImageUpdateChecks.ts`, backed by
`localStorage` so it survives a full browser restart, not just a
reload) — purely so navigating away and back (or reloading) doesn't
throw away a result the operator already paid the registry round-trip
for. A cached result is only shown while it still matches the
container's *current* image (an edited image invalidates it), is
always shown with a "Checked at ..." timestamp so its age is never
ambiguous, and a "Refresh" button is always available alongside it.
The list of containers marks those with a remembered update.
Nothing here changes the "manual and on-demand only" rule above: no
code path ever performs a check on its own.

This also means an authenticated operator's own image-string input
determines which external host gets an outbound request, from
whatever network this backend itself can reach — the same trust
model already accepted for the system image install URL feature (see
docs/security.md): both assume an authenticated session is already a
trusted, privileged actor, not a boundary this app defends against.

## Files: a curated, read-only viewer over `show file <path>`

`GET /api/files`/`GET /api/files/roots`
(`backend/internal/api/file_handlers.go`, `backend/internal/vyos/files.go`) wrap VyOS's
`show file <path>` op-mode command — confirmed directly against
vyos-1x's `src/op_mode/file.py` that this is a single, dual-purpose
command: VyOS itself decides server-side (`os.path.isdir`/
`os.path.isfile`) whether to return a directory listing or a file's
contents, and there is no separate "list a directory" command at all.

Deliberately disabled by default (`FILE_BROWSER_ENABLED`) — both
handlers check it and return `{"enabled": false}` when off, the same
convention `handleSelfUpgradeStatus`/`handleCheckContainerImageUpdate`
already use. The UI then has no such page: the menu, the tabs and the
search leave it out (`frontend/src/lib/switchedPages.ts`), and its
address shows "Page not found", the same as for System > Upgrades. This
is opt-in for a different reason than self-upgrade/container-update-
checks, though: Files makes no outbound-to-the-internet call at all
(it only ever talks to VyOS's own API, same as almost everything else
in this app) — the risk this flag actually gates is the filesystem
read access described below, real even when restricted to the
curated allowlist.

Three things about `show file` shaped this feature:

- **No path restriction of any kind on VyOS's side.** `<path>` is a
  free-text `tagNode`, not a fixed enum, and `file.py` will happily
  `os.path.realpath`/read anything the process running it can access -
  e.g. `/etc/shadow`. This app's own `fileBrowserRoots` (currently
  `/config` and `/var/log`) is a closed allowlist this backend enforces
  itself before ever calling VyOS — the same defense-in-depth stance
  as container image name validation, where VyOS again provides
  nothing of its own. Within the roots it also refuses what holds
  unmasked secrets: `/config/auth`, `/config/archive`, and by their name
  complete configurations, which are `*.boot`, `config.boot*`,
  `*.pre-migration` (VyOS leaves copies such as
  `config.boot.<time>.pre-migration` after an update), and `.config.boot*`
  and `/config/tmp????????`, which a power cut during a save can leave.
  `validateFileBrowserPath` does a lexical
  `path.Clean`-based check only; it can't detect a symlink *within* an
  allowed root pointing somewhere else entirely, since this backend has
  no direct filesystem access of its own (it only ever talks to VyOS
  over its REST API, even when deployed as a container on the router
  itself) — narrowing what this app will *ask about* isn't the same
  guarantee as narrowing what VyOS's own answer can contain.
- **No JSON form — everything is plain text designed for a human
  reading a terminal.** A directory listing is a `"DIRECTORY LISTING"`
  header followed by `ls -hlFGL --group-directories-first`'s raw
  output; a file view is a `"FILE INFO"` header (path/type/owner/
  permissions/modified) followed by a `"FILE DATA"` header and either
  the file's literal content (if `file(1)` calls it text) or a
  `hexdump -C` dump otherwise. `vyos.ParseShowFile` (`files.go`)
  parses both shapes with a line-oriented regex over the `ls -l`-style
  columns — deliberately lenient: a line that doesn't match the
  expected shape is just dropped from the listing rather than failing
  the whole request, since this text format isn't a stable, versioned
  contract the way VyOS's JSON outputs are. Sizes/dates are kept
  exactly as `ls -h` printed them rather than re-derived into bytes/a
  parsed timestamp, since `-h` already rounds and `ls` omits the year
  for recent files (a naive guessed year would be actively wrong for
  older ones).
- **No size limit of its own, the same class of issue the "system" log
  source hit** (see "Logs" above) — a text file is streamed and a
  binary one is entirely hexdumped, regardless of size, before this
backend ever sees a byte of the response. This backend can't ask for
a partial read (no such flag exists), so it can't avoid the cost of
VyOS generating the full output server-side, but
`maxFileViewContentBytes` (2MB) caps how much of that this backend
will hold onto and return, with a `truncated` flag surfaced to the
user — the same accepted trade-off `ShowLogTail` already makes for
per-service log sources it can't bound any other way. Every `show
file` call also
  uses a longer, dedicated timeout (`fileShowTimeout`, 45s, via the
  same `ShowWithTimeout` the logs fix introduced) rather than this
  app's normal ~30s default.

This is **read-only by design, not just by choice**: VyOS's REST API
has no supported way to write arbitrary file content back to an
arbitrary path at all (confirmed — the only file.py operations reachable
through the REST/GraphQL surface are `show`; `copy`/`delete` exist on
the CLI but have no generic pass-through in `configsession.py`). The
only file-shaped write path in this app remains
`POST /api/config/import` (`/config-file`), which is always schema-validated as a VyOS
config tree, not arbitrary bytes to an arbitrary path — so there is
no editor here, and none is planned against this endpoint. This was
explicitly re-checked (not just assumed) during a later feature pass
that considered adding in-browser editing for files under `/config` -
the same "no supported write path" conclusion held, so that idea was
dropped rather than built.

## Firewall rules: one model for every ruleset

`lib/firewallRuleForm.ts` has one table with the config path of each option of
a rule. The form, the changes to queue, the summary in the list and the check
for options that the app doesn't know all use it. It doesn't know where the
rule is: `ruleFormToOps` gets the path, and `ruleAbilities` says what the
rules of a ruleset can do, such as match an outbound interface. The fields in
`components/firewall/RuleFields.tsx` only depend on that.

The list shows everything that a rule matches. What the app doesn't know
appears as "other conditions", so that a rule never looks less restricted than
it is. The summaries are remembered for each rule, because a ruleset can have
thousands of them.

VyOS rejects rules with empty nodes, so the last option of a node is removed
together with the node.

Policy routes (`policy route` and `route6`), the chains before connection
tracking (`prerouting raw`, `output raw`) and those for bridges use the same form
and list. `ruleAbilities` says which actions and options each kind of ruleset has.
A bridge rule can match IPv4 and IPv6, so it has fields for both.

## Raw chains, bridge firewall and flowtables

Checked with real traffic on the oldest supported release and on rolling:

- `accept` in a raw or bridge chain only ends that chain: `input` and `forward`
  still check the packet. `drop` is final. `notrack` and `offload` go on with the
  next rule.
- Untracked traffic matches no connection state. Both directions need a rule with
  `notrack`, those of the router itself in `output raw`. In a custom ruleset that a
  raw chain jumps to, `state invalid` matches everything.
- `notrack` does nothing for interfaces in a VRF, because VyOS gives their packets a
  conntrack zone before it.
- VyOS accepts the action `jump` in `output raw`, but has no node for its target. It
  has `default-jump-target` in `prerouting raw`, but no default action `jump`. The
  form offers neither, nor `set connection-mark` in `output raw`, which does nothing.
- The bridge chain `input` sees everything that goes from a port to the router, also
  to be routed, and `output` the way back. A `drop` there also cuts off this app, if
  the user comes through a bridge. Interfaces are the ports, never the bridge.
- `notrack` in the bridge chain `prerouting` works for traffic to the router. Between
  ports, it does nothing if any bridge rule or the global state policy matches a
  connection state.
- nftables rejects bridge rules that mix IPv4 and IPv6, a VLAN with IP options
  unless `ethernet-type` is `802.1q`, a jump next to an IPv6 group, any `ipsec`
  option, and `reject` as the default of a ruleset for `forward` or `output`. The
  form checks that, because VyOS 2025.11 can't recover if this happens to the first
  commit with a firewall: all later ones fail too until a restart.
- If a bridge rule has IPv4 and IPv6 groups, VyOS looks for the IPv6 one among
  those for IPv4.
- The rules only count the first packets of an offloaded connection, and their limits,
  logs and changes don't apply to the rest. Queueing on the interface does. With one
  interface missing in the flowtable, only one direction is offloaded. ICMP never is.
- An interface can only be in one flowtable. `offload` in a ruleset that also gets
  traffic from `input`, `output` or `prerouting` fails the commit.
- `show firewall` has the hits of all these chains.

## Countries and groups that change by themselves

Checked on the oldest supported release and on rolling:

- The image of VyOS contains a country database from DB-IP. A cron job loads a new
  one on Monday at 4:30. On rolling, it needs `system name-server`. A commit downloads
  nothing, except on 2025.11 if the file is gone. Rolling then creates an empty
  database: countries match nothing, and with `inverse-match` everything.
- The API can't run `update geoip`, so there is no button. No command tells the
  date either: `ShowGeoIPDatabase` lists the directory with `show file`.
- Private addresses belong to no country, so `inverse-match` matches them. Without
  a country, VyOS ignores it, and the rule matches everything. The form therefore
  removes it with the last country.
- 2025.11 has one set of countries for both sides of a rule, and
  `add-address-to-group destination-address` adds the source.
- VyOS loads remote groups at their interval and after each commit that changes the
  firewall. If that fails, it uses the last file, which it keeps in
  `/config/firewall`. It ignores lines that aren't addresses, but a range in the
  wrong order makes it reject the whole list.
- A commit that changes the firewall empties the dynamic groups.
- Next to `dynamic-address-group`, VyOS ignores a domain or remote group on the same
  side without an error. The form says so.

## Telegraf, Suricata and config sync

Checked on the oldest supported release and on rolling. VyOS accepts all of these
without an error, so the pages have to say them:

- **Telegraf** without a target restarts all the time. VyOS ignores `source`, puts the
  port behind the address of InfluxDB and Loki, and only uses the login of
  `prometheus-client` if it has both parts. If a target can't be reached, stopping
  Telegraf takes up to 90 seconds, longer than the app waits for a commit.
- **Blackbox exporter:** the same name for a ping and a DNS check, or an unknown type of
  record, keeps it from starting. On 2025.11, pings always fail, because the exporter
  isn't allowed to send them.
- **OWAMP and TWAMP servers** always listen on 861 and 862, whatever `port` says.
- **Suricata** only logs. Its rules come with `update suricata`, which the API can't run:
  the page offers a scheduled task that runs the same script. If the rules refer to a
  group that isn't configured, or without internet, the script fails without an error.
  `ShowSuricataRules` therefore looks at the size of the file. With all rules of
  Emerging Threats Open, Suricata took 1.2 GB of memory.
- **Config sync** runs after a commit that changes one of its sections, then copies all of
  them, and doesn't check the certificate of the second router. An empty area, such as `section interfaces`,
  copies all of it, so the app deletes it with its last part. The commit succeeds
  whatever happens. Only if the second router can't be reached, VyOS says so in its answer
  to the commit, which the app doesn't show. What the second router refuses is only
  recorded there. It doesn't save what it gets.
- A config sync to the router itself would block the API of 2025.11, so the end-to-end
  test uses a server of its own.

## Web proxy and stunnel

Checked with real requests on rolling, and the web proxy also on the oldest supported
release, which has no stunnel. VyOS accepts all of these without an error:

- **Web proxy:** Squid lets in every address, and gets to everything that the router
  reaches, also to its own services on 127.0.0.1. A transparent address gets no
  traffic without a NAT rule of the user. Two `cache-peer` with the same address keep
  Squid from starting, and with `cache-peer` it only asks parents. With a login, the
  limits for ports don't apply. Removing the web proxy always takes half a minute.
- **URL filter:** a rule without a group, or with one that has no addresses, makes
  squidGuard give up on its configuration, and everything is allowed. On 2025.11, a rule
  whose first list is `local-block-url` does the same. VyOS ignores `time-period`,
  `auto-update` and everything in a group but its addresses, and in rules also
  `redirect-url`, `log`, `enable-safe-search` and `allow-ipaddr-url`.
- A blocked encrypted website gets the redirect as an answer to `CONNECT`, which browsers
  show as a failed connection. The default page `block.vyos.net` doesn't exist.
- **Categories** come with `update webproxy blacklists`, which the API can't run: the page
  offers a scheduled task that runs the same script, and a second one that reloads Squid,
  because it goes on with the old lists otherwise. They take 450 MB, and VyOS keeps the
  previous ones too. A category that wasn't there at the commit only works after the next
  one that changes the web proxy. `ShowWebproxyLists` looks at the directory for the date.
- **Stunnel** checks no certificate, also with `ssl ca-certificate`, because VyOS doesn't
  set `verifyChain`. A server with keys and a certificate lets in clients without a key,
  and a client with a key accepts servers without one.

## Policy routes: what happens to the traffic

Checked with real traffic on the oldest supported release and on rolling:

- VyOS marks the packets, and an `ip rule` sends the mark to the table. A table
  without a matching route changes nothing: the packet takes the normal route.
  The same happens when the path of its default route is down, unless the route
  also has a `blackhole` with a higher distance.
- A rule without a destination also catches traffic to the other local networks.
  Traffic to the router itself still arrives, unless there is a VRF: VyOS then
  looks for its own addresses after the tables of the rules. That is also true
  for `set table main`, so the page recommends `accept` for exceptions.
- With strict source validation, the router drops the answers from the other
  line, because the normal route to their sender is another one.
- VyOS accepts `time monthdays` and `time utc`, but ignores them, and can't load
  a rule with `recent`. These have no field.
- `show policy route` has columns for hits, but VyOS looks for the counters in a
  chain that doesn't exist. So there is no button for them.

## Failover routes: what VyOS really does

A service of VyOS pings (or finds with ARP or TCP) the targets of each gateway and adds
a kernel route for each one that answers. Checked with real traffic on the oldest
supported release and on rolling:

- The routing service (FRR) prefers a kernel route to all of its own, whatever their
  distance: static and DHCP routes to the same destination are gone from the kernel
  while any gateway answers, and come back after the last one. So they are what comes
  after the failover. Only a gateway with the metric 20, that of FRR's routes, is never
  added next to one.
- A ping goes out of the gateway's interface, but as long as that gateway has no route
  yet, the kernel takes the target for a neighbor there and gets no answer. Behind
  another gateway, a line that has failed never comes back that way. A target beyond the
  gateway therefore needs a static route of its own, which the form offers to add.
  PPPoE needs none.
- A check with TCP isn't bound to an interface. Without a route of its own, it succeeds
  over any other line.
- The gateways of all routes are checked one after the other, with a pause after each.
  Changing one gateway removes the route with all its gateways until their next check.
- Two gateways with the same metric can't be active together: the first one stays until
  it fails.
- For PPPoE, any address works as the gateway together with `onlink`.
- Static routes have no `onlink`: one whose next hop is outside of the networks of its
  interface stays inactive. It works with a second route to the next hop itself, over the
  interface. The form explains this instead of offering a route that is never used.
- The routes for the checks belong to nothing: deleting the failover route leaves them, so
  the page names them.
- The service only stops at the end of a pause. With more than 90 seconds, systemd kills
  it before, and the route of the last deleted entry stays in the kernel.
- Open connections break when the line changes, and each line needs its own source NAT
  rule.

VyOS 2025.11 can't delete a VRF while there is a `static` node or a routing protocol in
it, not even an empty one, if other VRFs stay. Deleting both in the same commit fails too.
So the page deletes that node with the last static route.

A commit that only deletes whole protocols of a VRF, such as `vrf name red protocols ospf`
or `static`, never reaches FRR: the routes and sessions stay until the next commit that adds
or changes something. The pages say so before they delete one. Deleting a part of a protocol
works.

There is no operational command for failover routes. `GET /api/routes/kernel` reads
`show ip route kernel`, a text, because VyOS only has JSON for all routes together, which
can be the whole internet.

## BFD, fixed ARP entries and the IGMP proxy: what VyOS really does

Checked on the oldest supported release, the newest Stream release and rolling:

- Static routes, BGP and OSPF start BFD sessions of their own. `show bfd peers` lists them
  as `dynamic`, next to the `configured` ones. VyOS 2025.11 doesn't tell after which
  time a loss is noticed.
- VyOS always hands the default timers of a peer to FRR, and FRR takes them for "not set"
  if there is a profile. So a timer of the peer that is the same as the default doesn't
  win over the profile.
- FRR rejects echo timers for a peer behind other routers, and the commit fails. It drops
  a source address of the other IP version without an error.
- VyOS rejects a peer with a link-local address behind other routers: it needs an
  interface, which a multi-hop peer can't have.
- VyOS deletes a VRF that a BFD peer uses, and then rejects every later change of BFD.
- A route whose BFD profile doesn't exist uses the default timers. A peer without its
  profile is rejected.
- VyOS accepts a fixed ARP entry on an interface that doesn't exist and then does nothing,
  so the page compares the entries with the ARP table. On 2025.11, an entry stays in the
  kernel if the node above it is deleted instead of the entry itself.
- There are no fixed entries for IPv6.
- VyOS only clears the kernel's list of neighbor proxies while there is an IPv4 address in
  the configuration, or if there is none at all. If the last IPv4 address is deleted and
  IPv6 ones stay, the router goes on answering for it. The other way round works.
- The neighbor proxy answers for an IPv4 address only while the route to it leads through
  another interface. For an IPv6 address it always answers, also if a device there has it.
- The IGMP proxy needs an IPv4 address on the upstream interface. Without one, the commit
  succeeds, but the proxy stops at once.
- The groups that the upstream interface has joined are the channels that somebody
  watches. The counters of `show ip multicast interface` also count what the firewall drops
  afterwards in `forward`.

`GET /api/access-addresses` returns the gateways of the default route, the address that
the request comes from, and the network and gateways of the route to it (`show ip route
<address>`). The form of a fixed ARP entry warns about these addresses, because a wrong
entry cuts them off. The pages of static and failover routes warn if a route is the one
to the user's device, or a more specific one. DHCP servers warn if they serve that device. If
VyOS doesn't answer, the response still has the address, and is `incomplete`.

Behind a reverse proxy or a tunnel, the address isn't that of the user's device.
`useAccessAddresses` then treats the device as unknown, which it sees by `proxied` or a loopback
address, and all these pages ask in general terms. The same holds for a route in a VRF or another
table that could contain the device, unless `clientInterface` is certain. Without it, the route
that leads to the device in the default VRF gets the general text too. A proxy that adds no header, or NAT, can't be seen: the address then counts as the user's device.

The response also has `proxied`, which is true if the request has an `X-Forwarded-For`, `Forwarded`
or `Via` header. Only that the header is there counts, not what it says. And it has
`clientInterface`, the interface that the route to the client leaves through. The field is
there only if that is certain: there is no proxy, no VRF in the configuration (the route is only
looked up in the default VRF), all used nexthops of the route (lines that start with a star)
leave through the same interface, and it is an interface, VLAN or VRRP interface
(`eth0v10v4`, with `rfc3768-compatibility`) of the configuration. FRR writes the nexthops as `* 192.0.2.1, via eth0,
weight 1` or `* directly connected, eth0, weight 1` in all versions from 10.2 (zebra_vty.c,
`show_nexthop_detail_helper`), a nexthop in another VRF has `(vrf name)` behind the interface, and
a blackhole says `unreachable`: those leave the field out. Policy routes aren't in the table, so
a packet can take another way than the route says. Loopback and link-local clients, and the route to an address of the router itself, get no interface
either. The frontend uses both the interface that the address bar names (if the configuration has it)
and `clientInterface`: the first is the way to the router, the second the way back. If
`clientInterface` is missing, the buttons to disable or delete any interface that the address bar doesn't
name ask a general question, and forms have a yellow line.

Rules of the firewall and of NAT only ask if they can see the connection of the user
(`frontend/src/lib/appConnection.ts`): by protocol, port and inbound interface. They only ask nothing if
it is certain that the rule can't matter, and no other condition is a reason for that. For the
firewall, this counts too:

- The connection of this app to VyOS. `apiReach` says where that is: `local` for a loopback
  address, so only rules for `lo` can cut it off; `link` for an address in a network of the app's host,
  such as that of a container; `routed` for all else. The last two can come through any interface.
  The app can't tell a loopback `VYOS_API_URL` that really is a tunnel from another machine (such as
  `ssh -L`) from the router itself. Then it counts as `local`, and a rule for another interface than `lo`
  that cuts off the tunnel doesn't ask.
- Routing protocols, ICMP, VRRP and tunnels if other routers can be between the router and the user,
  which `clientGateways` tells for IPv4, or between the app and VyOS. A route over PPPoE or a mobile
  link has no gateway either, so it doesn't prove that the user is near.
- VRRP if the address in the address bar can be one of a group: without it, two routers
  have that address. The groups in the same sync group count too.
- DHCP on the interface of the user, and for IPv6 neighbor discovery and DHCPv6 on all of them.
- DNS if the address bar has a name.
- DNS and DHCP on all interfaces if `apiReach` isn't `local`: the machine of the app can have its
  address from this router, and a name in `VYOS_API_URL`.

If the user comes through a VPN, or it isn't known through what (also while the interfaces fail to
load), every rule asks. Groups of interfaces
count as they are on the router and as they are in the queue. `appPort` is the port that the app
listens on, which a NAT rule can lead another one to.

## OSPF: what FRR does with the options

VyOS commits some options that FRR ignores, and others that it can't remove again. Checked
with two routers, one of them in a VRF, on the oldest supported release and on rolling:

- The MD5 keys of a virtual link only work if area 0 has the authentication `md5`.
  Otherwise the link comes up without any check. In 2025.11, the same is true for a
  password and `plaintext-password`. The password of an interface needs it for the area too.
- A `range` with `not-advertise` is announced again as soon as it also has a `cost` or
  `substitute`.
- OSPFv2 ignores the area type and `shortcut` in area 0, OSPFv3 doesn't. A
  `summary-address` of 0.0.0.0/0 is ignored too.
- `redistribute table` in a VRF takes the tables of the router itself. In 2025.11, it does
  nothing there.
- FRR rejects blocks with less than 17 labels, and a `global-block` that contains labels
  from 15000 to 15999, its default for the `local-block`.
- FRR rejects a virtual link in area 0 and in a stub area or NSSA. The commit fails, but
  FRR has already taken over a part of it, and neighbors can be lost.
- A new router ID only applies after a restart, as long as there are neighbors.
  `capability opaque` restarts all neighbors at once.
- If several access lists filter the same source of redistributed routes, only the last
  one works. One that doesn't exist filters nothing.
- After a summary with `no-advertise` is deleted, FRR announces it until the next change
  of any routing protocol.
- Segment routing, traffic engineering, LDP sync and opaque LSAs only work outside of VRFs.
  FRR also copies traffic engineering and the prefixes and labels of segment routing into
  the OSPF of each VRF, where VyOS can't remove them: it then rejects every later change of
  a routing protocol.
- VyOS can't delete a segment routing prefix with `explicit-null` or `no-php-flag`: the
  option has to go one commit earlier. The same applies to a `global-block` other than
  16000 to 23999 without a `local-block` of its own: it has to be set to these first.
  Even after OSPF is deleted, FRR remembers the block.
- FRR crashes if a VRF is deleted while its OSPF has a virtual link that is up. VyOS
  removes the VRF first and tells FRR at the end of the commit, so it depends on whether
  a hello is due in between. The OSPF of the router itself is then gone too, and commits
  fail for a minute or longer.
- With several MD5 keys, OSPF signs with the one that was added last, whatever its ID (read in
  the source of FRR 10.2 and later). Neighbors without it refuse the packets, so it has to be
  on all routers within the dead interval.

The live neighbors of a VRF come from `show ip ospf vrf <name> neighbor json` and the same
for OSPFv3, which has no JSON.

## RIP, RIPng, Babel and RPKI: what VyOS really does

Checked on the oldest supported release, the newest Stream release and rolling, with a
second router for RIP, RIPng and Babel, and with a small RPKI cache:

- RIP and RIPng ignore the distribute lists for all interfaces: `show ip rip status`
  names them, but every route passes, in both directions. Those of single interfaces work.
  The form says so. Babel uses both.
- An empty `default-information` node announces the default route too, so the app deletes
  the whole node.
- Rolling has rejected `passive-interface default` together with single interfaces once, and
  the failed commit left FRR with half of the settings. It could not be repeated since.
- `network-distance` compares the address of the neighbor. Its access list never
  reaches FRR.
- VyOS doesn't check whether the lists of single interfaces exist, for RIP also not the
  prefix list for accepted routes. FRR filters nothing with a list that doesn't exist.
- After poison reverse is switched off, FRR runs without split horizon until the next
  commit that changes a routing protocol: RIPng on all versions, RIP on 2025.11.
- RIP signs with the key that has the lowest ID, so a higher one can be added on each router
  in turn.
- RIP counts refused packets, such as those with another password, but keeps the
  neighbor in the list. There is no other sign of a wrong password.
- FRR treats every interface of Babel as wireless unless the type is wired. VyOS calls
  that "automatic".
- When an interface is removed from Babel and added again, no IPv4 routes were exchanged
  over it on rolling until its IPv4 address was removed and added again.
- FRR rejects an RPKI `expire-interval` that is shorter than the `polling-period`, also if
  one of them is the default. VyOS wants a port and a unique preference for each cache.
- An RPKI cache over SSH never connected: VyOS writes the public part of the key to the file
  in which FRR looks for the keys of known servers. Neither the own key nor that of the
  server helps.
- The name of the SSH key for a cache is in a node called `key`. It is an exception from the
  masking, because it only names an entry of the PKI.

## IS-IS and OpenFabric: what VyOS really does

Checked on the oldest supported release, the newest Stream release and rolling, with the
router and a VRF as neighbors for IS-IS, and with a second router for OpenFabric:

- FRR checks the whole IS-IS configuration at once. After one setting that it refuses,
  VyOS often still reports success, but FRR ignores that change and all later ones until
  the setting is gone. The form rejects the known cases: labels for all routers that
  overlap those for this router (15000 to 15999 by default), a segment number that is
  there twice or beyond the labels, the same rule for backup routes twice in a level, a
  topology with a metric style other than wide, and times that contradict each other.
- LDP synchronization is one of these cases in a VRF. BFD, passwords, segment routing and
  traffic engineering were accepted there.
- A metric in `redistribute` makes VyOS leave out the route map: every route is announced.
- `set-attached-bit` has no field: VyOS rejects every commit with it. It also rejects a
  `psnp-interval` of 0 or above 120, which its own check allows.
- The labels for all routers can only go in one step together with own labels for this
  router, as with OSPF. `node-msd` can't be deleted, only emptied.
- When a VRF loses its IS-IS, OSPF or another whole protocol, FRR keeps it, with its
  neighbors and routes, until the next commit that adds or changes something.
- Moving an interface of OpenFabric to another domain in one commit makes its service
  crash. The password of a domain can be changed but not removed. MD5 for a domain is
  rejected by 2025.11, for IS-IS and OpenFabric.
- The neighbors come from the text of `show isis neighbor`: its JSON only has the last
  neighbor of each area.

## PIM: what VyOS really does

Checked on the oldest supported release, the newest Stream release and rolling, with a
second router, a sender behind it and a receiver, for IPv4 and IPv6:

- An interface of `pim` has no IGMP unless its `igmp` node exists, even an empty one, so
  the form sets it. MLD is always on for `pim6`, unless it is disabled.
- Without a rendezvous point, only groups that devices request from a certain sender
  arrive: 232.0.0.0/8 and ff3x::/32.
- VyOS rejects `pim` together with an active IGMP proxy, `pim` without interfaces, and an
  `rp` node without an address. So the whole `rp` node goes with the last one.
- The MLD options `max-response-time` and `last-member-query-interval` have no field: VyOS
  ends every commit that sets one of them with a Python error.
- VyOS wants a `group` for each rendezvous point, also with a `prefix-list6`. FRR keeps only
  one of both, and each commit that changes a routing protocol swaps them.
- FRR rejects a query interval that isn't longer than the time to answer. For IPv4 the
  commit fails. For IPv6 it succeeds, and FRR ignores the interval. The same applies to a
  `register-suppress-time` up to 10, which 2025.11 still accepts for IPv4.
- An IPv4 group to join that is no multicast address is accepted and ignored.
- If a prefix list doesn't exist, it matches nothing: no sender may register, or no group
  is source-specific.
- When `ecmp` and `rebalance` are deleted together, `ecmp` stays in FRR until the next
  commit that changes a routing protocol.
- PIM only runs outside of VRFs. On an interface in one, it does nothing, and deleting that
  VRF makes the service for IPv4 crash. Only the next change of `pim` starts it again.
  `show ip pim neighbor` then says "pimd is not running", and the page says so too.
- Static multicast routes (`static mroute`) are only used to check from which direction the
  multicast of a sender may arrive. They are on the page of PIM, because nothing else
  uses them. PIM of 2025.11 ignores them: it only looks at the normal routes.

`GET /api/protocols/pim/status` reads three short tables: the neighbors, the rendezvous
points, and the groups of IGMP or MLD without those that routers join themselves.

## MPLS, segment routing and traffic engineering: what VyOS really does

Checked with a second router in a network namespace, on the oldest supported release and on
rolling. The policies for segment lists don't exist in VyOS, so nothing shows whether a list
works.

- **An SRv6 locator blocks later commits on VyOS 2025.11.** FRR shows a node `formats` as
  soon as a locator has a prefix. VyOS then tries to delete it with every change of its FRR
  configuration, which fails. That affects routing protocols, static routes, policies,
  interfaces, the firewall and other locators. All changes in the commit that adds the first locator work,
  and so do those in the commit that deletes `segment-routing srv6`. The page warns on
  versions before 2026.02, where later commits work.
- VyOS wants an interface with SRv6 even for an empty `srv6` node, so the app deletes it with
  the last locator. An interface without any options accepts SRv6 too.
- VyOS has no option for the keys of `srv6 hmac`. With `drop`, every packet for a segment
  of the router is dropped then, and that stays after the interface is deleted, so the app
  warns before.
- The list of interfaces is no protection: the segments of FRR also work on interfaces that
  aren't in it. The firewall chains `input` and `forward` don't see their packets, and a rule
  for the protocol `ipv6-route` doesn't match them. A rule in `prerouting raw` with the prefix
  of the locator as destination drops them.
- FRR rejects a locator if block and node together aren't as long as the prefix,
  `usid-f3216` without /48 and `uncompressed-f4024` without /64. Until 2026.03, it also rejects
  more than 20 function bits. The failed commit can leave half of the locator in FRR.
- Locators exist once, and the BGP and IS-IS of a VRF can use them too. The BGP of a VRF
  without one takes that of the router's BGP, and on 2025.11 it always does. VyOS accepts a name that doesn't exist: there
  are no segments then, and BGP announces nothing to VPNs.
- `mpls forwarding` of a BGP interface doesn't let the kernel accept packets with labels:
  `protocols mpls interface` is needed too.
- VyOS doesn't check whether an LDP interface also has MPLS. LDP then connects and shows
  labels as in use, but the kernel has none. They only get there after MPLS is on and the
  routes were learned again, for example with `clear ip ospf process` in FRR. Labels are
  also lost when the last MPLS interface is removed. So the app always switches both on
  together.
- After `maximum-ttl` or `no-propagate-ttl` is deleted, the kernel keeps the value until
  the other one is gone too.
- An access list of LDP that doesn't exist matches nothing: no labels at all. A list of
  neighbors is ignored without one for the networks. LDP only knows lists with numbers.
- These end all LDP sessions, over IPv4 and IPv6: another router ID, ordered control, and a
  change of a filter for networks of either family. Another transport address ends those of its
  family, and a change of a neighbor's options that with the neighbor.
- With a neighbor that has IPv4 and IPv6, a session also ends when this router gets a second
  transport address or loses one of two, partly only after the hold time of 15 seconds. After
  a change of `transport-prefer-ipv4` or `cisco-interop-tlv`, it stays down until both sides
  have the same. For a router with one family, these two change nothing.
- A session without a common interface ends when the `targeted-neighbor` address or `enable`
  behind it is removed.
- The filters for IPv6 come back when the IPv6 transport address is removed together with them
  and added again later, until the next change of a routing protocol.
- FRR of 2025.11 rejects `ttl-security disable`. It rejects spaces in a password and cuts it
  off after 80 characters.
- With two prefixes in one segment, FRR uses the last one.
- After an interface is deleted from `traffic-engineering`, FRR keeps an empty entry for it and
  announces it with 10 Mbit/s until it is restarted. That is also its default if it doesn't
  know the speed.
- FRR copies the `mpls-te` of OSPF into the OSPF of each VRF, see
  [OSPF](#ospf-what-frr-does-with-the-options). Every later change of a routing protocol
  fails then, also one of the options here.

The LDP neighbors come from `show mpls ldp neighbor` and `show mpls ldp discovery`: only the
second one has routers that can be heard but don't connect, for example because of another
password. The labels in use are only counted on request, because VyOS lists them all.

## Route maps and access lists: what FRR does with them

VyOS checks little here and hands the rules to FRR. Checked with real routes on
rolling:

- An access list only filters routes. Its source is compared with the address of the
  route, and the destination of an extended list (100 to 199, 2000 to 2699) with its
  **netmask**, not with an address that traffic goes to. The source says nothing about
  the length: 192.168.0.0 with 0.0.0.255 also matches 192.168.0.0/16. A network without an
  inverse mask stands for one address in a standard list, and makes the commit fail in an
  extended one. One with bits that the mask ignores, such as 192.0.2.7 with 0.0.0.255,
  never matches.
- IPv4 access lists need a number: VyOS ends with a Python error for names.
- If a rule goes on with another one (`on-match` or `continue`), a later rule has to
  match too, or the route is denied. It is accepted if there is no later rule. A jump
  to a missing number ends at the next higher one, and FRR rejects a jump backwards.
- A route matches either the IPv4 or the IPv6 conditions of a rule, never both.
- A condition that a protocol doesn't know, such as the length of a prefix in BGP, or the
  metric and the source protocol in OSPF, is missing there without an error, and the rule
  matches more than it seems to.
- Lists that VyOS doesn't look for, such as access lists and AS path lists, can be
  missing: the rule then never matches. A missing route map in `call` is ignored.
- `as-path prepend` together with `prepend-last-as` passes the commit, but BGP drops
  the whole rule.
- VyOS refuses to delete some lists that are in use, and not others. `policyUses.ts`
  finds all uses, and the page asks before it deletes one.

## NAT rules: load balancing, mappings and names

Checked with real traffic on the oldest supported release and on rolling:

- Each backend needs a weight: without one, the commit ends in a Python error.
  Newer releases share connections in proportion to the weights. VyOS 2025.11
  counts to 100: it doesn't translate what is missing, and cuts off what is above.
  So the form asks for a sum of 100, but only warns about others.
- `hash random`, also the default, wins over all other hashes. Hashes of ports
  need `tcp` or `udp`, not `tcp_udp`.
- Next to backends, newer releases ignore a translation address and a redirect.
  VyOS 2025.11 can't combine backends with those, nor with a translation port
  or a mapping: nftables rejects the rule. If there was no NAT before, all later
  NAT commits fail too, until a restart. A MAC group that doesn't exist has the
  same effect there. The form warns about the combinations.
- `address-mapping random` isn't random: the address of a range depends on both
  ends of the connection. With `persistent`, it only depends on the client.
- A domain name matches nothing until VyOS has looked it up, about a second
  after the commit. Names can't be negated, groups can.
- NAT rules have no remote or dynamic groups and no countries. NAT66 has none of
  the options above, except for domain and MAC groups.

## NAT66 and NAT64: what VyOS does with them

NAT66 rules use the list, form and operations of the IPv4 rules. `natKind` says
where each kind is and what is different. Checked with real traffic on the
oldest supported release and on rolling:

- VyOS accepts prefixes of different lengths. It keeps the end of the address,
  so with a smaller new prefix, several devices get the same address. It ignores
  a translation port together with a prefix.
- A source rule with a fixed address and no interface also changes the
  connections of the router to itself. The API and commits then hang.
- VyOS 2025.11 can't recover from a NAT66 commit that nftables rejects, if there
  was no NAT66 before: all later ones fail too until a restart. So the form
  checks what nftables does, such as ports without a protocol.
- NAT64 runs in the kernel module Jool, which can only have one rule. VyOS
  counts a disabled one too, and older releases accept a second one that does
  nothing.
- Without a pool, Jool uses the router's own address with the ports 61001 to
  65535, and ignores the mark. With a pool on an address of the router, its
  services on these ports can't be reached anymore.
- Jool takes the packets before the firewall sees them. The chains `forward`,
  `input` and `output` don't filter them for other hosts, only `prerouting raw`
  for IPv6 does, by a destination in the prefix of NAT64. Connections to the router's IPv4 address arrive as if they came
  from the router itself, so rules for IPv6 or for the device don't match them.
  Source NAT doesn't change translated packets either. The page warns about it.
- VyOS has no command that shows what NAT64 does, so there are no hits.

## CGNAT: fixed ports for each customer

`nat cgnat` is unrelated to the CGNAT of VPP. `natCgnatForm.ts` calculates like VyOS how
many customers fit, and finds what the commit would reject. Checked with real traffic on
2025.11 and rolling:

- VyOS hands out the ports in the order of the addresses, also for the first and last
  address of a network. It translates everything that customers send through the
  router, whatever the interface.
- CGNAT and source NAT are two tables with the same priority. The one that was created last
  comes first, and that changes with each commit of source NAT. A source rule that
  excludes the customers makes it certain, so the page warns until there is one.
- A changed pool ends all connections of the customers. Connections that are older than
  CGNAT itself stay untranslated until they end.
- It needs the `nat` node, which stays behind empty when CGNAT is removed, like for other
  NAT rules. See "Tunnels and other virtual interfaces" for what that does to tunnels
  through a VRF.

## BGP: what VyOS and its routing service do with the settings

The pages below Protocols > BGP get the place of the routing protocols from
`VrfScope`: `protocols` for the router itself. A VRF has the same options at
`vrf name <name> protocols`, except for the two queue limits, which exist only once.
The live state of all VRFs comes with one request (`show bgp vrf all neighbors json`).
The Dashboard only asks for it if the router itself has BGP, so it misses neighbors
if only a VRF has.

- **Filters:** VyOS switches off FRR's `ebgp-requires-policy`. A neighbor in
  another AS without a filter then exchanges everything. With the parameter, it
  exchanges nothing in that direction. Prefix list, route map, AS path list, access
  list and the `unsuppress-map` count as a filter.
- **Missing lists:** VyOS rejects a missing route map or prefix list of a neighbor.
  It accepts one in `filter-list`, `distribute-list`, `default-originate`,
  `network` and `redistribute`, and then nothing passes.
- **Restarts:** changes of the system AS, router ID, graceful restart,
  `suppress-fib-pending`, `reject-as-sets`, `as-notation` and the confederation
  identifier end all sessions. For a neighbor, these are its addresses, password,
  TTL options, port, own AS, some capabilities and address families.
  `restartsAllSessions` and `restartsSession` have the lists. A new cluster ID only
  ends the sessions in the own AS, and a change of the `confederation peers` those with
  every AS in the list, also the ones that stay. Filters and timers
  don't restart anything, and new timers and roles wait for the next start.
- **Empty nodes:** VyOS rejects an empty `ttl-security` next to `ebgp-multihop`,
  `conditionally-advertise`, `tcp-keepalive`, `distance` and `bmp`, and FRR an empty
  `bestpath peer-type`. An empty
  `attribute-unchanged` means all three attributes.
- **Rejected by FRR:** a hold time of 1 or 2, only some of the four values of
  dampening, `remove-private-as` and `as-override` in the own AS, and a peer group of
  another AS as `route-reflector-client`. The message of VyOS then doesn't say why.
- **No effect:** `path-limit` of an IPv6 network never reaches FRR, and the keepalive
  interval does nothing without the hold time. `parameters distance` is the same as
  the distance of IPv4.
- The BGP of the router can't be removed as long as a VRF has BGP. VyOS 2025.11
  can't delete a VRF together with its BGP.
- **Between VRFs** (`import vrf`): VyOS accepts the import from a VRF without BGP, and
  nothing arrives. Entries of `network` in the BGP of the router arrive in a VRF, but
  stay inactive; redistributed routes work. If the import and the BGP that it reads
  from are deleted in one commit, all other imported routes are gone too.
- **Crash:** after VRFs and the router exchanged routes and all BGP was removed, the
  routing service can crash when BGP is switched on again (seen with 2026.11 and
  rolling). The commit then fails, and all commits do until it runs again.

**Address families** other than IPv4 and IPv6 unicast are described by `PEER_FAMILIES`
in `bgpForm.ts`: which options each has, and whether a VRF or a peer group can have it.

- A VRF only has unicast, multicast and EVPN. The routing service rejects the others.
- **EVPN** announces nothing without a VXLAN interface that has a local address and is in
  a bridge, or for the routes of a VRF, without a VNI of the VRF. VyOS doesn't say so.
  If the router itself has BGP, only that can announce all VNIs.
- With `ebgp-requires-policy`, every family needs a filter, also EVPN.
- A neighbor can't have the same routes with and without labels, also if one of them
  comes from its group. VyOS only checks the neighbor itself, the rest is an error of FRR.
- A neighbor with labeled routes gets the normal networks. Those of
  `ipv4-labeled-unicast` are announced once and are gone when the session restarts.
  Those of `ipv4-multicast` were never announced in tests.
- A `network` of a VPN needs both `rd` and `label`. Before 2026.11, FRR can't change or
  remove it ("Can't find static route specified"), except with all of BGP. If VyOS
  runs another script after that of BGP in the same commit, such as for the BGP of a VRF or
  a system option, that one gets the error, and VyOS forgets the network although FRR keeps
  it. All later commits that change the FRR configuration then fail, until the network is
  added again as it was. The page warns on these versions.
- **Crash:** once the router had a `network` of a VPN, `bgpd` can crash when all of BGP was
  removed and is switched on again, also if the network was removed before (2026.02 to
  rolling, in `bgp_config_write_network` or `bgp_static_set`).
- The routing service rejects `backdoor` for labeled IPv6 and summaries for multicast
  IPv6. VyOS 2025.11 accepts such a summary, and then no other change of BGP.
- Received flowspec rules showed as "not installed in PBR" in all tests.

## Load Balancing: two unrelated features, one config-tree prefix

`load-balancing wan` (multi-uplink failover/distribution) and
`load-balancing haproxy` (a TCP/HTTP reverse-proxy) are entirely
separate VyOS features that merely share a common config-tree
prefix — confirmed directly against vyos-1x's
`interface-definitions/load-balancing_wan.xml.in`/`load-balancing_haproxy.xml.in`. Their
*configuration* needed no backend changes at all: like every other
config-tree area, it's read via the generic `GET /api/config/tree` and
written via `POST /api/config/commit`'s `ConfigOp[]` — all the typed
modeling lives frontend-only (`frontend/src/lib/loadBalancingWanForm.ts`/
`loadBalancingHaproxyForm.ts`), the same "zero-backend-changes" pattern
Firewall/NAT/Container's config tabs already follow.

What *did* need backend work is each area's live **status**, since
neither has a JSON form at all:

- `show wan-load-balance` (`vyos.ParseWANLoadBalanceStatus`,
  `backend/internal/vyos/loadbalancing.go`) prints one blank-line-
  separated `Label: value` block per interface (confirmed against
  vyos-1x's `src/op_mode/load-balancing_wan.py` — its own
  `status_format` template) — parsed the same lenient, line-prefix
  way Files' FILE INFO/FILE DATA sections are: an unrecognized line is
  skipped rather than failing the whole request. `LastStatusChange`/
  `LastSuccess`/`LastFailure` are kept exactly as VyOS's own script
  formatted them (an absolute timestamp, `"N/A"`, or a Python
  `timedelta`-formatted duration string like `"2:15:00.123456"`) since
  the duration values are relative to whatever instant VyOS generated
  the response — there's nothing meaningful to re-derive from them
  later.
- `show haproxy` (`vyos.ParseHAProxyStatus`,
  `backend/internal/vyos/loadbalancing_haproxy_status.go`) prints a
  Python `tabulate`-formatted text table (confirmed against
  `src/op_mode/load-balancing_haproxy.py`, which groups HAProxy's own
  `show stat json` admin-socket response into frontend/backend/server
  rows and renders one flat table across all three). `tabulate`'s
  plain-text output isn't a documented, versioned contract the way
  VyOS's JSON outputs are, so this parses it the same way any
  fixed-width text table is parsed reliably: the separator line's `-`
  runs give each column's exact character range, and every row
  (header and data) is sliced by those ranges rather than split on
  whitespace — splitting on whitespace would break `RespTime`'s own
  values (e.g. `"23 ms"`, which contains a space). If the expected
  header/separator shape isn't found at all, this returns an empty
  slice rather than an error, matching this app's other lenient
  text-parsing layers.

Both status views are deliberately "basic" (a manual Refresh button,
no auto-poll) per an explicit product decision — unlike the
Dashboard's live charts or the Logs page's opt-in auto-poll, neither
op-mode command's output format is a contract stable enough to want
polling it on a timer by default, and this is meant as an at-a-glance
status check, not a live-updating dashboard.

Firewall-group references in WAN rules (`source`/`destination`
`address-group`/`network-group`/`port-group`/`domain-group`) reuse the
exact same `group { ... }` shape Firewall/NAT rules already use
(`interface-definitions/include/firewall/source-destination-group-ipv4.xml.i`)
- `WanMatch` is its own type, as NAT has its own `NATMatch`, but the
underlying VyOS leaf names are identical.

Some configurations are only rejected as a whole, so
`haproxyProblems`/`wanProblems` check what the queue would lead to and the
pages say so before the commit: HAProxy needs a service and a backend, and
WAN load balancing an interface, as soon as anything of it is set. That
includes the settings that are left when the last service or interface is
deleted, so the pages then offer to remove the whole node.

VyOS accepts several configurations with which HAProxy doesn't start, which
stops all services: a missing backend or server, an http service with a tcp
backend, a rule without a condition, a header without a value and compression
without an algorithm. The forms reject these. Some nodes mean something when
they are empty (`sticky-connections`, `limit`, `http-check`, `check`) or make
VyOS fail (`logging`, `http-compression`), so they are deleted as a whole.

## Own DNS records: what VyOS accepts but shouldn't

`service dns forwarding authoritative-domain` makes the router answer for a
whole domain. Checked with real queries:

- Names without a record don't exist, also if the domain has no records left or
  all of them are disabled. So the page deletes the domain with its last record.
  Only disabling the domain brings back the answers from the internet.
- A static host name, or one from the DHCP server, is used instead of a record
  with the same name. Only those get a reverse lookup (PTR) by themselves.
- A forwarded domain with the same name wins. The page says so.
- The wildcard is called `any` and exists only for A and AAAA records.
- VyOS accepts some values with which the DNS server doesn't start, so that
  nobody gets answers: names with an empty part (`a..b`), texts that end with a
  single backslash and the SRV port 65536. The form rejects these, and NAPTR
  rules without a service or replacement, on which VyOS fails.

The texts of TXT and SPF records are never masked, although names like
`default._domainkey` look like a secret: every device can ask for them.

## High Availability: two config trees, one shared status-parsing pattern

`high-availability vrrp` (VRRP groups/sync-groups) and `service
conntrack-sync` (stateful conntrack replication between routers) are,
like Load-balancing's WAN/HAProxy pair, two config trees this app
presents under one nav item — but unlike WAN/HAProxy (both nested
under `load-balancing`), these are genuinely separate top-level VyOS
trees, linked only by one cross-reference field (conntrack-sync's
`failover-mechanism vrrp sync-group`, which VyOS's own conf-mode script
requires to point at a sync-group that actually exists) — confirmed
directly against vyos-1x's
`interface-definitions/high-availability.xml.in`/`service_conntrack-sync.xml.in`.
The VRRP page reads `high-availability`, and the conntrack-sync page reads
both that and `service`.

Configuration needed no backend changes (same "zero-backend-changes"
pattern as Load-balancing) — all typed modeling is frontend-only
(`haVrrpForm.ts`/`haConntrackSyncForm.ts`).
Status for both areas is, once again, op-mode text with no JSON form
reachable through this app's REST-only integration:

- `show vrrp` (`vyos.ParseVRRPStatus`,
  `backend/internal/vyos/highavailability.go`) is a `tabulate`-formatted table, confirmed
  against `python/vyos/ifconfig/vrrp.py`'s `VRRP.format()` — the exact
  same rendering library and layout HAProxy's status uses. Rather than
  duplicate the column-slicing logic a second time, both now share one
  `parseTabulateTable` helper (`tabulate.go` — originally written for
  DHCP leases, already reused by HAProxy's status before this feature
  existed).
- `show conntrack-sync status` (`vyos.ParseConntrackSyncStatus`,
  `backend/internal/vyos/conntracksync.go`) is a fixed 4-line
  `label : value` block (confirmed against
  `src/op_mode/conntrack_sync.py`'s own f-string template) — trivially parsed by
  splitting each line on its first `:`. Unlike this app's other
  lenient text parsers, a genuinely unrecognized shape here *is*
  treated as an error rather than silently returning a mostly-empty
  struct: every one of the 4 lines is always present whenever
  conntrack-sync is configured at all (VyOS raises
  `UnconfiguredSubsystem` before printing anything otherwise), so a
  missing expected line means the output format itself changed, not
  just "no data yet" — a meaningfully different situation from a
  tabulate table that can legitimately have zero data rows.

The members of a sync group and conntrack-sync's sync group are chosen from
what will exist after the commit, so groups, sync groups and conntrack-sync
can be set up in one commit. If one commit deletes both `service
conntrack-sync` and the whole `high-availability` node, VyOS leaves
keepalived running with the old configuration. The app never deletes the
whole `high-availability` node, only the Config Tree page can.

`high-availability virtual-server` is a load balancer of its own (IPVS),
which keepalived sets up too. Its page points to HAProxy, which suits most
better.

As soon as a VRRP group has one `garp` option of its own, VyOS fills the others
with its defaults, and the global ones no longer count for this group.

## QoS: 12 policy types, one shared match-rule editor

VyOS's config-tree root for this area was renamed from `traffic-policy`
to `qos` in 2022 (confirmed against vyos-1x's interface-definitions/
qos.xml.in); this app uses the current name. `qos policy` has **12
sibling policy types** of wildly different complexity and popularity:
`shaper`/`shaper-hfsc` (the two classful HTB/HFSC bandwidth-shaping
workhorses), `limiter` (the only ingress-capable type — VyOS enforces
this at commit time, and this app's own interface-binding picker
pre-filters accordingly rather than waiting for that error),
`cake`/`fq-codel` (modern non-classful "just works" AQM qdiscs),
`priority-queue`/`round-robin`/`rate-control`, and the rarely used
`drop-tail`, `fair-queue`, `random-detect` and `network-emulator`. The
last one fails when it reorders packets without a delay, so the form asks
for one.
Shaping of incoming traffic needs an input interface (IFB): the interface where the
traffic arrives redirects it there, and that one has a policy for outgoing traffic.
Measured on 2025.11 and rolling, a shaper of 2 Mbit/s lets 1.9 through. The page of
the input interfaces and that of QoS lead to each other.

Configuration needed zero backend changes, same as Load-balancing/High
Availability — all typed modeling is frontend-only
(`qosPolicyForm.ts`/`qosMatchForm.ts`/`qosInterfaceForm.ts`).
`QOS_POLICY_TYPES` lists the options that each type of policy, its classes and
its default class have. The forms, the ops and the checks all follow from it.
`useQosConfig()` reads the whole `qos` tree for all pages.

The classes of five types and `qos traffic-match-group` share the same matches
(`#include <include/qos/class-match.xml.i>`), and so one form for them
(`QosMatchFields.tsx`).

VyOS checks the policies only while an interface uses one, and then all of
them. `qosProblems` does the same with what the queue would lead to: missing
bandwidths, names that are used twice and
policies that don't exist. A class that uses an empty match group, or one when
there are no groups at all, makes VyOS fail even without an interface.

**Live status has a narrower scope than it first appears.** `show qos
shaper interface <ifname>` (`vyos.ParseQosShaperStatus`,
`backend/internal/vyos/qos.go`) parses a `tabulate`-formatted per-class
stats table via the same shared `parseTabulateTable` helper HAProxy's
and VRRP's status already use — but confirmed directly against
vyos-1x's `src/op_mode/qos.py` (`get_tc_info()`), this command is
**hardcoded to only look up a `shaper`-type egress policy** — it
silently returns empty data for every other type. CAKE has a command of
its own, `show qos cake interface <ifname>`, whose text is that of
`tc -s qdisc` (`vyos.ParseQosCakeStatus`). It has a column for each of the
classes that CAKE sorts packets into by their DSCP. Both take VyOS about a
third of a second for each interface, and 2025.11 has both. The page asks
only for interfaces with an outgoing policy of these two types, and shows
them in one table.

## Frontend: pages load when opened

Every page is its own file, declared with `lazyPage()`
(`frontend/src/lib/lazyPage.ts`) in `App.tsx`; only the login page, the
dashboard, the menu and the area layouts are part of the first download.
While a page loads, the previous one stays visible. If it can't be loaded, e.g.
because the container was updated and the old file no longer exists,
`ErrorBoundary` shows a message inside the content area. The app
doesn't reload by itself, since queued changes that contain secrets
aren't kept across a reload.

Components come from Mantine, Tailwind is for layout. The `@layer`
line at the top of `frontend/src/index.css` puts Mantine above
Tailwind's reset and below its utilities.
`frontend/src/lib/mantineTheme.ts` gives Mantine the same palette as
`index.css` and takes light/dark/auto from `store/theme.ts`.

Icons come from `@tabler/icons-react`. Import each one by its own path
(`@tabler/icons-react/icons/IconTrash`): the package's main file loads
all of its thousands of icons in tests and in the dev server.

Pages are built from shared parts in `frontend/src/components`, see
[How to build a page](development.md#how-to-build-a-page). What a page looks
like is in the [design guide](design-guide.md). How the main ones behave:

- `Layout`: the menu and the page, with `PendingChangesBar` below the
  page, not on top of it. So the bar can be of any height without covering
  anything.
- `AreaLayout`: title and tabs of an area. It stays in place while the
  tab changes, so a page puts its main button there with `AreaAction`,
  a portal.
- `LoadState`: loader, error or content. After a failed refresh, the old
  content stays visible below the error.
- `DataTable` with `RowAction`: sortable table. On narrow screens, only
  the first column stays and the others move below it.
- `FormDrawer`: form in a side drawer. It doesn't submit while a field
  shows an error, and asks before it discards input.
- `LeaveQuestion`: asks before another page is opened, or the tab closed,
  while a `FormDrawer` or `SettingsForm` has input that isn't queued.
- `DeleteAction`: a row's delete button. For a row that is queued for
  deletion, it takes that back instead.
- `SettingsForm`: form on the page. It stores only the edited fields and
  shows the queued configuration in all others. So a refresh keeps the
  input, and what is queued is always the difference between the queued
  state and what the form shows. A value that is set back to the committed
  one queues another change that cancels the first.
- `ServiceSwitch`: state of a service, with pausing (`disable`) kept apart
  from removing it.
- `EntryPage`: page of one list entry. While the entry is queued for
  deletion, a disabled `fieldset` around the content blocks every control.
- `SecretField`: only ever holds a new value, never the current one.
  `queueChanges` takes secrets out of the text for the commit bar before it
  is stored.

`FormDrawer` and `Modal` are open for as long as they are rendered, so
every opening starts with fresh form state.

## Search: in the browser, from one table

The search (`frontend/src/components/search`) works on two lists:

- **Pages** (`lib/searchPages.ts`) come from `components/menu.ts` and
  `pages/areaTabs.ts`, which also draw the menu and the tabs. A short list has
  other words for them.
- **Entries** (`lib/searchEntries.ts`) come from one walk through the whole
  configuration on the router. A table says which page shows what is at a
  path. What is not in the table opens in the Config Tree.

The configuration is loaded when the search opens, with the query that the
Config Tree uses, and it is already masked. The walk also leaves out masked
paths and everything below a node that is named like a secret, such as the
names of SNMP communities. What is typed never leaves the browser. Links into
the Config Tree have the path in the hash, which isn't sent to the server.

## Auth: stateless sessions

`backend/internal/auth/session.go` issues HMAC-SHA256-signed session
tokens containing just `{subject, issued_at, expires_at}` — no session
store, no database row, nothing to look up on verification, just a
signature check and an expiry check. `SESSION_SECRET` is the only thing
that needs to persist across restarts for sessions to survive them; if
unset, a random one is generated at startup and everyone is logged out on
the next restart (a deliberate, documented trade-off in favor of true
statelessness over persistence-without-configuration).

`RequireSession` (`backend/internal/auth/middleware.go`) reissues a
fresh token on every successfully-authenticated request via
`SessionManager.Renew` — the original `issued_at` is preserved and a
new `expires_at` computed (capped at `issued_at + MaxAbsoluteSessionTTL`),
so this needs no stored sessions, while giving an actively-used session
a sliding expiry instead of a hard 30-minute cutoff regardless of
activity.

The one thing the backend remembers, in memory, is which sessions were
signed out. A poll that began before the sign-out answers with a renewed
cookie after it, which would sign the browser in again.

CSRF protection is the standard double-submit pattern: a second,
non-HttpOnly cookie whose value the frontend echoes back as
`X-CSRF-Token` on every mutating request; the backend just compares the
two, again with no server-side state involved.

## Secret masking

Config leaves whose name matches a curated list (`password`, `secret`,
`pre-shared-key`, `community`, `key`, ...) are masked wherever config is
rendered — both in the generic tree view and the flat set-commands view.
The list lives once, at `/shared/sensitive-fields.json`, and is consumed
identically by the Go backend (`backend/internal/mask`, via `go:embed` of
a committed copy) and the frontend (`frontend/src/lib/masking.ts`, via a
Vite/tsconfig path alias directly into `/shared`). A backend test
(`TestSensitiveFieldsListMatchesSharedSource`) fails the build if the
backend's embedded copy drifts from the shared source. See
[security.md](security.md#masking) for the matching rules and known
limitations (e.g. tag-node identifiers that happen to be secret-shaped,
like an SNMP community *name*, aren't caught by leaf-value matching).

Masking happens **server-side**, before the config tree ever reaches the
browser — not just client-side with a checkbox that happens to hide
something already present in the DOM. Sensitive fields are write-only
by default (you can set a new value without seeing the old one, similar
to how most web apps handle API key fields), but a single-value
sensitive leaf can be revealed on demand via a dedicated,
explicitly-audited endpoint (`POST /api/config/reveal`) rather than
being masked unconditionally forever — see
[security.md](security.md#masking) for the full design (why POST over
GET, why it's scoped to sensitive leaves only, why it asks for the
password each time, and why multi-value array leaves aren't
supported).

## Tested against

VyOS rolling and Stream are supported, the LTS versions 1.4 and 1.5 are
not. Pinned builds: the current rolling release plus the last 4 VyOS
Stream releases, recorded in
[`e2e/vyos-versions.env`](../e2e/vyos-versions.env) — see
[../e2e/README.md](../e2e/README.md) for how the real-VyOS end-to-end
suite boots and validates against each of them (a GitHub Actions
matrix, one job per pinned build). Rolling and the newest Stream
release are kept current automatically by Renovate; the other 3 Stream
slots are re-pinned manually, a few times a year at most, since Stream
itself only ships roughly quarterly. That suite runs on a schedule/tag
trigger, not every push/PR; the automated suite that *does* run on
every push/PR runs entirely against a fake VyOS REST server
(`backend/internal/testutil`) modeled directly on vyos-1x's real
request models, not against a live VyOS instance.
