# Contributing

Thanks for considering contributing to VyOS Client.

## Getting set up

See [docs/development.md](docs/development.md) for the local development
environment (a Nix flake covers everything), running the app, and the
test/lint commands.

## Before opening a PR

```sh
make lint
make test
make build
```

CI runs the same checks (`.github/workflows/ci.yml`) plus a Docker build
validation and a Trivy vulnerability scan (both the source tree's
dependencies and the built production image); a green CI run is
required to merge.

## Commit messages

Commits on `main` **must** follow [Conventional
Commits](https://www.conventionalcommits.org/) (`feat: ...`, `fix: ...`,
`security: ...`, etc.) - this isn't just a style preference, it directly
drives the automated release process (see below): the commit type decides
the version bump, and its text becomes a line in the published changelog.
A malformed type doesn't break anything, but a commit that should have
been `feat`/`fix`/`security` and wasn't will silently be excluded from
both the version calculation and the changelog.

## Releases

Releases are automated with release-please - see
`release-please-config.json` and `.github/workflows/release.yml`. Nobody
needs to manually bump a version, write release notes, or push a tag:
every push to `main` updates one release PR with the next version
(computed from Conventional Commits since the last release) and its
changelog grouped by category. Merging that PR creates the git tag, the
GitHub Release and the `CHANGELOG.md` entry, and the amd64 container
image is built and pushed to GHCR with that version.

The release PR is opened with the workflow token, so CI waits until you
click **Approve workflows to run** in it, and again after each update of
it. It only changes `CHANGELOG.md`, `.release-please-manifest.json` and
the version of the image in `docs/get-started.md` and in
`host-networking.txt` and `bridge-networking.txt` in
`deploy/container-config-examples/`, and `main` gets CI after the merge.

## Dependency updates

Renovate (`renovate.json`) keeps every dependency ecosystem in this repo
current — npm (`frontend/`, and `e2e/tests/`'s separate project), Go
modules, GitHub Actions, Docker base images and `flake.lock` — grouped into
one PR per update type. Minor/patch/digest updates auto-merge once CI passes;
major updates always get opened as a regular PR for manual review, and so
do all updates of `flake.lock` and `@playwright/test` (it must match the
version in nixpkgs).

## Versions of VyOS Stream

Routers on VyOS Stream can ask `vyos-stream/version.json` on `main` for
updates (see [docs/get-started.md](docs/get-started.md#updates-of-vyos)).
They store its address, so never move the file, and don't edit it by hand:
some versions of VyOS run text from it as root (https://vyos.dev/T8497).

`.github/workflows/vyos-stream.yml` runs `vyos-stream/update.mjs` every day
and opens one pull request if something has changed, or updates the open one.

- It is opened with the workflow token, so its checks wait: click **Approve
  workflows to run** in the pull request, and again after each update of it.
- Before you merge, compare the versions with https://vyos.net/get/stream/.
  The first one is what routers offer as an update.
- If you close it without merging, the next run opens a new one.
- If the job fails, nothing was changed. Its log says what was unexpected,
  such as a new form of the version names. Adapt `vyos-stream/update.mjs` then.

`node --test 'vyos-stream/*.test.mjs' '.github/scripts/*.test.mjs'` runs the
tests, also those of the script that opens the pull request. `e2e.yml` uses the
same script for the [lists of tested options](e2e/README.md#updating-the-lists).

## Guidelines

- **Ground VyOS-specific behavior in source, not just docs.** VyOS's
  public documentation is sometimes imprecise about exact request/response
  shapes (see `docs/architecture.md` for a concrete example: `confirm_time`
  placement). When in doubt, check `vyos-1x`'s actual pydantic models and
  router code.
- **Keep `shared/sensitive-fields.json` as the single source of truth**
  for secret masking. If you add a leaf name, update that file and copy
  it to `backend/internal/mask/sensitive-fields.json` (a test enforces
  they match).
- **No new server-side state.** The project's core design constraint is
  that all durable configuration lives only in VyOS; the backend should
  stay a stateless translation layer (ephemeral sessions and rate-limit
  bookkeeping are the only exceptions, and both are already accounted
  for). If a feature seems to need a database, that's a signal to
  reconsider the design, not to add one.
- **Every page follows the [design guide](docs/design-guide.md).** Read
  it before you build or change a page: it says what goes where, when to
  use a tooltip or visible text, and how tables, forms, warnings and
  states look. If a page needs an exception, add it to the guide in the
  same PR.
- **Every new endpoint/component gets a test.** The existing test suites
  (fake-VyOS-backed Go tests, MSW-backed frontend tests) are the pattern
  to follow — avoid mocking your own code; mock at the HTTP boundary.

## Reporting security issues

Please don't open a public issue for a security vulnerability. See
[docs/security.md](docs/security.md) for the current threat model and
known limitations before reporting — some trade-offs (e.g. no per-user
VyOS audit trail) are documented, deliberate design decisions rather than
bugs.
