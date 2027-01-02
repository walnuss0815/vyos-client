# Security

## Why not VyOS login credentials?

The original goal was to let the UI's login reuse credentials already
configured on the router. Three candidate approaches turned out to be
structurally impossible given two other hard constraints (REST-only, no
SSH):

- VyOS's REST API — the only part of the HTTP API that can read or write
  configuration — authenticates exclusively with a static API key
  (`service https api keys`). There is no username/password concept
  anywhere in its request models.
- VyOS's GraphQL API *does* have a PAM-backed `AuthToken(username,
  password)` mutation that validates against real system credentials
  (local users, or RADIUS/TACACS+ if PAM is configured to chain to them)
  — but it can't perform configuration writes (see
  [architecture.md](architecture.md#why-rest-only-no-ssh-no-graphql)), and
  using it purely for login while using REST for everything else was
  explicitly ruled out in favor of staying REST-only throughout.
- SSH-based credential verification (attempting an SSH auth handshake
  against VyOS's own sshd) was the other candidate and was also
  explicitly ruled out.

A fourth path, however, works and is what `AUTH_MODE=vyos-users` (the
default) uses: `system login user <name> authentication
encrypted-password` is returned **verbatim** by `/retrieve` (confirmed
against vyos-1x's actual source). The `****************` masking you'd
see in the interactive `show configuration` CLI is an opt-in flag the
REST API never passes, not a property of the underlying config-tree
storage everything shares.

VyOS's own conf-mode script hashes that value with `sha512_crypt`
(`$6$...`) when a `plaintext-password` is configured — a scheme
`backend/internal/auth`'s pure-Go, no-cgo `github.com/GehirnInc/crypt`-based
verification supports directly, along with `$1$`/`$5$`/apr1 for a
hand-pasted `encrypted-password` in a different format (`$y$` yescrypt
is not supported and is treated as non-matching, but VyOS never
auto-generates one). This means a login attempt can be verified
against a genuine VyOS local user's own password using only the
backend's existing `VYOS_API_KEY` — no SSH, PAM, or VyOS's GraphQL
surface needed.

VyOS Client supports two login modes, selected by `AUTH_MODE`
(`backend/internal/auth/verifier.go`,
`backend/internal/auth/vyos_verifier.go`):

- **`vyos-users` (the default)** — verifies against a real local VyOS
  user's own password, as above. VyOS becomes the source of truth for
  accounts; there's no separate credential store to manage. Trade-offs
  to know about:
  - **Login now depends on VyOS's REST API being reachable.** If VyOS's
    `service https` is down or restarting, nobody can log into
    VyOS Client either — a real availability coupling that doesn't
    exist in `static` mode. The backend surfaces this distinctly (HTTP
    503, not 401) so it isn't mistaken for a wrong password.
  - **RADIUS/TACACS+-backed users aren't supported.** They authenticate
    via PAM against a remote server, not a local `encrypted-password`
    leaf, so there's nothing to verify against locally. Only local
    `system login user` accounts work.
  - **One-time codes.** A user with `authentication otp key` also needs the
    code, in a second step after the right password. The rules are those of
    VyOS: 6 digits, `window-size` codes at a time (3 by default), and each code
    works once. The app can't see which codes were used for SSH or the console,
    and forgets its own when it restarts. A wrong code counts as a failed
    attempt, a right password without a code doesn't. If VyOS doesn't tell
    whether there is a code, or its key can't be read, the login fails with 503,
    never without the code. The clock of the router has to be right.
  - **A login without the phone** needs another user, who can remove the code
    under System > Users, or the command line, for example over SSH with a key:
    `delete system login user <name> authentication otp`, then `commit` and
    `save`. There is no setting that switches the codes off for this app, and
    no backup code. `AUTH_MODE=static` never asks for one.
  - `rate-limit` and `rate-time` of the code only apply to SSH and the console.
    This app has its own limit for failed logins, see below.
  - A backup, the download of a certificate or of a file for an OpenVPN client, and
    revealing a secret need only the password again, also from users with a
    one-time code, because each code works only once.
  - A disabled account (`system login user <name> disable`) or one
    with no password set (`encrypted-password` defaults to `!`, VyOS's
    "locked" sentinel) is correctly rejected, same as VyOS's own login
    would reject it.
  - A user with the `operator` flag (`system login user <name>
    operator`, restricted to operational mode in VyOS) is rejected at
    login, because a session here grants the full API access of
    `VYOS_API_KEY`.
- **`static`** — the single shared admin account
  (`UI_ADMIN_USER`/`UI_ADMIN_PASSWORD_HASH`, bcrypt-hashed), entirely
  independent of VyOS's own user database, exactly as VyOS Client's
  login worked before this feature existed. Useful as a break-glass
  login that doesn't depend on VyOS's API being reachable, or if you'd
  rather not tie VyOS Client login to real router accounts at all.

Either way, VyOS Client's session/CSRF layer is unaffected — only the
credential-verification step at login differs. And regardless of
`AUTH_MODE`, the backend still uses one static `VYOS_API_KEY` for every
actual VyOS API call; a `vyos-users` login only decides *who's allowed
in*, it doesn't change what that one API key can do.

**Known consequence (either mode):** there's no per-human audit trail
on the VyOS side for changes made through the UI — VyOS's own logs
will show the shared API key was used, not which person was logged
into VyOS Client at the time. `vyos-users` mode makes VyOS the source
of truth for *credentials*, but doesn't fix this. If multiple people
administer the router through this UI, that's a real limitation to be
aware of. The log of the container helps a bit: each request that isn't a
GET is in it with the address it came from and the name of the signed-in
user, and each login with its result. A failed login only has the name if the
password was right, because people also type their password into the wrong
field. Behind a reverse proxy, the address is that of the proxy. What a commit
changes isn't in this log, and the app keeps no audit log of its own.

## Session model

Sessions are stateless, HMAC-signed tokens (`backend/internal/auth/session.go`)
with a 30-minute sliding TTL — no server-side session store. Every
successfully-authenticated request reissues a fresh token/cookie with
a renewed 30-minute window, so an actively-used session stays signed
in; an idle one expires 30 minutes after its last request. Renewal is
capped at 12 hours from the original login (`MaxAbsoluteSessionTTL`)
regardless of activity, so an always-open browser tab can't stay
signed in indefinitely. Automatic polling counts as a request too: the
app-wide recording for the live charts (while "Live charts" is on)
therefore pauses after 5 minutes without mouse or keyboard input, so an
unattended tab is signed out about 35 minutes after the last input (5 minutes until the pause, then the 30-minute window). There are
two exceptions that stay signed in until the 12-hour cap: an open
Dashboard, which like the other auto-refreshing views keeps polling
while "Live charts" or auto-refresh is on, and a tab in the background,
which goes on recording. Turning off "Live charts" or signing out ends
that. Signing out ends the session in all tabs of the browser: the backend
remembers it, in memory only, until its 12 hours are over.
`SESSION_SECRET` should be set explicitly and
treated as a high-value secret: anyone who has it can mint a valid
session without knowing the actual password. Example values that this
project has published are therefore ignored: the backend logs a warning and
uses a random secret, as if none were set. Rotating it invalidates
every outstanding session at once. Apart from signing out, individual
sessions can't be revoked before they expire, by design (see
[architecture.md](architecture.md#auth-stateless-sessions) for the
trade-off rationale).

**Considered and declined: auto-invalidating a session when the
underlying VyOS user's credentials change mid-session.** A session
token only encodes `{subject, issued_at, expires_at}` — nothing about
the credential state it was issued against — and `RequireSession`
reissues a fresh token on every request without re-checking VyOS at
all (that's the whole point of a stateless session). This means that
if a `system login user`'s password or SSH keys are changed (by this
app or by any other means) while someone is still signed in under
that username, their existing browser session keeps working until it
naturally expires (up to the 12-hour `MaxAbsoluteSessionTTL` above) —
changing a password does not, by itself, kick out an already-signed-in
session. The same is true if the user is deleted, disabled
(`disable`) or restricted to operational mode (`operator`): the session keeps
full access. To lock somebody out at once, also change `SESSION_SECRET` or
restart the container if it has none. Building real-time revocation would mean either a server-side
session store (the stateless design's whole reason for existing) or a
VyOS round-trip on every request (a real latency cost for something
that's rarely actually needed) — not attempted in this pass. Rotating
`SESSION_SECRET`, restarting the backend while `SESSION_SECRET` is
unset (a fresh random secret is generated on each start; with an
explicit `SESSION_SECRET` sessions survive restarts), or simply waiting
out the TTL remain the only ways to force an existing session out
today.

Login attempts are rate-limited per source IP with exponential backoff
(`backend/internal/auth/ratelimit.go`) to slow down brute-forcing of the
shared credential. IPv6 sources are grouped by their /64, so rotating
addresses within one prefix shares a single budget. Passwords longer
than 128 bytes are rejected, and at most two password verifications run
at the same time. A login may have 4 KiB, and the headers of any request
32 KiB, so that many connections can't use up the memory. Users that don't
exist, are disabled or have a locked password take as long to refuse as a wrong
password. A hash that somebody has pasted into the configuration and that is
faster to check than those of VyOS can still be told apart by the time.

Behind a reverse proxy every request arrives from the proxy's address,
so all clients share one rate-limit bucket and one client's failed
logins delay everyone's. `X-Forwarded-For` is deliberately not trusted,
because a client could spoof it.

CSRF protection uses the double-submit cookie pattern: a non-HttpOnly
CSRF cookie whose value must be echoed back in an `X-CSRF-Token` header
on every mutating request.

All tabs of a browser share these cookies. If somebody else signs in in
another tab, an old tab would go on with their session, and its changes would
be logged with their name. So each request of the web UI names the user that
its page shows (`X-Page-User`), and the backend answers 409 and does nothing if
that isn't the user of the session. The old tab then shows the login page and
keeps its queued changes, which only the first user gets back. Requests without
the header, such as those of scripts, aren't checked.

## Masking

Config leaves whose name matches
[`/shared/sensitive-fields.json`](../shared/sensitive-fields.json) —
`password`, `secret`, `pre-shared-key`, `pre-shared-secret`, `community`,
`credential`, `token`, `pin`, `key`, and a few more — are masked
**server-side**, before the config ever reaches the browser, in both the
tree view and the flat set-commands view. The list is deliberately broad
(better to over-mask than leak): a plain `key` leaf name catches SSH
public keys too, for example, which aren't actually secret — that's an
accepted false positive, not a bug.

This matters for VyOS specifically because, unlike `system login user`
passwords (which VyOS hashes on commit and never returns in plaintext),
many other secret-shaped leaves — API keys, RADIUS/TACACS+ shared
secrets, IPsec pre-shared secrets, WireGuard private keys — **are**
returned verbatim by `/retrieve`.

The app masks by the path that it has asked VyOS for. VyOS takes a word that
starts with `-` for an option and then reads another path, so the app never asks
for such a path and answers with 400. Names like that are possible, for example
of a container. They are read, and masked, together with the level above, and
can be changed.

A few names are only a secret in one place, such as `authentication` of an
NHRP tunnel and the user name of an OpenVPN client. The same file lists those as `sensitivePaths`.

Before 2026.11, a destination of the commit archive is a URL with the login in
it, such as `scp://user:password@host/dir`. Of these (`sensitiveUrlPaths`),
only the login is masked, so that they can be told apart. To delete one, the
browser sends the masked URL, and the backend looks up the real one on the
router. VyOS repeats the URLs in its answer to a commit, so logins in URLs are
also masked in its messages and in the logs. The same applies to the
addresses of a remote firewall group, of Telegraf, of the update file
(`system update-check url`), of the proxy of the router, of the website for
dynamic DNS and of a zone that DNS forwarding loads. A key in another part of an address, such as
`?token=`, is not masked.

VyOS also writes secrets into its own log, for example the VRRP password
each time keepalived loads its configuration. The Logs page and the files
below `/var/log` mask the values of the same names there (`mask.RedactLog`).
This covers only names and values in the form that VyOS's scripts print;
other programs and containers can log secrets in any form. VyOS shows a binary
file as a hex dump, in which nothing can be found and masked, so the app
doesn't show those below `/var/log`.

One exception is a backup (`POST /api/config/backup`): it is the whole
configuration in plain text, because VyOS couldn't load a masked one. It
therefore needs the password of the signed-in user again, which is checked like
at the login and counts toward the same limit of failed attempts. A wrong one
is answered with 403 and doesn't end the session. The answer may not be cached,
and each download is logged at `Warn` with the user name, never with content.
Store the file like the keys in it. If VyOS rejects a file that replaces the
configuration, the secrets of the file and of the router are masked in its
message. If VyOS accepts it with a message, those of the file are masked. The
same applies to a rollback, with the secrets of the saved configuration.

The others are the download of a certificate (`POST /api/pki/export`), see
[Downloading a certificate](#downloading-a-certificate), and of a file for an OpenVPN
client, see [Files for VPN clients](#files-for-vpn-clients).

Old revisions of the configuration also contain every secret in plain text.
The backend compares them itself and returns only the differences, masked
with the same rules (`mask.Words`). A changed secret is still listed, without
its value. Text that can't be read reliably is an error, which names the line
but never quotes it. If VyOS rejects a revision, the secrets of both
configurations are masked in its message, and those of the revision in what
VyOS says to a restore that succeeds. A restore names a revision, and
the backend sends its text back to VyOS, never to the browser. Comments in the
configuration are never shown.

**Tag-node identifiers, not just fixed leaf names:** the exact-match
rule above only ever catches a fixed, known-in-advance schema leaf name
— it can't help with a container's or event-handler's `environment`
variables, where every value sits under the exact same generic `value`
leaf regardless of its own key (`environment DB_PASSWORD value
'hunter2'` and `environment TZ value 'UTC'` are structurally identical
except for that one identifier). For this shape specifically —
`<KEY> value <VALUE>` — the same `sensitive-fields.json` file also lists
`sensitiveKeyPatterns`: a case-insensitive **substring** match
(`pass`, `secret`, `token`, `key`, `credential`, `pwd`, `private`,
`auth`) against the identifier itself. `DB_PASSWORD`, `STRIPE_API_KEY`
and `SESSION_SECRET` are all masked this way; `TZ` and `NODE_ENV` are
not. This generalizes to any `KEY -> {value}` tag-node collection, not
just containers — it also covers `service event-handler ... script
environment`. Deliberately scoped to that one generic `value` leaf, not
applied as a blanket rule against arbitrary structural field names —
otherwise a leaf named `authentication` would incorrectly match the
`auth` substring pattern. The frontend offers the same
masked display and on-demand Reveal as the Config Tree view for entries
matched this way: `NameValuesField.tsx`, for event handlers and in
`ContainerFields.tsx` for the environment variables, labels and sysctl
parameters of a container. There, the value becomes a password field as
soon as the name looks sensitive, also for a new entry.

**SNMP community names:** the identifier-substring matching above only
fires when there's a separate generic `value` leaf to mask, but an SNMP
community name (`service snmp community <name> { authorization ro }`) is
the tag-node identifier itself. The flat set-commands view masks it by
position (`redactSNMPCommunityName` in
`backend/internal/mask/setcommands.go`). The config tree view and the
SNMP settings page deliberately show it: the name is a map key there,
which `mask.Tree` doesn't mask, and the admin needs to see and edit it.

Because masking happens server-side, sensitive fields are write-only
by default: the config tree/set-commands views never send a real
secret value to the browser on their own. A single-value sensitive
leaf (the vast majority in practice — API keys, PSKs, passwords) can
still be revealed **on demand**, one value at a time, via a dedicated
`POST /api/config/reveal` endpoint
(`backend/internal/api/config_handlers.go`'s `handleReveal`) — the
Config Tree's "Reveal"/"Hide" toggle on a sensitive leaf calls it. The page
hides the value again after two minutes.
Design choices worth being explicit about:

- **POST with a JSON body, not a GET query parameter** — the target
  path is itself a hint about which secret is being requested, so
  keeping it out of a URL avoids browser history, the visible address
  bar, and some proxy/access logs capturing it more readily than a
  request body.
- **Scoped to masked leaves only** — the endpoint rejects a path that
  doesn't match `mask.IsMaskedPath` (an exact sensitive leaf name, or a
  generic `value` leaf whose tag-node identifier looks sensitive — see
  above), both to keep its audit log meaningful (every entry really is
  a secret being revealed) and to avoid becoming a redundant, wider
  bypass of the ordinary masked read path.
- **Every successful reveal is logged** at `Warn` level (path +
  authenticated username), independent of the generic per-request
  logger, so it's easy to grep/alert on separately from ordinary
  traffic. So is a refused one, without the password.
- **Each reveal asks for the password of the signed-in user**, also the
  second one of the same value, so that a left-open browser doesn't show
  secrets. A session can still change the configuration, so it isn't a
  protection against someone who adds a user or a commit archive of their
  own, which shows up in the history. It is checked like for a backup: a wrong one
  counts toward the limit of failed logins, is answered with 403 and doesn't
  end the session. The check comes before anything about the path, so the
  answer to a wrong password doesn't tell whether a path exists or is a
  secret. The answer may not be cached.
- **Single-value leaves only** — VyOS's own `returnValue` op (which
  the endpoint calls directly, bypassing masking on purpose) is
  documented as single-value only. A sensitive *multi-value* array
  leaf (rare in practice) stays exactly as masked/write-only as
  before; the Config Tree UI simply doesn't offer a Reveal control for
  individual array items.

## Generated certificates and keys

The backend creates CAs, certificates, key pairs, OpenSSH keys and revocation
lists itself (`backend/internal/pkigen`), with the random source of the operating
system. It stores nothing: the browser gets a new certificate or public key with
its private key and queues both like pasted ones. The key is left out of
`sessionStorage`, so it is gone if you reload the page before the commit.

- To sign, the backend reads the key of the CA from the router for each
  request. It is never part of an answer, an error or the log. If VyOS fails to
  return its PKI, its message is dropped, because it can quote the
  configuration.
- CAs whose key has a password can't sign. The app never asks for that
  password.
- Whoever can sign in can sign with each CA that has its key on the router. Keep
  the key of an important CA somewhere else.
- OpenVPN keys, MACsec keys and pre-shared keys of IPsec are random values from
  the browser itself (`crypto.getRandomValues`). The form shows them in plain
  text until it is closed, because the other side needs them too. Of a key pair,
  it only shows the public key.
- A revocation list is valid as long as its CA, because nobody renews it and
  services refuse everyone once it has expired. VyOS's own command makes lists
  that expire after a day. It keeps certificates that were
  revoked before and deleted since.

### Downloading a certificate

PKI > Certificates downloads a certificate of the router as a PEM file with the
CAs above it, as far as they are on the router, and its private key.

- It needs the password of the signed-in user again, under the same rules as a
  backup. The check comes before anything about the certificate, so the answer to a wrong
  password doesn't tell whether it exists or has a key.
- The answer may not be cached, and each download is logged at `Warn` with
  the names of the user and the certificate, never with content.
- A key with a password stays encrypted. Any other is in the file in plain text.
- The keys of CAs are never in a file. The certificate of a CA isn't secret: PKI > CAs
  downloads it without a password.
- The key of an ACME certificate isn't in the configuration of VyOS, so it can't be
  downloaded.

### Files for VPN clients

VyOS creates them with its `generate` commands (`client_file_handlers.go`).

- The file for an OpenVPN client has the private key of the client, and the tls-crypt or
  tls-auth key of the server. It needs the password and is logged like a certificate
  above. What VyOS answers is never in the log or in an error.
- A profile for IPsec has the CA, but no key and no password, so it only needs the
  session.
- VyOS builds a shell line from the words of such a command. So the app only passes on
  names that are in the configuration and consist of letters, digits, `.`, `_` and `-`.
  The address of the router has to be an IP address or a host name. For OpenVPN, the app
  puts it into the file itself.
- VyOS commits after most of these commands. They take their turn with other commits and count
  toward the same limit per user.
- The app refuses them if the running configuration isn't the newest one in VyOS's history,
  because the change can still wait for its confirmation. Without the history, it only
  finds a confirmation that the last 3,000 lines of the log show, started in the last 10
  minutes. One that it misses is still undone in time, and doesn't get into the history:
  the commit after the command changes nothing.

## TLS

The backend uses the first certificate it finds
(`backend/internal/servercert`):

1. The files in `TLS_CERT_FILE` and `TLS_KEY_FILE`.
2. `pki certificate vyos-client` in the configuration of VyOS, or the entry
   that `TLS_PKI_CERTIFICATE` names. It is checked every hour, so a renewed or
   replaced certificate is used without a restart. If the check fails or the
   entry is gone, the current certificate stays.
3. A self-signed certificate derived from `SESSION_SECRET`, if that has at
   least 64 characters and only hexadecimal digits, like the output of
   `openssl rand -hex 32`. It stays the same until the secret changes.
4. A self-signed certificate that is new after every start.

Browsers warn about a self-signed certificate, and remember an accepted one
only as long as it stays exactly the same (Chrome for about a week). If a
browser warns although nothing has changed, someone may be intercepting the
connection. With a certificate that is new after every start, you can't tell.

If the certificate is new after every start, an upgrade under System >
Upgrades also queues a PKI entry with the current one, so that the new version
keeps it. You can discard that change. The upgrade doesn't send its key to the
browser.

What to know about the key:

- **From the PKI**, it is in the configuration, its backups and its archive,
  like `VYOS_API_KEY`. Config sync of the section `pki` also copies it.
- **Derived**, anyone who knows `SESSION_SECRET` can calculate it. The
  certificate is public, so a guessable secret could be found by trying. That
  is why only random ones are used. After a leak, change the secret and remove
  the exception from your browsers. After a leak of a key in the PKI, replace
  or delete that entry instead.
- Whoever has the key can pretend to be this app towards your browser, but
  can't decrypt recorded traffic.

### ACME

An ACME certificate (`set pki certificate vyos-client acme ...`) works if VyOS
can show its key, which rolling can since June 2026. On older releases, and
until it is issued, the self-signed certificate is used, and the log says so.

### A certificate that browsers trust

For production use, either:

- Add a certificate from your own CA, or an ACME one, to the PKI of VyOS. On
  releases that can't show keys, intermediate certificates are missing.
- Mount a certificate and set `TLS_CERT_FILE`/`TLS_KEY_FILE`, or
- Put a reverse proxy with a real certificate in front of the container
  and set `TLS_ENABLED=false` (see below) so the backend itself serves
  plain HTTP behind it, rather than doubly encrypting the same
  connection.

### Serving plain HTTP instead (`TLS_ENABLED=false`)

Set `TLS_ENABLED=false` to make the backend's own listener serve plain
HTTP rather than HTTPS. `TLS_CERT_FILE`/`TLS_KEY_FILE` are ignored in
this mode (a startup warning is logged if they're set anyway, since
that combination is almost always a mistake).

**Only do this when you have a trusted reverse proxy terminating real
TLS in front of this container, or the container is reachable only over
a fully isolated/trusted network** (e.g. it's already confined to
VyOS's own container networking with no exposed host port). With TLS
disabled:

- All traffic — including the login form's plaintext password and the
  session cookie — travels unencrypted between the client and this
  process.
- The session cookie's `Secure` attribute is also dropped automatically
  by default (it has to be, in the general case — browsers silently
  refuse to send a `Secure` cookie back over a plain HTTP connection,
  so leaving it set would make login appear to succeed while the
  session never actually persists). **If the reverse proxy in front of
  this process terminates real TLS** (the intended use of this mode -
  see above), the browser's own connection genuinely is HTTPS even
  though this process itself only ever sees plain HTTP from the proxy,
  so the cookie both can and should still be marked `Secure` in that
  case. Set `COOKIE_SECURE=true` to opt back into that, independently
  of `TLS_ENABLED` — without it, that topology silently ends up with
  non-`Secure` cookies on what the browser considers an HTTPS origin.
  (The reverse combination — `COOKIE_SECURE=false` while
  `TLS_ENABLED=true` — is flagged with a startup warning, since it's
  almost always a mistake rather than an intentional choice.)

This is the same trade-off as the "reverse proxy in front" option
above, made explicit and first-class instead of requiring the backend
to redundantly re-encrypt a connection the proxy already secured.

### The connection to the VyOS API

The backend checks the certificate of the VyOS API. VyOS's own self-signed
one fails that check, and then no login works in the default `AUTH_MODE`.
`VYOS_API_INSECURE_SKIP_VERIFY=true` switches the check off:

- **Acceptable** if `VYOS_API_URL` points at the router that the container
  runs on, as in both
  [examples](../deploy/container-config-examples/): the connection stays on
  the loopback interface or in the router's own container network.
- **Not acceptable** if the connection goes over a network. Whoever can
  intercept it can pretend to be the router and gets `VYOS_API_KEY`, which
  allows everything. The only exception is a test router in a network you
  trust.

To keep the check on (the default, `false`), VyOS needs a certificate that
the container trusts, in `service https certificates certificate <name>`:

- It has to be valid for the host in `VYOS_API_URL`. A certificate for a name
  doesn't match `https://127.0.0.1`, so use that name in the URL. The
  container has to resolve it to the router.
- It has to come from a public CA. This app has no setting for your own CA.
  The Go runtime does read the variable `SSL_CERT_DIR`, so a mounted folder
  with your CA certificate as a PEM file should work, but that isn't tested
  on VyOS.

## Security headers

Every response (the API's own JSON responses and the embedded SPA's
HTML/asset responses alike) carries a baseline set of security headers,
set by `api.SecurityHeaders` and wired up around the entire outer mux
in `cmd/vyos-client/serve.go` (`backend/internal/api/security_headers.go`):

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`
- `Strict-Transport-Security: max-age=31536000` — only when
  `TLS_ENABLED=true` and the certificate isn't self-signed. A browser that
  has seen it no longer lets you accept a self-signed certificate for this
  name. Subdomains are left out, because other devices can live there.

This is deliberate defense-in-depth independent of the LAN-only threat
model described below: nothing about being LAN-only prevents
clickjacking or MIME-sniffing against a browser on a phished or
otherwise compromised LAN client, and these headers cost nothing
functionally for a single-origin app with no legitimate reason to be
framed or to load third-party content.

`style-src` keeps `'unsafe-inline'` for a handful of genuinely dynamic
inline styles (live-computed progress-bar widths, chart positioning)
that can't be expressed as static classes — CSS injection is
lower-severity than script injection, and `script-src` itself has no
such exception: the one script that used to be inline in `index.html`
(early theme detection, so there's no flash of the wrong theme before
first paint) was deliberately extracted into a separate static file,
`frontend/public/theme-init.js`, referenced with a plain `<script
src="/theme-init.js">` tag instead, specifically so `script-src` could
stay `'self'` with no exception at all.

## Threat model notes

- The container is designed to run with **host networking** by default,
  meaning it shares the router's network namespace. This is a
  deliberate simplicity/reliability trade-off (see
  [architecture.md](architecture.md)) — it is *not* isolated from the
  host's network the way a bridge-networked container would be. Use the
  [bridge networking example](../deploy/container-config-examples/bridge-networking.txt)
  if that trade-off is unacceptable for your environment.
- **This app should never be directly reachable from WAN**, regardless
  of which networking mode you use — see
  [Restricting access to LAN clients only](#restricting-access-to-lan-clients-only)
  below for how to actually enforce that with host networking, the
  recommended default.
- The final container image is built `FROM
  gcr.io/distroless/static-debian13:nonroot` — no shell, no package
  manager, runs as a non-root user. The Dockerfile's `HEALTHCHECK` uses a
  subcommand of the app binary itself (`vyos-client healthcheck`) rather
  than `curl`/shell, since neither is present in the final image. VyOS
  doesn't run it: it starts containers with `--no-healthcheck` (always on
  2025.11, and from 2026.02 unless `health-check` is configured for the
  container), so the image's check doesn't run.
- Each release image is published with a signed build provenance
  attestation (from the first release after it was added). To check that
  an image was built from this repository by its release workflow:

  ```
  gh attestation verify oci://ghcr.io/walnuss0815/vyos-client:<version> \
    --repo walnuss0815/vyos-client \
    --signer-workflow walnuss0815/vyos-client/.github/workflows/release.yml
  ```

  The attestation is made in a job of its own after the image is pushed.
  If that job fails, the release and the image are complete and usable,
  but that image has no attestation until the job is re-run
  ("Re-run failed jobs" attests the digest that was pushed, it doesn't
  build again). `gh attestation verify` fails for such an image.
- `VYOS_API_KEY` grants full, unscoped configuration access to VyOS.
  Treat the container's environment configuration with the same care as
  root/admin credentials on the router itself — because, functionally,
  it is one.
- **Rate limiting exists on login (always) and on every route that
  triggers a real VyOS commit — commit, import, rollback, restoring a
  revision, and creating a file for an OpenVPN client or a profile for
  IPsec, after which VyOS commits (per authenticated user)**, but not on
  every authenticated route. Confirming a commit isn't limited: without it,
  VyOS would undo the change.
  `POST /api/config/save` and the file browser
  (`GET /api/files`, when `FILE_BROWSER_ENABLED=true`) are bounded by
  request/response size caps instead (`maxRequestBodyBytes`,
  `maxFileViewContentBytes`) rather than a request-frequency limit —
  reasonable given every affected route already requires
  authentication first, so this is a modest self-DoS/compromised-
  session concern, not an external attack surface, in keeping with
  this app's single-operator, LAN-only threat model.
- **`SELF_UPGRADE_ENABLED` is the one deliberate exception** to this
  app never talking to anything but VyOS's own API — when set, the
  backend makes unauthenticated HTTPS calls to `api.github.com` to
  check for new releases, and to `ghcr.io` to verify each newer
  release's image actually exists before enabling its "Upgrade"
  button (see [architecture.md](architecture.md#self-upgrade)).
  Disabled by default. If you enable it, be aware that a
  compromised/typo'd `SELF_UPGRADE_GITHUB_REPO` could point this at an
  image reference you don't control — the value is trusted as-is, the
  same "trust the authenticated deployment configuration" posture the
  rest of `internal/config` already takes for every other env var.
- **`CONTAINER_UPDATE_CHECKS_ENABLED` is the other exception**, and a
  broader one: when set, an authenticated operator's "Check for
  update" click on the Containers page makes the backend contact
  *whatever registry that container's own image reference points at*
  — not a single fixed host like self-upgrade's GitHub API (see
  [architecture.md](architecture.md#container-image-update-checks)).
  This is the same trust model already accepted for the system image
  install URL field: every authenticated user already has full VyOS configuration access
  regardless, so an operator-supplied image string determining an
  outbound request's destination isn't a new privilege boundary being
  crossed. Disabled by default; also note that checking a container
  whose image matches a `container registry <name>` entry with
  credentials configured reads that registry's password directly
  (`vyos.Client.ReturnValue`, not the browser-facing reveal endpoint)
  to authenticate the request — logged server-side (`"registry
  credentials read for a container image update check"`) each time.
- **`FILE_BROWSER_ENABLED` gates the Files page for a different
  reason than the two flags above**: it makes no outbound-to-the-
  internet call at all (it only ever talks to VyOS's own API, same as
  almost everything else in this app). Disabled by default because
  it's still real filesystem read access on the router — VyOS's own
  `show file <path>` op-mode command imposes no path restriction of
  its own (see [architecture.md](architecture.md#files-a-curated-read-only-viewer-over-show-file-path)),
  so even this app's own curated allowlist (`/config`, `/var/log`) is
  something an operator may reasonably want to opt out of entirely
  rather than rely on that allowlist alone. Within that allowlist,
  complete configurations (`*.boot`, `config.boot*`, `*.pre-migration`, and unfinished saves),
  `/config/archive` and `/config/auth` (private keys) are blocked, because
  they contain unmasked secrets (the file browser shows raw file contents,
  not the masked config view). The app only checks the path that it asks for.
  VyOS follows symbolic links, so one below `/config` or `/var/log` can lead to
  any file on the router. Only somebody who can write there can create one.
- **Two routes answer without a login.** `GET /api/system/info` has the host
  name, the version of VyOS, the text of `system login banner`, and which
  functions of the app are switched on: the login page shows the name, and VyOS
  tells the same at `/info` without a key. `GET /healthz` has the version of this
  app. Whoever reaches the port can look up known flaws of both versions, which is
  another reason to restrict who does.

### The automatic update check of VyOS

`set system update-check auto-check` makes VyOS fetch the update file (the
address in `system update-check url`) every 12 hours, and print the version
that it names to all users. On the versions that have
[T8497](https://vyos.dev/T8497) (2025.11, 2026.02 and 2026.03 when this was
written), the script builds a shell command from the version name in the file
and runs it as root. Whoever controls the file, or the connection to it, then
controls the router. Fixed versions (2026.11 and the rolling builds since) pass
the name as an argument instead.

The app doesn't go by the version number. It reads the script of the router
(`/usr/libexec/vyos/system/vyos-system-update-check.py`, once for each version
of VyOS) and calls it fixed only if it passes the name as an argument. Until
then, and if the script can't be read, System > Images shows a warning next to
"Check automatically".

The choice in "Update settings" only sets the address. Whom you trust with each one:

| Choice | Address | You trust |
|---|---|---|
| Rolling | `vyos/vyos-nightly-build` on GitHub | VyOS and GitHub |
| Stream | `vyos-stream/version.json` of this repository | the maintainer of this repository, who merges each change to the file, and GitHub |
| Own address | what you enter | whoever runs that server |

The file of Stream is made by a daily job of this repository. It takes only
version names that match a strict pattern (letters, digits, `.` and `-`) from
<https://vyos.net/get/stream/> and builds the addresses itself, so text of that
page can't get into the file. Each change is a pull request that the maintainer
merges. On a version with T8497, leave "Check automatically" off unless you
accept that trust, or use an address on your own server over HTTPS.

### Restricting access to LAN clients only

With host networking (the recommended default), this app's listener
binds directly onto the router's own network namespace — there is no
container-level network isolation keeping WAN-side clients out the way
a bridge network's own address space would. Two independent layers,
used together, are how you actually restrict access to LAN clients:

1. **Bind `LISTEN_ADDR` to a specific LAN interface address**, not the
   `:8443` default (which binds every interface, WAN included). `LISTEN_ADDR`
   is passed straight through to Go's `net.Listen` with no validation —
   any `IP:port` form works, e.g. `LISTEN_ADDR=192.168.1.1:8443` for a
   router whose LAN interface has that address. This alone is enough to
   make the listener socket itself unreachable from WAN, and needs no
   code changes — it already works today, it's just not the default
   (which optimizes for "just works" over "secure by default", since a
   fresh deployment can't know your LAN interface's address in advance).
2. **A VyOS firewall rule blocking WAN → local traffic to that port**,
   as defense-in-depth in case `LISTEN_ADDR` is ever accidentally reset
   to the wildcard form (e.g. during an upgrade, or a config rollback).
   See the
   [host networking example](../deploy/container-config-examples/host-networking.txt)'s
   step 4 for a concrete zone-based firewall rule, assuming you already
   have `LAN`/`WAN` zones configured (this app's own Firewall > Zones
   page manages exactly this kind of config).

Neither layer alone is as strong as both together: `LISTEN_ADDR` binding
is simple and needs no firewall configured, but a config mistake (or a
future default change) could silently re-expose the port; the firewall
rule is explicit and auditable, but only helps if it's actually present
and its zone/interface assumptions still match your topology. Bridge
networking (see above) is a different, complementary trade-off — it
gets you a separate network namespace, but you then have to reason
about the bridge's own address space and port-publish rules instead,
which isn't automatically LAN-only either unless configured as such.

With the
[bridge networking example](../deploy/container-config-examples/bridge-networking.txt),
the published port listens on **every address of the router, WAN
included**, unless `port https listen-address` is set. Older copies of
the example didn't have that line. If you followed one, add it now
(with your LAN address) and commit:

```
set container name vyos-client port https listen-address '192.168.1.1'
commit
save
```

VyOS then publishes the port on that address only (`listen-address` is
part of `container name <name> port` on 2025.11, 2026.02, 2026.03,
2026.11 and rolling). The address must exist when the container starts.
