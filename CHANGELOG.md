# Changelog

All notable changes to the `@chlorofil-os/*` packages. Format:
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow
[Semantic Versioning](https://semver.org/) with the 0.x rule: until 1.0, a minor bump
(0.1 → 0.2) may break the public API and a patch bump does not. Stored workspace data is not
migrated between 0.x versions.

The public API is `@chlorofil-os/<name>` of each package plus the deep modules named in
`@chlorofil-os/core`'s `exports`; anything else under `dist/` is internal.

## [Unreleased]

## [0.7.1] - 2026-12-26

### Fixed

- **Offline start on a backend** (decision 321): the backend directory, started while the backend
  cannot be reached, lists this device's last active workspace (of the tenant chosen last), else the
  configured `workspaceId`, else fails the boot with Try again, instead of opening a workspace
  without an id. It retries the capabilities (backoff, and on `online`); the first answer reads
  `/me`, applies the scoping and the tenant chosen last, follows the user stream and lists again.
  Leaving tenant `local` shows no "You no longer have access" notice.
- Every re-listing (the `workspace.directory.list` tool, a rename, a delete) drops the loaded
  workspaces it no longer holds and moves an active one off, as the boot listing does.
- A principal read that drops the active tenant opens the directory's tenant before the first
  remaining one.
- At L3 a tab learns of its workspace's deletion: the contract fake ends a deleted workspace's open
  sync streams, and the reconnect's pull meets the 410 (06-persistence-sync §9.6).

## [0.7.0] - 2026-12-26

### Added

- **Tenants and members** (decisions 248–253, 311–319): every workspace belongs to a tenant, and a
  user's access is a root grant plus a tenant role. With `backend`, `GET /me` names the user and
  their tenants; the directory lists the active tenant's workspaces. More than one tenant adds a
  Tenants group to the workspace menu and a tenant picker to Manage workspaces; a Members tab
  (invite, change a role, remove) shows while the backend offers member writes; a tenant with no
  workspaces shows an empty state offering New workspace. Tools `workspace.tenant.{list,get,open,
  create}` and `workspace.members.{list,invite,setRole,remove}`; the directory tools take
  `tenantId`. All shells.
- **Lost access and deleted workspaces** (decisions 252, 300, 314, 320): directory events re-list
  the workspaces; a 410 `workspace-gone` (told apart by its problem type) stops that workspace's
  sync for good, moves the tab to another workspace with a notice and drops the local copy, never
  re-seeding it. In document mode the gone workspace is reported once.
- **Root types per workspace** (decision 298): `rootTypes` lists the types a workspace's root may
  have (default `[rootType]`); a workspace entry may name its own `rootType`.
- **`ctx.workspaceId`** (decision 299) in every view context.
- Contract: tenants, members, `/me.tenants`, directory events and `workspace-gone` in
  `contract/openapi.yaml`, with OpenAPI links from each create to its reads and writes (decision
  301); a read's ETag is carried into its writes' `If-Match`. The contract fake serves two tenants,
  `acme` and `globex` (`--tenants`, decision 312).

### Changed

- **Multi-workspace is always on** (decision 250). The boot options `storage` and `workspaces` are
  gone: pass `directory` (a `WorkspaceDirectory`; `createFixedWorkspaceDirectory(storage)` keeps
  one workspace on the app's own keys) and `maxLoaded` (default 5) at the top level. A `directory`
  wins over `backend`. The boot result's `workspaces` handle is always present. WC: `directory`
  prop, `storage-prefix` attribute.
- Local storage keys: each workspace under `chlorofil:workspace:<id>` and `chlorofil:audit:<id>`,
  the directory under `chlorofil:tenant:*`. Data under the old one-workspace keys
  (`chlorofil:workspace`, `chlorofil:audit:local`, `chlorofil:workspaces:*`) is not migrated.
  Device preferences (theme and the like) of an app that ran with one workspace were kept in
  `chlorofil:workspace`; they live in `chlorofil:device` now and start from their defaults once.
- Links carry the workspace: `#/w/<workspace>/c/<card>`; an old `#/c/<card>` link still opens and
  is rewritten.

## [0.6.1] - 2026-12-26

### Fixed

- The assistant panel sends with the provider it shows: a provider that changes or finishes
  loading is used by the next message at once, not only after the panel's next render.

## [0.6.0] - 2026-12-25

### Added

- **Canvas layout** (decisions 254–256): a container with `layout: "canvas"` places its children
  at free grid cells, stored in its `layoutOptions.positions` with a z order; children without a
  position are auto-placed. New tool `workspace.card.setPosition`; every shell draws a move handle
  (drag snaps to cells, arrows step one cell, Shift+arrows four, Escape cancels).
- **Tile shapes** (decisions 257–258): `rect`, `circle`, `pill`, `hexagon`, from a type's
  `tileShapes`; `workspace.card.setTile` takes `shape`, and the Size submenu offers the shapes.
- **Responsive spans** (decisions 259–260): opt-in breakpoints on the grid's container width
  (`tiles.breakpoints: true` gives sm 600, md 900, lg 1200); a span edit lands on the active
  breakpoint, `workspace.card.setTile` takes `breakpoint`. Canvas tiles use `base` spans.
- **Non-sum rollups** (decision 302): `rollupFacts` entries may be `{ fact, op: "sum" | "min" |
  "max" }`, rolled up through nested containers; `rollUpFacts` in core.
- **Scoped templates** (decision 303): a template can be limited to a subtree or to parent types
  (`workspace.template.setScope`); use outside its scope is refused with `templateOutOfScope`,
  `workspace.template.list` takes `parentId`.
- **Server-backed assistant tools** (decision 304): card actions may have an async `load` step;
  tool handlers get `env.signal` and `env.current()`; the assistant passes its turn signal to
  every tool call (Stop cancels a pending call) and offers `app.*` tools.
- **Batch scheduled notifications** (decision 306): `POST /workspaces/{ws}/notifications/batch`
  (up to 500, a receipt or problem per item) and `workspace.notify.batch`.
- **Other origins' WebMCP tools** (decision 308): mount option `webmcpTools: { fromOrigins }`
  adds `workspace.webmcp.list` and `.call`, behind a per-origin consent; arguments are always
  sent as an object.

### Changed

- A cancelled tool call closes its open confirm dialog in every shell (decision 307), and is
  declined with "cancelled by the caller".
- `LayoutName` gained `icons`, `tabs` and `canvas`: an exhaustive `Record<LayoutName, …>` or
  `switch` over it no longer compiles until it handles them.
- `workspace.card.setTile` results carry the tile's `shape` and `breakpoint` (decisions 258,
  260); the undo record of an async call starts from the state just before its first change
  (decision 304).

## [0.5.0] - 2026-12-25

### Changed

- **Breaking:** a custom assistant provider receives user messages as parts (text, card
  mentions, attachments) as well as plain strings, and must accept both (decisions 286–291).

### Added

- The assistant composer supports scoped card mentions, context previews, history recall,
  editing the latest turn, retry, L5 attachments and opt-in dictation (decisions 286–291).
- A link card's summary names its target (decision 295): the fact `link.target`
  (`LINK_TARGET_FACT`), a `CardRef`, so a parent listing its links (a queue, a playlist) reads each
  target with `ctx.read` instead of walking the store.
- External clients (WebMCP `external`) can trash a card and restore it when the workspace has a
  trash, behind the confirm dialog; `workspace.card.delete`'s description points at trash
  (decision 297).

### Fixed

- `ui.activity.open` and the other system-card open tools are refused with the create's refusal
  when the card cannot be created (a viewer on the root), instead of reporting success.
- The docked placeholder tile's card menu button hides at rest and shows on hover, as on other
  tiles; search inputs no longer spellcheck.
- The contract lists `urn:chlorofil:problem:unsupported-attachment` (the assistant turn's 422)
  in `x-chlorofil-problem-types`.

## [0.4.3] - 2026-12-23

### Changed

- Phones get the screen (decision 294): on a viewport under 640px wide or at most 560px high
  the shell drops its margin around the stage, the stage body's padding falls to 6px × 8px and
  the stage title bar tightens. Tile toolbars also show at rest with a coarse pointer, for touch
  browsers that report hover. New shared class `stageBar` for the full card's title bar.

## [0.4.2] - 2026-12-23

### Added

- Command entries can show another card's state (decision 293): `icon` and `label` may be
  functions of `(data, summary, card)` like `when`, and `from: "<type>"` makes all three read the
  first live card of that type, hiding the entry while there is none. A play toolbar entry on the
  containers can turn to pause while the player card plays. New core selector `selectFirstOfType`.

### Changed

- Zooming into a card grows one card into the stage at every depth (decision 292): 320ms with a
  curve that starts moving at once (other zooms keep 220ms), the moving card's fill, border and
  corner radii turning from the tile's into the stage body's, and the zoom ending on the whole
  stage body. Before, the tile's surface dissolved into the page, its corners did not match the
  card's, and deeper zooms jumped most of the way in the first frames.

### Fixed

- Tiles no longer animate as card moves when a zoom's new stage renders late (the first-paint
  tile limit lifted in a later render, or a view transition outlasting the settle window).
- The Web Components shell's zooming card keeps the tile's border and corners (spec
  02-card-types §1 Motion).
- React title fields keep a title being typed when the card is renamed elsewhere; Escape restores
  the latest saved title, and Enter and Escape are ignored during IME composition.
- Calendar and timeline layouts treat impossible dates (such as `2026-02-31`) as undated.

## [0.4.1] - 2026-12-11

### Fixed

- `@chlorofil-os/react` and `@chlorofil-os/elements` load in Node again. Since 0.3.0 importing
  either threw `HTMLElement is not defined`, because the Web Components shell's element classes
  were defined at load; a headless host that imports the built-in type definitions (`noteType`,
  `containerType`, …) could not start. The package build now loads every public entry in Node
  (`@chlorofil-os/solid` excepted: Solid's server build refuses a compiled component).

## [0.4.0] - 2026-12-10

### Changed

- **Breaking:** `AuditLog` has `markRedone`, `ShortcutName` has `redo` (so a full
  `shortcutLabels` record needs that key) and `RefusalCode` has `idTaken` and `nothingToRedo`
  (decisions 283, 284). A host that implements `AuditLog` or switches over every code or shortcut
  name adds them.

### Added

- `workspace.card.create` takes an optional `id`, a UUID that becomes the card's id; a second
  create with it is refused `idTaken`, so a repeated create adds nothing (decision 283).
- Redo: `workspace.redo` and Ctrl/Cmd+Shift+Z apply the change the newest undo reversed again,
  until another change is made; `ShellStrings.redid`, `cannotRedo` and the shortcut row `redo`
  (decision 284).
- `@chlorofil-os/react` and the native shell packages export `dockType`, `STAGE_HEADING_ID` and
  `focusStageHeading` (decision 285).

## [0.3.0] - 2026-12-04

Follows 0.1.1; the 0.2 line is not used.

### Changed

- **Breaking:** `@chlorofil-os/react` depends on `@chlorofil-os/elements`, and `tailwindcss` is an
  optional peer (decisions 279, 280). A host that mounts `mountChlorofil` still needs Tailwind and
  the preset.
- **Breaking:** `HttpStorageAdapter` keeps its device cache in IndexedDB (database
  `chlorofil-cache`), one record per card and outbox entry, instead of one `localStorage` entry
  capped at about 5 MB (decision 268). The old `localStorage` cache is not migrated, so changes it
  held that were not yet synced do not carry over. The 4 MB size warning applies to local storage only.
- **Breaking:** a `table` whose `columns` name no title column gets it first; the Settings columns
  editor offers no Remove for it (decision 276).
- The boot owns the persistence loop: a write made as soon as the mount has a store is saved, and
  `Boot.dispose` flushes and stops it. Multi-workspace seeds the first workspace the boot creates
  even when a backend stored it with an empty root (decision 267).
- The 401 banner's sign-in link comes from the auth scheme the client uses (decision 272).
- A query view's columns are checked one by one as fields (up to 20), not as sort keys capped at 3;
  a column with `dir` is refused. `batchAction()` sets `batch: true` itself (decision 275).

### Added

- `ChlorofilMount.ready` and `<chlorofil-workspace>`'s `ready`: resolve once the boot has resolved
  and the caller's role on the root is known; they never reject (decision 267).
- `<ChlorofilWorkspace>`, a React 18 wrapper over `<chlorofil-workspace>`, from
  `@chlorofil-os/react`; it starts once under `StrictMode` (decision 280).
- `CardQuery.offset` (decision 269): skips that many ordered matches for paging on `ctx.query`,
  `ctx.watch`, `queryCards`, layout sources and `workspace.card.query`; `total` stays uncut.
- `CommandEntry.when` gets a third argument, the card's `{ id, type }` (decision 270), so an
  entry can single out the root by comparing with `ROOT_ID`.
- `addChild` takes an optional `title`, so `workspace.card.create` and batch-action creates title
  the card in one action (decision 275).
- `CardTypeDef.rollupFacts`: the number facts a parent `container` sums from that type's cards;
  absent, every number fact as before (decision 277).
- `ShellOptions.cardStyleSheets`: stylesheets the Web Components shell adopts in its shadow roots
  after its own (decision 278).
- Tool permission matrix: `registry.toolPermissions()`, `ui.toolPermissions.list`,
  `ctx.approvals.permissions()` and `ctx.approvals.grant`; the Tool approvals card shows what each
  caller may do and what it will ask (decision 273).
- `SyncStatus.cacheFailed` and its banner in every shell when the device cache cannot be written
  (decision 268).
- The assistant panel opens cards: a tool row's target and a `#/c/<id>` link in a reply focus the
  card (decision 274).
- **Native shell hosts** (`@chlorofil-os/vue`, `svelte`, `solid`, `lit`; decision 282): each
  package exports `./tailwind-preset` (the `chlorofil` Tailwind 3 preset and `chlorofilContent`,
  the package's own built files), `./theme.css` (the default `:root` / `.dark` tokens) and
  `./icons` (`SHELL_ICONS` and `shellIconResolver`, the SVG markup of the icon names the shells
  and built-in card types draw, for the mount option `iconResolver`).
- The same four packages export from their entry `createLocalStorageAdapter`,
  `createLocalAuditStorage`, `createLocalWorkspaceDirectory`, `createBackendWorkspaceDirectory`,
  the built-in type definitions and type ids (`noteType`, `NOTE_TYPE`, …), `TIP_ATTR`, and the
  types `MountOptions`, `AuditStorage`, `ShellOptions`, `ShellChrome`, `ShellDock`, `ShellStrings`,
  `ConfirmOptions`, `PickOptions`, `PickItem`, `PickValue`, `PageHold` and `HoldEntry`, as
  `@chlorofil-os/react` does (decision 282).
- [Getting started](docs/getting-started.md): a section on mounting a native shell.

### Fixed

- A `ui` add that is not Plus (app code, `ctx.addChild`, inbound events) while nothing has focus
  moves focus to the new tile without starting title editing; a recommended action's add still
  edits the title like Plus (decision 271).
- Accessible names in every shell (WCAG 2.5.3 Label in Name, axe `label-content-name-mismatch`):
  the navigation panel's Jump to… button, its tree rows and the `list` layout's rows drop their
  title-only `aria-label` and are named by their content, so a row's name holds its badge count
  and a list row's its summary line.

## [0.1.1] - 2026-11-29

No functional change. Published through npm trusted publishing.

## [0.1.0] - 2026-11-29

First public release of the seven packages: `@chlorofil-os/core`, `react`, `elements`, `vue`,
`svelte`, `solid` and `lit`.

### Added

- **Core** (`@chlorofil-os/core`): framework-free card tree model, reducer, store and selectors;
  the command registry (MCP-shaped tools) for every state change, with audit log and undo; the
  card-type registry with actions, summaries, facts and rollups; search, the command palette,
  move, copy, link cards, export and import; placement rules, locks, the trash and archive bins,
  card history and restore.
- **Data and queries:** facts as any JSON, card references and backlinks, function references,
  the read provision (`ctx.read`, `ctx.query`, `ctx.watch`), `workspace.card.query` with CSV and
  JSON export, and date-dependent summaries (`wakeAt`).
- **Shells:** the React shell (`mountChlorofil`) and the Web Components shell
  (`<chlorofil-workspace>`), with the `cards` and `classic` layouts, navigation panel, breadcrumb
  with spring-loaded crumbs, card menu, quick switcher, drag and drop with a reorder line, card
  motion, and a side and a bottom dock. Native shells in Vue, Svelte, Solid and Lit on the same
  headless controllers, and wrappers of the Web Components shell for each.
- **Layouts:** grid with resizable tile spans, icons, list, table, board, calendar, timeline and
  tabs; multi-selection and batch actions.
- **Built-in card types**, framework-free: container, note, link, filtered view, file, app,
  assistant, templates, trash, activity, keyboard shortcuts, tool approvals and debug.
- **Card types in any framework:** the plugin API, the DOM-level view contract, the adapters
  `fromReact`, `fromVue`, `fromSvelte`, `fromSolid` and `fromLit`, and sandboxed iframe app types
  (MCP Apps views). View UI provisions: `ctx.confirm`, `ctx.pick`, page holds and tooltips.
- **Customisation:** `chrome`, `strings` (every word a shell shows), `locale`, `tiles`,
  `motionScale`; the Tailwind 3 `chlorofil` preset on the shadcn/ui token contract, light and
  dark themes.
- **Backend contract** (OpenAPI and AsyncAPI) with the HTTP storage adapter: document mode
  (L0, L1), sync and stream (L2, L3), share with roles and link tokens (L4), blobs (L5);
  notifications, activity, card watches and more than one workspace. A contract fake for tests.
- **Assistant:** the assistant card, dock and turn loop on a `ModelProvider`; tool approvals; a
  reference dev backend on the Anthropic Messages API and the OpenAI Chat Completions API.
  Flagged extensions: WebMCP, app-declared tools, the declarative `a2ui` card, inline-HTML apps.
