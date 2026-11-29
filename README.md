# ChloroFilOS

[![CI](https://github.com/chlorofil-os/chlorofil/actions/workflows/ci.yml/badge.svg)](https://github.com/chlorofil-os/chlorofil/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A framework for building card-based apps. Every surface is a card: cards nest to any depth, open
into a full stage, and carry a type that supplies their views, actions and data. People, the
assistant and external agents all change the workspace through one command registry, so every
change is validated, audited and undoable.

The core is framework-free TypeScript with no dependencies. Shells for React, Web Components,
Vue, Svelte, Solid and Lit sit on that core, and card types can be written in any of them.
Domain features such as tasks, projects and due dates belong to the applications built on it
([specs/app-requirements.md](specs/app-requirements.md)).

![A card open on the stage with its child cards as tiles, the breadcrumb above and the navigation panel beside it](docs/images/workspace.png)

The React shell with the sample workspace of `npm run gen:workspace`.

This repository is the framework only.
"OS" means a shell-level workspace OS, not an operating system in the kernel sense.

## Status

0.x: usable, and a minor version may still break the public API ([CHANGELOG.md](CHANGELOG.md)).

- **Core:** the card tree, command registry with audit and undo, card-type registry, facts and
  queries, search, export and import, bins (trash, archives), card history, files.
- **Shells:** React (the reference), Web Components, and native Vue, Svelte, Solid and Lit
  shells on the same core and the same conformance suites
  ([10-shell-conformance](specs/spec/10-shell-conformance.md)). Angular uses the Web Components
  shell.
- **Layouts:** grid with resizable tiles, icons, list, table, board, calendar, timeline; a side
  and a bottom dock.
- **Built-in card types:** container, note, link, filtered view, file, app (sandboxed iframe),
  assistant, templates, trash, activity, keyboard shortcuts.
- **Storage:** `localStorage`, or a backend through the HTTP adapter ([contract/](contract/),
  levels L0–L5: document, tree, sync, stream, share, blobs). The repository ships the contract
  and a test fake, no production backend.
- **Assistant:** the card, the turn loop and the provider interface; the model is the
  application's ([docs/assistant-guide.md](docs/assistant-guide.md)).
- **Packages:** `@chlorofil-os/{core,react,elements,vue,svelte,solid,lit}`, published to GitHub
  Packages from a release tag.

Every decision in force: [specs/plan/decisions.md](specs/plan/decisions.md).

## Use the packages

[docs/getting-started.md](docs/getting-started.md) covers install, mounting, styles and card
types. The packages are on [npm](https://www.npmjs.com/org/chlorofil-os). In short:

```ts
// React shell: npm install @chlorofil-os/core @chlorofil-os/react react react-dom tailwindcss
import { mountChlorofil } from "@chlorofil-os/react";
import "@chlorofil-os/react/theme.css";

const mount = mountChlorofil(document.getElementById("root")!, { layout: { default: "classic" } });
// mount.commands (the command registry once booted), mount.unmount()
```

```ts
// Web Components shell: npm install @chlorofil-os/core @chlorofil-os/elements
import { registerCardType } from "@chlorofil-os/core";
import { defineChlorofilElements } from "@chlorofil-os/elements";
import "@chlorofil-os/elements/theme.css";

registerCardType(containerType); // the root type and the app's types
defineChlorofilElements(); // then <chlorofil-workspace></chlorofil-workspace>
```

The React shell's styles come from the host's Tailwind 3 build with the preset
(`@chlorofil-os/react/tailwind-preset`: `presets: [chlorofilPreset]`, `...chlorofilContent` in
`content`); `theme.css` holds the default tokens. Card types: [docs/plugin-api.md](docs/plugin-api.md).

## Quick start

Docker (dev server inside the `web` container, source bind-mounted):

```sh
docker compose up -d web
docker compose exec web npm install
docker compose exec web npm run dev     # http://localhost:9000
```

Or on the host (Node 24.18+):

```sh
cd chlorofil-os
npm install
npm run dev                             # http://localhost:9000
```

Before a pull request, `npm run check` (lint, types, build, unit tests, package builds, contract
check; no browser) must pass; `npm run test:e2e -- <suite>` runs a browser suite. Every command,
the dev-build URL parameters, the e2e runner, Compose and CI are in
[docs/dev-reference.md](docs/dev-reference.md).

## Layout

```text
chlorofil/
├── chlorofil-os/          the framework
│   ├── src/core/         framework-free core (browser/ holds the only DOM code)
│   ├── src/…             lib, shell-common, builtins, bindings, adapters, components, shell,
│   │                     shells (Vue, Svelte, Solid, Lit), elements, wrappers
│   ├── test/unit/        Vitest unit tests (core, shell-common, bindings)
│   ├── test/e2e/         browser suites (Playwright library, run by Vitest);
│   │                     fixtures/host/ the host pages' fixture card types and pages
│   ├── packages/         npm workspaces of the @chlorofil-os/* packages
│   └── scripts/          packages, size, contract, bench and workspace-generator scripts
├── specs/                spec/ (module-wise), plan/, design system, app requirements
├── docs/                 guides, architecture patterns, plugin API, walkthroughs
├── contract/             backend API contract (OpenAPI, AsyncAPI), contract fake, dev assistant
└── Dockerfile, docker-compose.yml
```

## Docs

Index: [docs/README.md](docs/README.md).

- Using a workspace: [user guide](docs/user-guide.md)
- Building on the packages: [getting started](docs/getting-started.md),
  [card type guide](docs/card-type-guide.md), [plugin API](docs/plugin-api.md),
  [flags and defaults](docs/flags-and-defaults.md)
- Backends and the assistant: [backend guide](docs/backend-guide.md),
  [contract/](contract/README.md), [assistant guide](docs/assistant-guide.md)
- Working on the framework: [dev reference](docs/dev-reference.md),
  [architecture patterns](docs/architecture-patterns.md), [walkthrough](docs/walkthrough.md),
  [CONTRIBUTING.md](CONTRIBUTING.md)
- Specification (normative): [specs/spec/](specs/spec/00-overview.md), one file per module
  (`00-overview` … `10-shell-conformance`); [design system](specs/design-system.md)
- Decisions: [specs/plan/](specs/plan/README.md), [decisions.md](specs/plan/decisions.md)
- For applications: [app requirements](specs/app-requirements.md)
- [CHANGELOG.md](CHANGELOG.md)

## Contributing

Bug reports, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). This
project follows a [Code of Conduct](CODE_OF_CONDUCT.md). Security issues: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Third-party material: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
