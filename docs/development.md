# Development

## Prerequisites

The repository ships a [Nix flake](../flake.nix) with everything needed:
Go, Node.js, `golangci-lint`, `qemu`/`minisign`/
`playwright-driver` (for the real-VyOS end-to-end suite, see
[../e2e/README.md](../e2e/README.md)), `actionlint`, and `shellcheck`.

```sh
nix develop
```

If you don't use Nix, install Go (see `backend/go.mod` for the version)
and Node.js 24+ yourself; everything else in the flake is optional
tooling. Either way, `oxlint` isn't part of the flake at all - it's a
regular `frontend/package.json` devDependency, so `npm install` in
`frontend/` (needed regardless of Nix) is what actually provides it.

## Repository layout

```
backend/    Go module: the BFF server (cmd/vyos-client), the mock-vyos
            dev helper (cmd/mock-vyos), and internal/*
frontend/   Vite + React + TypeScript SPA
shared/     sensitive-fields.json — single source of truth for masking,
            consumed by both backend and frontend
deploy/     Dockerfiles (production + mock-vyos) + example VyOS
            container config snippets
docker-compose.yml, .env.example   local testing stack (see below)
e2e/        real-VyOS end-to-end tests (QEMU + Playwright, see e2e/README.md)
docs/       this documentation
```

## Running locally: docker compose (easiest)

The fastest way to run the whole stack is `docker-compose.yml`, which
builds and runs VyOS Client alongside `mock-vyos` — a real (non-httptest)
HTTP server wrapping `backend/internal/testutil`'s fake VyOS REST API
(the same one the Go test suite uses), pre-seeded with a small example
configuration. It's not a faithful VyOS emulator, just enough of the real
wire protocol to exercise login, config read/write, and commit/save
end-to-end without a router.

```sh
cp .env.example .env
docker compose up --build
```

Then open `https://localhost:8443` (a self-signed-certificate warning is
expected) and log in with `admin` / `admin` — `mock-vyos` is pre-seeded
with a real, working `system login user admin` account (see
`backend/cmd/mock-vyos/main.go`) for this default `AUTH_MODE=vyos-users`
flow to work out of the box, the same way it would against a real
router's own local users. The user `backup` with the same password also needs
a one-time code, for the key `MOCKMOCKMOCKMOCKMOCKMOCKMOCKMOCK`.

**If you opt into `AUTH_MODE=static` instead** (see `.env.example`):
bcrypt hashes contain `$` characters, which Docker Compose treats as
variable-interpolation syntax in `.env` files — every `$` in
`UI_ADMIN_PASSWORD_HASH` must be doubled (`$$`) or Compose will silently
corrupt the hash and every login will fail. `.env.example`'s commented-out
example already does this correctly; if you generate your own hash with
`hash-password`, remember to double its `$` characters before pasting it
into `.env`.

To test against a **real VyOS router** instead of `mock-vyos`, set
`VYOS_API_URL`/`VYOS_API_KEY` in `.env` to point at it and run:

```sh
docker compose up vyos-client --no-deps --build
```

If the router still has its self-signed certificate, `.env` also needs
`VYOS_API_INSECURE_SKIP_VERIFY=true`. Do that only with a test router in a
network you trust, see
[security.md](security.md#the-connection-to-the-vyos-api).

`.env` is gitignored (`.env.example` is the tracked template) — never
commit real secrets into it.

### Regenerating the Dashboard screenshot

`docs/images/dashboard.png` (embedded in the root [README](../README.md))
is produced by a standalone Playwright script against this same
docker-compose stack, not part of the real-VyOS end-to-end suite in
[e2e/README.md](../e2e/README.md):

```sh
cp .env.example .env && docker compose up --build -d
cd e2e/tests && npm run screenshot
docker compose down
```

It logs in as `admin`/`admin`, forces dark mode, and records a full
chart window in real time (a bit over 5 minutes) so the
CPU/Memory/Throughput sparklines are fully populated rather than showing
only a sliver of data at the right edge. `mock-vyos` computes load,
memory and interface counters from the time since it started, so the
charts show moving values. See
[screenshot-dashboard.mjs](../e2e/tests/tools/screenshot-dashboard.mjs)
for override environment variables (e.g. to point it at a different
stack).

## Running locally: without Docker

For faster iteration on the Go code or frontend specifically, run them
directly. The backend still needs a VyOS HTTPS API to talk to — point
`VYOS_API_URL` at a real router, or run `mock-vyos` standalone:

```sh
# Terminal 1: mock VyOS API on :8443
cd backend && go run ./cmd/mock-vyos
```

```sh
# Terminal 2: run the backend (AUTH_MODE defaults to vyos-users - log in
# with admin/admin, the same account mock-vyos seeds for docker compose)
cd backend
LISTEN_ADDR=:9443 \
VYOS_API_URL=http://127.0.0.1:8443 \
VYOS_API_KEY=dev-key \
SESSION_SECRET="$(openssl rand -hex 32)" \
go run ./cmd/vyos-client
```

To use `AUTH_MODE=static` instead, generate a password hash first and
add `AUTH_MODE=static UI_ADMIN_USER=admin UI_ADMIN_PASSWORD_HASH='<hash>'`
to the command above:

```sh
go run ./cmd/vyos-client hash-password mypassword
```

```sh
# Terminal 3: frontend dev server
cd frontend
npm install
npm run dev
```

The frontend dev server serves the SPA on Vite's own port; the backend
serves both the API and (once built) the embedded SPA on its own. For a
fully wired local setup matching production, use `make build-backend`
(builds the frontend, copies it into `backend/internal/webapp/dist`, and
compiles the Go binary) and run that single binary.

See the [Makefile](../Makefile) for all available targets.

## How to build a page

Follow this for every page that lists and edits configuration. Every page
is one of these kinds:

| Kind | For | Example |
|---|---|---|
| Table and drawer | lists of simple things | [NAT rules](../frontend/src/components/nat/NATRuleList.tsx), [Console server](../frontend/src/pages/service/ConsoleServerPage.tsx) |
| Cards with a small table | entries with one list each, to compare | [Prefix lists](../frontend/src/components/policy/PolicySection.tsx) |
| Table and a page per entry | entries with lists of their own | [Containers](../frontend/src/pages/container/ContainersPage.tsx) and [one container](../frontend/src/pages/container/ContainerPage.tsx) |
| Settings form | single settings | [mDNS](../frontend/src/pages/service/MdnsPage.tsx), [TFTP](../frontend/src/pages/service/TftpPage.tsx) |
| Live data and actions | what happens at once, without the queue | [Container images](../frontend/src/pages/container/ImagesPage.tsx) |

A small page is one file. A bigger one is split like NAT:
[list](../frontend/src/components/nat/NATRuleList.tsx),
[form](../frontend/src/components/nat/NATRuleForm.tsx),
[hook](../frontend/src/hooks/useNATConfig.ts). The ops are always in
`lib/` ([example](../frontend/src/lib/localRouteForm.ts)). The parts are
in `frontend/src/components/` and describe their props themselves.

**Page**

- `AreaLayout` is the frame of an area with title, help and tabs.
  `AreaAction` puts the page's main button into it. Each service is an area
  of its own with the way `back` to the list, see
  [ServiceLayout](../frontend/src/pages/service/ServiceLayout.tsx). A page
  with several lists has a `Section` for each, with its own button
  ([example](../frontend/src/pages/policy/LocalRoutePage.tsx)).
- The tabs of an area and the list of services are in
  [areaTabs.ts](../frontend/src/pages/areaTabs.ts), where the search finds
  them too. If a page shows entries of the configuration, add their paths to
  the table in [searchEntries.ts](../frontend/src/lib/searchEntries.ts):
  otherwise the search opens them in the Config Tree.
- An area with many rare pages has a tab "More" with a `UsageList` of them.
  They are in `MORE_PAGES` in [areaTabs.ts](../frontend/src/pages/areaTabs.ts),
  and `MoreLayout` gives each a title and the way back
  ([example](../frontend/src/pages/system/MorePage.tsx)).
- `LoadState` shows the loader or the error until there is data. Don't
  return early on an error: that would throw away what is being typed.
- `DataTable` shows the list. The first column is the name. Put a short
  column that must come before it, like a rule number, first and mark it
  `fixed`. States like "Disabled" are `badges`. Set a `limit` and offer a
  filter if there can be thousands of rows
  ([example](../frontend/src/components/RoutesTable.tsx)).
- `RowAction` and `DeleteAction` are the buttons of a row. A row queued
  for deletion has no edit button. `DisableAction` disables or enables a row. If deleting it can lock the user out,
  pass a `warning` to `DeleteAction` and `EntryPage`: they then ask first.
- `EntryCards` shows a card for each entry, with an `embedded` `DataTable`
  inside. Name and options of the entry have a drawer, and each row has one
  of its own. A new card is there before the commit, so its rows can be
  added right away. With more than 50 rows together, the cards start folded.
  Read the rows of all cards with one call of `rows` and filter them for
  each card: one call for each card is slow with many of them.
  With `hideEmpty`, entries without rows have no table, see
  [interfaces](../frontend/src/components/interfaces/InterfaceCards.tsx).
- `EntryPage` is the page of one entry, with the way back, markers and
  delete button. Its route is below the list's, such as
  `containers/:name`. Link to it with `encodeURIComponent(name)`. Give it
  the entry's row from `rows`, or undefined if there is none. The drawer
  that adds an entry has what VyOS needs and what most people set at once,
  the page has everything. Both use the same components for their common
  fields. Put the page's fields into one `SettingsForm`: with several, it
  is easy to queue one and forget the others. `long` keeps its buttons in
  view.
- `ServiceSwitch` switches a service on, pauses and removes it. If VyOS
  doesn't accept the service without settings, `start` shows the form for
  them. Pass a `warning` if removing it can lock the user out. A new service
  also needs a row in the
  [list of services](../frontend/src/pages/service/ServicesPage.tsx).
- `VrfScope` gives a page the choice "VRF"
  ([example](../frontend/src/pages/routing/FailoverPage.tsx)). Wrap the page in it:
  it passes the place of `protocols` in the configuration, such as
  `['vrf', 'name', 'red', 'protocols']`, and the name of the VRF, which is empty for
  the router itself. With `node="service"`, it is the place of the services instead
  ([example](../frontend/src/pages/service/DhcpServerPages.tsx)). Read the configuration with `useQueuedConfig(base.join(' '))`,
  so parsers get the same tree for both, and pass `base` to everything that makes
  ops. The address keeps the choice as `?vrf=red`, with
  [useTabsOfVrf](../frontend/src/hooks/useTabsOfVrf.ts) also from tab to tab. Give the
  entries of a VRF a row of their own in
  [searchEntries.ts](../frontend/src/lib/searchEntries.ts), and name the VRF in the
  summary of what is queued.
- `StatusPanel` shows the live state of a service, with a refresh button,
  above its settings
  ([example](../frontend/src/pages/highavailability/VrrpPage.tsx)). Say in
  `notRunning` why there is nothing to show, and don't send the request if
  VyOS has no status then. See "Live state" below.
- `EntryList` is a section with a table and `EntryDrawer` the form of its
  entries, for lists that need nothing special
  ([example](../frontend/src/pages/vpn/IpsecCryptoPage.tsx)).
- `InterfaceForm` is the drawer of all types of interfaces, and
  `InterfaceOptionFields` the groups of options that most of them share, such as
  MSS, IPv4 and IPv6. `DhcpClientFields` are those for DHCP and prefixes from a
  provider. They are read and queued by
  [interfaceOptions.ts](../frontend/src/lib/interfaceOptions.ts), see
  [wireguardForm.ts](../frontend/src/lib/wireguardForm.ts).
- `CommitProblems` says why VyOS would reject the queued changes, when no single
  form can know it ([example](../frontend/src/pages/loadbalancing/HaproxyPage.tsx)).
- `InstantAction` is for what doesn't wait for a commit, such as deleting
  an image: it asks first and shows progress and errors. Its `run` also
  refreshes the data.

- `TextView` shows a long text, such as a log or a file. An area with a
  single page has an `AreaLayout` without `tabs`
  ([example](../frontend/src/pages/LogsPage.tsx)).
- `LogViewer` is a log of the router with search and new lines every 5
  seconds. The page of a container shows its log with it, loaded with a button
  ([ContainerLog](../frontend/src/components/container/ContainerLog.tsx)).

**Live state**

- The live state stands next to the configuration it belongs to: as a column
  and at the top of the entry's page
  ([example](../frontend/src/hooks/useContainerStates.ts)), or in a
  `StatusPanel`. It never replaces the configuration. If it can't be loaded, a
  `LoadError` says so and everything else stays usable.
- Fetch it with [useLiveState](../frontend/src/hooks/useLiveState.ts) instead
  of `useQuery`. It then refreshes with the interval that the user has chosen,
  and after each commit, rollback and import. Only what is on the screen is
  requested. A page whose main content is live also gets a `RefreshControl`.
- What takes VyOS seconds refreshes less often: pass a minimum to
  `useRefetchInterval` and a `staleTime`
  ([example](../frontend/src/hooks/useDHCPLeases.ts)).
- Heavy queries get `refetchInterval: false`. They still refresh after a
  commit, and otherwise with the button of the `StatusPanel`.
- Counters that a commit resets, such as the hits of rules, are only loaded
  with a button. Fetch them with
  [useRuleHits](../frontend/src/hooks/useRuleHits.ts): a commit drops them
  instead of loading them again. Show nothing instead of 0 for what VyOS
  doesn't count.
- Lists that change all the time but are slow to load, such as blocked
  addresses, get a `LoadButton` with
  [useOnRequest](../frontend/src/hooks/useOnRequest.ts). `FilteredTable` shows
  them with a filter if they are long.
- In the backend, call `showService` instead of `Show` if VyOS can answer
  that the service isn't configured. The `StatusPanel` then shows "Not
  configured", and the request isn't repeated until the next commit. If VyOS
  uses other words, return `ErrNotConfigured` yourself. Elsewhere,
  `isNotConfigured` recognises the error.
- Say that something is missing or not running only if that is certain: the
  state is loaded, it is not from before the last commit, and the entry is
  `committed` and enabled.
- The backend passes on only the fields that the page shows. If VyOS's answer
  can contain secrets, like the command line of a container, test the whole
  response (`TestContainerStates_PassesOnNothingElse` in
  [server_test.go](../backend/internal/api/server_test.go)).
- The clocks of router and browser can differ. Show durations that the router
  has calculated, not the difference between its time and `Date.now()`.

**Form**

- `FormDrawer` holds the form of a list entry. Render it only while it is
  open, and keep the row it edits in the state as it was when it opened.
- After a commit, a list shows the old state until the new one is loaded. If its
  entries have numbers that the app can change, as with moving and renumbering
  rules, lock its buttons while `useQueuedConfig` has a `lockReason`
  ([useRuleLock](../frontend/src/hooks/useRuleLock.ts)), and mark the
  `FormDrawer` of an entry as `numbered`.
- `SettingsForm` is a form on the page. It keeps only what was edited, so
  don't copy its values into a state of your own.
- Show all fields at once, no tabs. Group many fields with
  [Fieldset](../frontend/src/components/Fieldset.tsx). Use `OptionalFieldset`
  for a group that is often empty: it starts folded.

| Field | For |
|---|---|
| `TextField` | text and numbers |
| `SuggestField` | text with suggestions, any text is allowed |
| `InterfaceField`, `VrfField`, `FirewallGroupField` | names of what exists on the router and in the queue |
| `SelectField` | a fixed set of values, if VyOS accepts no others |
| `ListField` | several values, such as addresses; `check` looks at each |
| `EntriesField` | several entries with a few fields each, such as next hops |
| `SecretField` | passwords and keys; `required` if it can only be replaced |
| `CheckField` | on or off |
| `CheckGroupField` | any number of a few fixed values |
| `FlagSelectField` | flags in the configuration that exclude each other, as one choice |

- Lists are part of the form and are queued with it. Everything can be
  entered in one go, also for a new entry.
- In `EntriesField`, the name or number of an existing entry stays
  `disabled` (`isNew`). For numbered entries, `blank` returns the next
  free number.
- Put new suggestions into a hook like
  [useVrfNames.ts](../frontend/src/hooks/useVrfNames.ts).
- `data-autofocus` marks the first field of a drawer. Leave it out with
  `undefined`: `false` counts as set.

**Options that the router lacks**

Versions of VyOS differ in their options. A form only shows those of this router
([example](../frontend/src/pages/service/NtpPage.tsx)), and no text says that a
version lacks one.

- `SettingsForm`, `EntryDrawer` and `InterfaceForm` find out themselves where each
  field is written, from the tables that `toOps` passes to `fieldOps` and
  `entryOps`. For a `FormDrawer` with a state of its own, write
  `const { ops, hasField } = useOps(() => toOps(...), (clean) => setValues((v) => clean(v, entry)))`.
  The second part takes back what is in hidden fields if the options of the router
  arrive while the form is open.
- Take the props of a field from `fieldOf(form)`, with the whole `form` or at least
  its `hasField`. A field without an option gets `hidden` and renders nothing. For
  an object or an entry inside of the form, use `fieldOf` with that as `values`.
- For anything else, such as a list or a field of Mantine, use
  `hasField(values, 'key')`. A component of your own has to pass `hidden` on.
- `hasField` says yes if it doesn't find the field in a table. If `toOps` writes it
  in another way, ask for the path: `useRouterOptions().has([...base, 'mtu'])`.
  Any word is right for the name of a list entry.
- `Fieldset`, `OptionalFieldset` and the `OptionGroup`s disappear if all fields in
  their JSX are `hidden`. So pass `hidden` instead of leaving a field out with
  `&&`. If the fields are in a component of their own, put the group into it too.
- If a version lacks everything on a page, add the page to `OPTIONS` in
  [switchedPages.ts](../frontend/src/lib/switchedPages.ts). It is then gone from the
  menus, lists, tabs and the search, and its address shows "Page not found". Ask
  `usePageExists` before you link to it from another page. Search words for a single
  option belong into `WORDS_OF_OPTIONS` in
  [searchPages.ts](../frontend/src/lib/searchPages.ts).
- Test it with `routerHas([...])` from `testUtils.tsx`. Without it, tests see all
  fields.

**Wording**

- Buttons: "Add rule", "Queue changes", "Cancel". Titles: "Add source NAT
  rule", "Edit source NAT rule 10".
- Empty list: "No source NAT rules yet."
- Explain only what the label doesn't say, in one or two short sentences:
  in `hint` for a field, in the `help` of the area or section for the
  rest. No paragraphs on the page, except for warnings about lockout, data
  loss and security: those stay visible. Use your own words, not VyOS's
  help texts.
- Errors say what to do: "Enter a name."

**Checks**

- Checks are in [fieldChecks.ts](../frontend/src/lib/fieldChecks.ts) and
  [ruleNumbers.ts](../frontend/src/lib/ruleNumbers.ts). Pass the result as
  `error`, so it shows while typing. Show that a field is missing only
  after `submitted`.
- Reject only what VyOS certainly rejects. Look it up in vyos-1x: the
  validators in `interface-definitions/` and `verify()` in
  `src/conf_mode/`. If in doubt, let VyOS decide at the commit.
- A rule may use options that the form doesn't know. It must stay
  editable, and its other options must stay as they are.

**Queue and markers**

- [useQueuedConfig](../frontend/src/hooks/useQueuedConfig.ts) fetches a
  part of the configuration and applies the queue: `rows` reads a list and
  `node` a single node. The page then shows the state after the commit,
  with markers, and forms continue from what is already queued. A node also
  has its state on the router in `committed`.
- `useServiceConfig` returns every service like that.
  Lists below a service come from their `rows`, in the page.
- Anything that warns about the router's current state, like
  [useConfigWarnings.ts](../frontend/src/hooks/useConfigWarnings.ts), reads
  `committed`. Otherwise the warning is gone before the commit.
- `fieldOps` and `entryOps` in
  [configOps.ts](../frontend/src/lib/configOps.ts) compare two states of a
  form and return only the differences. `readFields` reads the values from
  the same table of paths
  ([example](../frontend/src/lib/haConntrackSyncForm.ts)).
- VyOS answers for an empty node as if there was none. If it means
  something, like a running OSPF without settings, fetch its parent.
- VyOS keeps a node when its last value is deleted. Find out what it does
  with the empty node: often it is rejected, or it means something else. If
  so, name it in `nodes` of `fieldOps`. Deleting the last entry can leave a
  service running without any, see the Console server page.
- `queueChanges` queues the ops of one user action. Its summary is what
  the commit bar shows: "source NAT rule 10: LAN to WAN".

**Tests**

- Test the ops as plain functions, and the page through its roles and
  labels: list, add, edit, delete, errors
  ([example](../frontend/src/pages/policy/LocalRoutePage.test.tsx)). Fields
  with suggestions, several values or a selection have the role
  `combobox`, a `SecretField` has none: use `getByLabelText`. Enter text
  with `fill` from `testUtils.tsx`; typing key by key is slow in a big
  form.
- Test creating, changing and deleting against a real router
  ([example](../e2e/tests/specs/service-mdns.spec.ts)), with the functions
  in [helpers.ts](../e2e/tests/specs/helpers.ts) for tables, drawers and
  settings forms. Put several changes into one commit: the app allows 50
  commits in 5 minutes, and all specs share them.
- Update the lists of covered and tested options, see
  [Parity with VyOS versions](../e2e/README.md#parity-with-vyos-versions).
- Look at the page with the demo router in light, dark and at phone width.
  Add example data in `backend/cmd/mock-vyos/main.go`.

## Testing

```sh
make test          # backend + frontend
make test-backend  # go test ./... (backend/)
make test-frontend # vitest run (frontend/)
```

- **Backend**: standard `go test`, using `backend/internal/testutil`'s
  fake VyOS REST server (modeled on vyos-1x's actual request models, not
  just its docs — see [architecture.md](architecture.md)) rather than
  mocks of our own client. Includes real HTTP integration tests via
  `httptest` exercising the full `Server.Routes()` handler, cookies and
  all.
- **Frontend**: Vitest + React Testing Library + MSW, mocking the backend
  API at the HTTP layer rather than mocking React Query/fetch internals,
  so tests exercise the real request/response contract.

## Linting

```sh
make lint          # backend + frontend
```

- Backend: `golangci-lint run ./...` (config: none needed, defaults are
  used deliberately to keep the bar simple and consistent).
- Frontend: `oxlint` (config: `frontend/.oxlintrc.json`).
- GitHub Actions workflows: `actionlint .github/workflows/*.yml` (part of
  the flake; not currently wired into `make lint`, run it directly).

## Keeping the masking source in sync

`shared/sensitive-fields.json` is the single source of truth for which
config leaf names are treated as secrets. The backend embeds its own
copy at `backend/internal/mask/sensitive-fields.json` (since Go's
`go:embed` can't reach outside its module root) — after editing the
shared file, copy it over:

```sh
cp shared/sensitive-fields.json backend/internal/mask/sensitive-fields.json
```

`TestSensitiveFieldsListMatchesSharedSource` (backend) and CI's explicit
`diff` step both fail the build if these drift apart. The frontend
imports the shared file directly (via a Vite/tsconfig path alias), so
there's nothing to keep in sync on that side.

## Building the container image

```sh
make docker
# or directly:
docker buildx build -f deploy/Dockerfile -t vyos-client:local .
```

The Dockerfile is a 3-stage build (Node → Go → distroless); see
[architecture.md](architecture.md) for why the final image is
`gcr.io/distroless/static-debian12:nonroot` and how the container
healthcheck works without a shell.
