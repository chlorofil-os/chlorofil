# Dev reference

The rules for a change are in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Repository layout

```text
chlorofil/
├── contract/      ← OpenAPI + AsyncAPI backend contract, contract fake, dev assistant backend
├── specs/         ← spec/ (00-overview … 10-shell-conformance), plan/ (README, decisions),
│                    design system, app requirements
├── docs/          ← plugin API, architecture patterns, getting started, walkthrough, checklists
└── chlorofil-os/   ← Vite + React + TypeScript + Tailwind app
    ├── src/       ← framework (module map below); src/main.tsx the dev and e2e host (index.html)
    ├── test/unit/ ← Vitest unit tests, in the folders of src/
    ├── test/e2e/  ← browser suites; fixtures/host/ the host pages' fixture types and pages
    ├── scripts/   ← build, size, contract, bench and workspace-generator scripts
    └── packages/  ← npm workspaces: @chlorofil-os/{core,react,elements,vue,svelte,solid,lit}
```

## Commands

Run from [chlorofil-os/](../chlorofil-os/).

| Command | What |
| --- | --- |
| `npm install` | install dependencies (first time) |
| `npm run dev` | Vite dev server on `127.0.0.1:9000` (`CHLOROFIL_DEV_HOST` binds another address) |
| `npm run build` | `tsc -b`, then the production build |
| `npm run preview` | serve the production build locally |
| `npm run lint` | ESLint over the whole tree |
| `npm run format` | Prettier rewrite of `src/`, `test/`, `scripts/`; `format:check` only checks |
| `npm run check` | everything a pull request must pass, below; no browser, no network |
| `npm run test:unit` | Vitest unit tests, below |
| `npm run test:e2e [-- suite …]` | the browser suites, [below](#browser-suites) |
| `npm run build:packages` | library builds of `@chlorofil-os/*` from `src/` into `packages/<name>/dist` |
| `npm run size` | gzip sizes of the core package, the main chunk and the per-framework runtime chunks; reports only |
| `npm run bench:core` | core benchmark; not in `check` |
| `npm run gen:workspace [-- --profile …]` | sample workspaces, below |
| `npm run contract:*` | the contract toolchain, [below](#contract) |

### check

`npm run check` runs, in order: the path-case check, `lint`, `format:check`, `build` (`tsc -b`
over the app, the configs and the unit tests, then the Vite build), `test:unit`, the comment
audit (`scripts/comment-audit.mjs`), `build:packages`, the packaging check
(`scripts/package-frameworks.mjs`: each package imports only its own framework, `core` and
`elements` none), the size budgets (`scripts/size-budget.mjs`: gzip of each shell package's
`dist` against its budget) and `contract:check`.

### Unit tests

Vitest in the Node environment, `vitest.config.ts`, no framework plugins, no DOM; type-checked by
`tsconfig.test.json`.

| Directory | Covers |
| --- | --- |
| `test/unit/core/` | `src/core`; card types and states are built through the public core APIs (`test/unit/core/fixtures.ts`) |
| `test/unit/builtins/`, `test/unit/shell/`, `test/unit/elements/` | what the built-in card types, the React shell and the Web Components shell compute without a DOM |
| `test/unit/shell-common/` | the controllers of the headless shell core, importing core, shell-common and lib |
| `test/unit/bindings/` | the framework bindings: React through `react-dom/server`, Vue in effect scopes and a `createRenderer` over plain objects, Svelte through the store contract, Solid's browser build under `createRoot` (a Vitest alias), Lit's reactive controllers on a plain `ReactiveControllerHost` |

### Sample workspaces

`npm run gen:workspace [-- --profile …]` writes `chlorofil.workspace` export files to the
gitignored `test/e2e/out/workspaces/`: profiles `showcase` (about 190 cards), `scale` (`--cards`,
default 2000) and `skewed` (extreme shapes). Load one with `?workspace=<name>`.

## Dev-build URL parameters

Read by `src/devParams.ts` on every host page
([10-shell-conformance §1](../specs/spec/10-shell-conformance.md#1-shells-and-host-pages)), in dev
builds only.

| Parameter | Effect |
| --- | --- |
| `?reset` | clears every `chlorofil:*` localStorage key before boot |
| `?workspace=<name>` | replaces the stored workspace with `test/e2e/out/workspaces/<name>.json` |
| `?maxLoaded=<n>` | the mount option `maxLoaded` (default 5 loaded workspaces) |
| `?rootTypes=<type>,<type>` | the mount option `rootTypes` (decision 298), e.g. `?rootTypes=container,note` |
| `?flags=<name>,<name>` | feature flags (`core/flags.ts`), e.g. `external.webmcp,iframe.appTools` |
| `?chrome=<name>,-<name>` | `ShellChrome` switches on, or off with `-`, e.g. `?chrome=cardIdLine,-crumbTrail,-recent` |
| `?transfer=<json>` | the mount option `transfer`, e.g. `?transfer={"import":false}` |
| `?manages=false` | the local directory with `manages()` false: a read-only directory (decision 324) |
| `?builtInTypes=<type>,<type>` | `builtInTypes: false` with only those built-in types registered, e.g. `?builtInTypes=container,note,link` (decision 323) |
| `?motion=<n>` | the motion scale (`--chlorofil-motion-scale`) |
| `?tiles=<json>` | the mount option `tiles`, e.g. `?tiles={"packing":"dense","maxCols":4}` |
| `?confirm=<json>` | the mount option `confirm`, e.g. `?confirm={"allow":[{"caller":"external","tools":"*"}]}` |
| `?webmcpTools=<origin>,<origin>` | the mount option `webmcpTools` with those `fromOrigins` (decision 308) |
| `?strings=<json>` | the mount option `strings`, e.g. `?strings={"typeNames":{"note":"Memo"}}` |
| `?locale=<bcp47>` | the mount option `locale` |
| `?dock=bottom`, `?dock=<json>` | the mount option `dock`, e.g. `?dock={"placeholder":false}` |
| `?assistant=dev` | on `/` only: the dev assistant backend, [below](#assistant-against-a-real-model) |

## Packages

`npm run build:packages` builds the seven packages. A `v*` tag publishes them to npm
([release-checklist.md](release-checklist.md)).

## Contract

| Command | What |
| --- | --- |
| `npm run contract:types` | regenerates `src/core/contract/openapi.ts` from `contract/openapi.yaml`; never edit the generated file |
| `npm run contract:lint` | Redocly and the AsyncAPI parser |
| `npm run contract:check` | lint, and fail on generated-type drift; part of `check` |
| `npm run contract:fuzz` | Schemathesis against the contract fake, in its Docker image; `FUZZ_RUNNER=uvx` runs it with uv instead. Extra arguments go to `schemathesis run` |

The fake's levels, features and tenants: [contract/README.md](../contract/README.md).

## Browser suites

Plain Node modules in `test/e2e/` on the Playwright library (`npx playwright install chromium`
once), run by Vitest (`vitest.config.e2e.mjs`, decision 266). Its global setup
(`test/e2e/setup.mjs`) builds what the suites serve from disk, starts its own dev server on a
free port and passes `BASE_URL`. Each suite runs in a process and a browser of its own, and every
check it records is reported as one test.

```sh
npm run test:e2e                                  # every suite
npm run test:e2e -- backend-http-criteria         # one suite
ONLY="C1,W2" npm run test:e2e -- files-blobs-criteria
npm run test:e2e:fast                             # the same without recording
```

| Variable | Effect |
| --- | --- |
| `ONLY=<id>,…` | only these checks; ids that match no check fail the run |
| `E2E_JOBS=<n>` | suites run at a time (default 2 locally, 1 on CI; CI sets 3); the timing and packaging suites then run alone (`SERIAL` in suites.mjs) |
| `E2E_SUITES=shell-suites` | only the shell-generic suites |
| `E2E_SHARD=<i>/<n>` | one part of an n-way split (CI) |
| `E2E_SHELL=<name>,…` | the shell host pages the shell-generic suites run on; unset, each suite keeps its own hosts |
| `E2E_RECORD=0` / `1` | recording off, or on in CI |
| `E2E_KEEP_RUNS=<n>` | recorded runs kept (default 5) |
| `DEBUG=1` | verbose output of a suite |
| `ASSISTANT_LIVE=1` | adds the live check L1 to `assistant-dock-criteria`; it calls a model provider |

**Suites.** Named by feature (`shell-basics-criteria`, `backend-http-criteria`, …) and listed in
`SUITES` in `test/e2e/suites.mjs`. `node scripts/e2e-ids.mjs [suite …]` lists every check id per
suite (a static scan). A new suite is `test/e2e/<feature>-criteria.mjs`, added to `SUITES`; fixtures
go in `test/e2e/fixtures/`.

**Shared parts.** A suite takes `run` and `block` from `createReporter` and opens pages with
`openStage` (lib.mjs); every page has `window.__e2e` (registry, store, queries through shadow roots).
`seed.mjs` builds workspaces, `fake.mjs` runs the contract fake, `drag.mjs` makes synthetic drags.

**Shell hosts.** Host pages are registered by name in `test/e2e/hosts.mjs` (name → page path, page
file, mount entry; [10-shell-conformance §1](../specs/spec/10-shell-conformance.md)): `react`,
`wc`, `vue`, `svelte`, `solid`, `lit`, and the wrapper demo pages `wc-react`, `wc-vue`, `wc-svelte`,
`wc-solid`, `wc-lit`. An unregistered name in `E2E_SHELL` fails the run before any suite starts. A
suite opens `hostPage("<name>")` (`openStage({ hash })`), and a new shell's host page is one entry there.

- The shell-generic suites are `SHELL_SUITES` in suites.mjs; `E2E_SUITES=shell-suites` runs all
  of them.
- A suite with checks in both shells loops over `shellHosts()` (default `react` and `wc`; on CI
  `react`, as the `wc` jobs run it too). Checks written for `wc` run only when `wc` is named; the
  React ones run on every other named host.
- A React-only suite calls `await suiteShell()` from lib.mjs (default `react`; a run naming
  several hosts has one Vitest project per host) and opens `appUrl(hash)`, which `openStage` uses too.
  With `E2E_SHELL=wc` it reaches the shadow roots and `window.__chlorofil` through `wcBridge.mjs`.
- Checks on a production build of the React app (the layout variants, the `backend-dev` build,
  the Rose theme build) stay on it.

**Output.** Logs, screenshots and builds go to the gitignored `test/e2e/out/`. Local runs record
(`test/e2e/record.mjs`): video of every browser context (joined per suite with the system `ffmpeg`
when present), final screenshots and each suite's own screenshots, in
`test/e2e/out/runs/<timestamp>/<suite>/`, linked from that run's `index.html`.

## Assistant against a real model

Dev only. With `ANTHROPIC_API_KEY` set (or `OPENAI_API_KEY` and `ASSISTANT_MODEL`), run
`node ../contract/dev/assistant.mjs` and open the app with `?assistant=dev`. In Compose:
`docker compose --profile dev-assistant up -d assistant-dev`. Providers and options:
[contract/README.md](../contract/README.md#assistant-dev-backend).

## Compose

| Service | Profile | What |
| --- | --- | --- |
| `web` | default | the Vite dev server; runs `npm ci` when the lockfile is newer; `restart: unless-stopped` |
| `e2e` | `e2e` | the Playwright image: `docker compose run --rm e2e` runs the suites, `… e2e npm run check` the check |
| `assistant-dev` | `dev-assistant` | the dev assistant backend |

Host ports are published on loopback only: 127.0.0.1:9000 (`web`) and 127.0.0.1:4013
(`assistant-dev`). Base images are pinned by digest (`image:tag@sha256:…`). Pass
`UID=$(id -u) GID=$(id -g)` when your user is not 1000.

## CI

`.github/workflows/ci.yml` runs sixteen parallel jobs, none waiting on another: `check`,
Schemathesis against the contract fake, the browser suites in four shards (balanced by
`test/e2e/shard.mjs` on the suites' last durations, `E2E_JOBS=3`) and `shell-suites` with `E2E_SHELL`
set to `wc`, `vue`, `svelte`, `solid` and `lit`, two shards each. A failing e2e job uploads
`test/e2e/out/`; a newer push to the same ref cancels a running run. A `v*` tag adds the `publish`
job once the others pass.

## Module map

[09-architecture §1](../specs/spec/09-architecture.md#1-layering) has the layers of
`chlorofil-os/src/`, what each may import (ESLint `no-restricted-imports` enforces it), the core
modules (§1.1), and the shell rules with their controllers and the shell model (§1.2);
[architecture-patterns](architecture-patterns.md) explains the patterns and where they stop. Beyond
that:

- `shell-common/`, shared by the shells without React:
  - the controllers of single dialogs: `pickerController.ts`, `shareController.ts`,
    `manageWorkspacesController.ts`, `historyController.ts`, `fieldRowController.ts`,
    `notificationSettingsController.ts`, `channelsController.ts`
  - the DOM wiring: the view host (`viewHost.ts`), the panel and its tree (`panelPage.ts`,
    `navTree.ts`), menus (`menuSession.ts`, `contextMenu.ts`), the tab strip (`tabStrip.ts`),
    layouts (`layoutEvents.ts`, `tableCells.ts`, `childIcons.ts`, `keptGrid.ts`) and stage parts
    (`stageMoves.ts`, `crumbRow.ts`, `dockResize.ts`); DOM helpers in `dom.ts`
- `builtins/`: `index.ts` exports the types with `registerBuiltInCardTypes` and
  `registerA2uiType`; `register.ts` has `registerTypesFor`, which every shell mount calls;
  `hostApi.ts` is what each native shell package exports for a host besides its mount.
- `components/`: `ui/` primitives, `card/` (thumbnail, icon, toolbar, inline tile), `host/`
  (`CardViewHost`, the fallback views), `layout/` (the layouts and bulk bar), the runtime-field form,
  menu, picker and tree.
- `shells/<fw>/`: components on the shell-common controllers through `bindings/<fw>.ts`. In `vue/`,
  `svelte/` and `solid/` their logic is in typed modules beside them (`.svelte.ts` in Svelte):
  `shell.ts` the shell model with the framework's render flush, `stage`, `tiles`, `views`, `panel`,
  `menu` (menus and menu buttons), `toolbar` (the card toolbar, Plus and the card-menu entry
  points), `workspaceMenu`, `crumbs`, `dialogs`, `dock`, `layouts` (selection, drop targets, table
  sort), `drag`, `notices` (toasts, bell, inbox), `banners`, `motion`, `inlineTile`. Only one shell
  has: Svelte's `reactive.svelte.ts` (store and change reads) and `dom.ts` (the `portal`
  attachment); Solid's `reactive.ts` (accessors, `watch`) and `dom.tsx` (`MovedInto`, `Keyed`,
  `KeyedFor`). `vite-plugin-solid` alone compiles the Solid `.tsx`; `svelte.config.js` filters two
  warning families of the Svelte shell.
- `test/e2e/fixtures/host/`: the host pages and what they register besides the built-in types: the
  dev `probe`, the `demo/` counters (one per non-React framework) and the sample plugin `tally.ts`.
  `page.ts` is what the pages without React share. Their icons are `shell-common/shellIcons.ts`,
  generated by `scripts/gen-host-icons.mjs` and shipped as the native shell packages' `./icons`.

## Path alias

`@/*` maps to `chlorofil-os/src/*`: `paths` in [tsconfig.app.json](../chlorofil-os/tsconfig.app.json)
for `tsc`; Vite and Vitest set the same alias in their own configs.
