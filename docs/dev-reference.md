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
    ├── test/unit/ ← Vitest unit tests: core/, shell-common/, builtins/, bindings/ as in src/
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
| `test/unit/shell-common/` | the controllers of the headless shell core, importing core, shell-common and lib |
| `test/unit/bindings/` | the framework bindings: React through `react-dom/server`, Vue in effect scopes and a `createRenderer` over plain objects, Svelte through the store contract, Solid's browser build under `createRoot` (a Vitest alias), Lit's reactive controllers on a plain `ReactiveControllerHost` |

### Sample workspaces

`npm run gen:workspace [-- --profile …]` writes `chlorofil.workspace` export files to the
gitignored `test/e2e/out/workspaces/`: profiles `showcase` (about 190 cards), `scale` (`--cards`,
default 2000) and `skewed` (extreme shapes). Load one with `?workspace=<name>`.

## Dev-build URL parameters

Read by `src/devParams.ts` on the host pages `/` and `/test/e2e/fixtures/host/elements.html`, in dev
builds only.

| Parameter | Effect |
| --- | --- |
| `?reset` | clears every `chlorofil:*` localStorage key before boot |
| `?workspace=<name>` | replaces the stored workspace with `test/e2e/out/workspaces/<name>.json` |
| `?maxLoaded=<n>` | the mount option `maxLoaded` (default 5 loaded workspaces) |
| `?rootTypes=<type>,<type>` | the mount option `rootTypes` (decision 298), e.g. `?rootTypes=container,note` |
| `?flags=<name>,<name>` | feature flags (`core/flags.ts`), e.g. `external.webmcp,iframe.appTools` |
| `?chrome=<name>,-<name>` | `ShellChrome` switches on, or off with `-`, e.g. `?chrome=cardIdLine,-crumbTrail` |
| `?motion=<n>` | the motion scale (`--chlorofil-motion-scale`) |
| `?tiles=<json>` | the mount option `tiles`, e.g. `?tiles={"packing":"dense","maxCols":4}` |
| `?confirm=<json>` | the mount option `confirm`, e.g. `?confirm={"allow":[{"caller":"external","tools":"*"}]}` |
| `?webmcpTools=<origin>,<origin>` | the mount option `webmcpTools` with those `fromOrigins` (decision 308) |
| `?strings=<json>` | the mount option `strings`, e.g. `?strings={"typeNames":{"note":"Memo"}}` |
| `?locale=<bcp47>` | the mount option `locale` |
| `?dock=bottom`, `?dock=<json>` | the mount option `dock` |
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

The fake (`contract/fake/server.mjs`) serves two tenants, `acme` and `globex`, each with admin
`admin` (decisions 311, 312); `--tenants acme=a:admin+b,globex=c` sets their members (role
`member` unless named). A user in no tenant joins `acme` as `member` on the first request.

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
| `ONLY=<id>,…` | only these checks; ids that several suites of a family share carry the suite's tag, e.g. `ONLY="SHARE E3"` in `backend-share-criteria`; ids that match no check fail the run |
| `E2E_JOBS=<n>` | suites run at a time (default 2 locally, 1 on CI; CI sets 3); the timing and packaging suites then run alone (`SERIAL` in suites.mjs) |
| `E2E_SUITES=shell-suites` | only the shell-generic suites |
| `E2E_SHARD=<i>/<n>` | one part of an n-way split (CI) |
| `E2E_SHELL=<name>,…` | the shell host pages the shell-generic suites run on; unset, each suite keeps its own hosts |
| `E2E_RECORD=0` / `1` | recording off, or on in CI |
| `E2E_KEEP_RUNS=<n>` | recorded runs kept (default 5) |
| `DEBUG=1` | verbose output of a suite |
| `ASSISTANT_LIVE=1` | adds the live check L1 to `assistant-dock-criteria`; it calls a model provider |

**Suites.** Named by feature (`shell-basics-criteria`, `backend-http-criteria`, …) and listed in
`SUITES` in `test/e2e/suites.mjs`, whose header table "Suites by feature" maps each to what it
covers and to its plan phase. `node scripts/e2e-ids.mjs [suite …]` lists every check id per suite (a
static scan). A new suite is `test/e2e/<feature>-criteria.mjs`, added to `SUITES`; fixtures go in
`test/e2e/fixtures/`.

**Shell hosts.** Host pages are registered by name in `test/e2e/hosts.mjs` (name → page path, page
file, mount entry; [10-shell-conformance §1](../specs/spec/10-shell-conformance.md)): `react`,
`wc`, `vue`, `svelte`, `solid`, `lit`, and the wrapper demo pages `wc-react`, `wc-vue`, `wc-svelte`,
`wc-solid`, `wc-lit`. An unregistered name in `E2E_SHELL` fails the run before any suite starts. A
suite opens `BASE_URL + hostPage("<name>")`, and a new shell's host page is one entry there.

- The shell-generic suites are `SHELL_SUITES` in suites.mjs; `E2E_SUITES=shell-suites` runs all
  of them. The "Shell-generic" list in its header names them and the suites left on fixed hosts.
- A suite with checks in both shells loops over `shellHosts()` (default `react` and `wc`). Checks
  written for `wc` run only when `wc` is named; the React ones run on every other named host.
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

[09-architecture](../specs/spec/09-architecture.md) defines the layers;
[architecture-patterns](architecture-patterns.md) explains the patterns and where they stop. In
`chlorofil-os/src/`, each layer imports only from ones above it in this list (ESLint
`no-restricted-imports` enforces the boundaries):

- `core/` — framework-free TypeScript, no dependencies:
  - state: model, reducer (`workspace.ts`) with tree edits (`tree.ts`), refusal rules (`rules.ts`)
    and titles (`naming.ts`); store, selectors, per-card memo maps (`lastValues.ts`), audit and undo
  - cards: card-type registry, view contract, `ctx` builder (`context.ts`), path context, plugin API
    and the iframe app type (`pluginApi.ts`, `iframeCardType.ts`)
  - reads: read provision and query (`query.ts`), search, links, references and backlinks
    (`refs.ts`), function references (`functions.ts`), private data paths (`privatePaths.ts`)
  - bins (`trash.ts`: the trash and archive bins), blobs a card holds and the purge's orphans
    (`blobs.ts`), CSV (`csv.ts`), export / import
  - command registry (`commands.ts`, `resources.ts`, `tools/*` by group: workspace, card, nav,
    trash, history, search, query (with CSV / JSON export), template, wake), file results
    (`toolResults.ts`), refusal codes (`refusal.ts`)
  - `core/sync/`: the sync engine (flatten, 3-way merge, outbox, order keys, cache records)
  - `core/assistant/`: the turn loop, model provider interface and the app inbox (`appInbox.ts`:
    iframe app messages forwarded to the assistant)
  - `core/browser/`: the only DOM code (history, keys, storage, inbound / outbound events, theme,
    panel, HTTP storage and sync transport, the sync cache in IndexedDB (`cacheDb.ts`), L5 blobs
    (`blobs.ts`), share client, app bridge, downloads and file pickers (`download.ts`), runtime
    config, wake timer (`wake.ts`))
- `shell-common/` — framework-free shell rules every shell shares:
  - the controller interface of the headless shell core (`controller.ts`: `ShellContext`,
    `Controller` with subscribe / snapshot / start, `createController`, `follow`, `callUi`) and the
    feature controllers on it (`panelController.ts`, `dockController.ts`, `stageController.ts`,
    `switcherController.ts`, `menuController.ts`, `cardActionsController.ts`,
    `shellToolsController.ts`, `dialogController.ts`, `toastController.ts`, `inboxController.ts`,
    `announceController.ts`, `selectionController.ts`, `keyController.ts`, `dragController.ts`,
    `tileResizeController.ts`)
  - wording and chrome options (`strings.ts`), live-region wording (`announce.ts`), worded views,
    shared class sets (`classes.ts`), the SVG sanitiser
  - which controls show and the toolbar / Plus models (`controls.ts`), stage focus, boot (store,
    registry, tools, seed: `boot.ts`), the view-mount loop
  - the shell-only tools (`tools/`: ui, open, panel, pin, pref, notice, selection, share, transfer,
    template, Markdown export, files: `ui.file.add` and file-result downloads)
  - layouts (`layouts.ts`: items, groups, columns, lanes, month grid, timeline, cell and drop
    calls; `tabsLayout.ts`, `canvas.ts`), selection and bulk items (`selection.ts`), runtime-field
    forms (`fields.ts`), type entries and badges (`typeEntries.ts`), inline reference tiles
    (`inlineTile.ts`)
  - toasts (`toasts.ts`), the shortcut card's rows (`shortcuts.ts`), the activity card's feed
    (`activity.ts`), card history rows and restore (`history.ts`)
  - models: tree, breadcrumb, icon folding, menu items, the card menu, picker, settings, share,
    delete / import dialog, recommended action, reveal, confirmation and switcher
  - motion: overlay entry, exit and anchoring (`overlays.ts`), the zoom view transition
    (`zoomTransition.ts`), card moves and tile exits (`cardMotion.ts`), inert copies
    (`inertCopy.ts`), the motion scale (`motion.ts`)
  - card drag and drop (`cardDrag.ts`, `dragController.ts`, `drop.ts`), the cancelled-drag snap-back
    (`dragReturn.ts`), the reorder line (`reorderLine.ts`), the debug modes' overlay
    (`debugOverlay.ts`)
- `builtins/` — the framework-free built-in card types: views as vanilla DOM on the
  view contract, worded by `ShellStrings`, inline icons (`icons.ts`), mounted by all shells and
  shipped by `@chlorofil-os/elements`; imports only `core`, `shell-common` and `lib`, no React
  (ESLint). All fourteen: `container` and `note` (`types.ts`, with the layout picker
  `layoutSettings.ts`), `link`, `trash` (archive bins too; `binList.ts`), `templates`,
  `assistant`, `app`, `query`, `file`, `activity`, `shortcuts`, `approvals`, `debug`, `dock`, and
  `a2ui` (flag `assistant.a2ui`); `index.ts` exports them with `registerBuiltInCardTypes` /
  `registerA2uiType`, `register.ts` has `registerTypesFor`, which every shell mount calls;
  `hostApi.ts` is what each native shell package exports for a host besides its mount. Other
  cards' icons are drawn by the shell (`ctx.mountIcon`).
- `bindings/<fw>.ts`, `adapters/<fw>.ts` (React, Vue, Svelte, Solid, Lit) — store → framework
  values; framework component → `CardView`.
- `components/` — React building blocks: `ui/` primitives, `card/` (thumbnail, icon, toolbar,
  inline tile), `host/` (`CardViewHost`, the fallback views), `layout/` (the layouts and bulk
  bar), the runtime-field form, menu, picker, tree.
- The dev `probe`, the `demo/` counters (one per non-React framework) and the sample plugin
  `tally.ts` are e2e fixtures in `chlorofil-os/test/e2e/fixtures/host/`, registered by the host pages;
  the Web Components host page loads no React (icons from `shell-common/shellIcons.ts`,
  generated by `scripts/gen-host-icons.mjs` and shipped as the native shell packages' `./icons`).
- `shell/` — the reference React shell: `Shell.tsx` (it starts the shell model's controllers),
  layouts, stage, panel, switcher, dialogs (the History dialog in `HistoryDialog.tsx`).
- `elements/` — the Web Components shell (`<chlorofil-workspace>`, `<chlorofil-card>`):
  vanilla DOM on `core`, `shell-common` and `builtins`, no React (DOM helpers `h`, `iconElement`,
  `iconButton` in `shell-common/dom.ts`; layouts in `layout.ts`, field forms in `fields.ts`); its
  host page is `test/e2e/fixtures/host/elements.html` (dev server only). `workspace.ts` starts the shell
  model and places the parts; `shellPage.ts` is its page through the shadow roots.
- `wrappers/` — the native wrappers: `<chlorofil-workspace>` as a React (`react.ts`), Vue
  (`vue.ts`), Svelte (`ChlorofilWorkspace.svelte`, typed by `svelte.ts`) and Solid (`solid.ts`)
  `<ChlorofilWorkspace>` and the Lit element `<chlorofil-lit-workspace>` (`lit.ts`), on the
  framework-free `workspace.ts`; shipped in each framework's package, importing
  `@chlorofil-os/elements`. Demo pages `test/e2e/fixtures/host/wrappers/<framework>.html` (host names
  `wc-<framework>`).
- `shells/vue/` — the native Vue shell: `.vue` components
  on the shell-common controllers through `bindings/vue.ts`, their logic in typed `.ts` modules
  beside them (`shell.ts` the shell model, `stage.ts`, `tiles.ts`, `views.ts`, `panel.ts`,
  `menu.ts` menus and menu buttons, `toolbar.ts` the card toolbar, Plus and card-menu entry points,
  `workspaceMenu.ts`, `crumbs.ts` the breadcrumb,
  `dialogs.ts` the dialogs drawn by `Dialogs.vue`, `dock.ts` the dock drawn by `DockedCard.vue` and the placeholder
  tile, `layouts.ts` the layouts' selection, drop targets and table sort for
  `CardLayout.vue`, `drag.ts` card drag and drop on the drag controller for tiles, icon cells,
  the stage and dock bodies and crumbs, with `ReorderLine.vue` and `TrashDropOverlay.vue`,
  `notices.ts` the toast stack, bell and inbox of `ToastStack.vue`, `InboxButton.vue` and
  `InboxDialog.vue`; `Workspace.vue` starts the model's controllers);
  `mountChlorofilVue` (`mount.ts`, in `@chlorofil-os/vue`); host page `test/e2e/fixtures/host/vue.html`.
  What needs no framework is shared in `shell-common/`: the shell model every shell renders from
  (`shellModel.ts`), its page in the document (`documentPage.ts`, for React and the native shells) and
  with a render flush (`nativeShell.ts`, the native shells), menu entries (`menuEntries.ts`,
  `workspaceMenuEntries.ts`), switcher rows
  (`switcherView.ts`), and the controllers of the card picker, Share, Manage workspaces, History,
  field rows and Notification settings (`pickerController.ts`, `shareController.ts`,
  `manageWorkspacesController.ts`, `historyController.ts`, `fieldRowController.ts`,
  `notificationSettingsController.ts`, `channelsController.ts`), and the DOM wiring: the view host
  (`viewHost.ts`), the panel and its tree (`panelPage.ts`, `navTree.ts`), menus (`menuSession.ts`,
  `contextMenu.ts`), the tab strip (`tabStrip.ts`), layouts (`layoutEvents.ts`, `tableCells.ts`,
  `childIcons.ts`, `keptGrid.ts`) and stage parts (`stageMoves.ts`, `crumbRow.ts`, `dockResize.ts`).
- `shells/svelte/` — the native Svelte shell: the Vue
  shell's parts as Svelte 5 runes components on the shell-common controllers through
  `bindings/svelte.ts`, their logic in typed `.svelte.ts` modules of the same names
  (`reactive.svelte.ts` the store and change reads, `stage`, `tiles`, `views`, `panel`, `menu`,
  `toolbar`, `workspaceMenu`, `crumbs`, `dialogs`, `dock`,
  `layouts`, `drag`, `notices`, `banners`, `motion`, `inlineTile`), `shell.ts` the
  shared shell model with Svelte's `tick`, `dom.ts` the `portal` attachment and style text;
  `mountChlorofilSvelte` (`mount.ts`, in `@chlorofil-os/svelte`); host page
  `test/e2e/fixtures/host/svelte.html`. `svelte.config.js` (app root) filters two warning families in
  it.
- `shells/solid/` — the native Solid shell: the same parts
  as Solid `.tsx` components (compiled by `vite-plugin-solid` alone) on the shell-common
  controllers through `bindings/solid.ts`, their logic in plain `.ts` modules of the same names
  (`reactive.ts` the accessors and `watch`, `stage`, `tiles`, `views`, `panel`, `menu`, `toolbar`,
  `workspaceMenu`, `crumbs`, `dialogs`, `dock`, `layouts`,
  `drag`, `notices`, `banners`, `motion`, `inlineTile`), `shell.ts` the shared shell
  model, `dom.tsx` `MovedInto`, `Keyed`, `KeyedFor` and style text; `mountChlorofilSolid`
  (`mount.ts`, in `@chlorofil-os/solid`); host page `test/e2e/fixtures/host/solid.html`.
- `shells/lit/` — the native Lit shell: Lit components
  (`LitStage`, `LitDock`, `LitPanel`, etc.) and plain template functions on the shell-common controllers
  through `bindings/lit.ts`; `mountChlorofilLit` in `@chlorofil-os/lit`; host page `test/e2e/fixtures/host/lit.html`.
- `state/` — `WorkspaceProvider` (the boot, the shell model on React's page, the bindings' context),
  `shellModel.ts` (what the layout body reads of the shell).
- `mount.tsx` — `mountChlorofil`, the public mount, on the shared mount runtime
  (`shell-common/mountRuntime.ts`); `main.tsx` — the dev and e2e host entry of `index.html` (not a
  product, in no package).

## Path alias

`@/*` maps to `chlorofil-os/src/*`: `paths` in [tsconfig.app.json](../chlorofil-os/tsconfig.app.json)
for `tsc`; Vite, Vitest and the core-lib build set the same alias in their own configs.
