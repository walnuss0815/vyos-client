<img src="frontend/public/logo.svg" alt="" width="96">

# VyOS Client

A modern web UI for [VyOS](https://vyos.io), designed to run as a container
on the router itself and manage it entirely through VyOS's own HTTPS REST
API — no separate database, no config file, no server-side state beyond
ephemeral login sessions and in-memory rate-limit bookkeeping. All
configuration lives only in VyOS.

[![CI](https://github.com/walnuss0815/vyos-client/actions/workflows/ci.yml/badge.svg)](https://github.com/walnuss0815/vyos-client/actions/workflows/ci.yml)

![Dashboard](docs/images/dashboard.png)

## Why

VyOS is a powerful router/firewall OS, but its native interfaces are the
CLI and a low-level HTTP API — there's no first-party web UI. VyOS Client
fills that gap with something closer to what you'd expect from a
consumer/prosumer router (EdgeOS, UniFi): a dashboard, a config tree
editor, and dedicated UIs for most major VyOS configuration areas, all
backed by real commit/save semantics and a "safe apply" countdown for
risky changes.

## Features

- **Dashboard** — VyOS version, uptime, CPU, memory and storage, live
  charts, and the state of the interfaces.
- **Pages for most areas** — Interfaces, Protocols, Load Balancing, QoS,
  High Availability, Firewall, NAT, VPN, Policy, PKI, Service, Container and
  System, plus Diagnostics, Logs and an optional read-only Files browser. The
  [tour](docs/get-started.md#5-tour) says what is where.
- **Search** — Ctrl+K finds pages, and rules, interfaces, reservations and
  everything else in the configuration by name, address or description.
- **Config Tree** — the entire running configuration, as an editable tree
  or as `set` commands, for everything without a page of its own.
- **Queued changes** — lists and forms show what is queued as new, changed
  or to be deleted, before you commit it.
- **Commit / Save, matching VyOS's own model** — nothing is sent to VyOS
  until you click Commit; Save (persist to `/config/config.boot`) is a
  separate, independent action, exactly like the CLI. Committed-but-
  unsaved changes stay visible until saved or rolled back, so nothing
  silently gets lost on a reboot.
- **Safe apply** — optional VyOS commit-confirm countdown: if you don't
  confirm, VyOS undoes the change, by default by rebooting into the last
  saved configuration. No custom revert logic — this is a native VyOS
  feature.
- **History and backup** — what each commit has changed, a way back to it, and
  the complete configuration as a file that can be restored.
- **Secret masking** — API keys, PSKs, RADIUS/TACACS+ secrets, and
  similar are masked everywhere config is shown, server-side. Only a backup,
  the download of a certificate and revealing a single value show them, and
  all of them ask for the login password again.
- **Runs on the router** — ships as a small (~17MB), distroless,
  non-root container you deploy with `set container ...`, same as any
  other VyOS container workload.

## Get started

See **[docs/get-started.md](docs/get-started.md)** for the full walkthrough
(enable the API, deploy the container, log in).

### Supported VyOS versions

VyOS **rolling** and **Stream**. The LTS versions 1.4 and 1.5 are **not
supported**. The exact builds that are tested are in
[e2e/vyos-versions.env](e2e/vyos-versions.env).
[docs/vyos-parity.md](docs/vyos-parity.md) shows how many options of each build
have a page, and names those that don't. The app asks the router which options it
has, and hides pages and fields for all others.

### Try it locally without a router

```sh
cp .env.example .env
docker compose up --build
```

This runs VyOS Client alongside a pre-seeded mock VyOS API for local
testing — see [docs/development.md](docs/development.md) for details.

## Documentation

- [Get started](docs/get-started.md)
- [Architecture](docs/architecture.md)
- [Configuration reference](docs/configuration-reference.md)
- [Security](docs/security.md)
- [Development](docs/development.md)
- [Design guide](docs/design-guide.md) for the pages of the app
- [Roadmap](docs/roadmap.md)

See the roadmap for what has a page and what only the Config Tree can edit.

## License

[Apache License 2.0](LICENSE). This is an independent community project,
not affiliated with or endorsed by the VyOS project.
