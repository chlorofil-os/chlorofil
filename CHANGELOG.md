# Changelog

All notable changes to the `@chlorofil-os/*` packages. Format:
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow
[Semantic Versioning](https://semver.org/) with the 0.x rule: until 1.0, a minor bump
(0.1 → 0.2) may break the public API and a patch bump does not. Stored workspace data is not
migrated between 0.x versions.

The public API is `@chlorofil-os/<name>` of each package plus the deep modules named in
`@chlorofil-os/core`'s `exports`; anything else under `dist/` is internal.

## [Unreleased]

### Added

- `controls.resize` on a card type: `"hide"` leaves the card menu's Size out while a resize is
  refused (a lock), `"never"` always, and also removes the tile's resize handle (decision 331).

### Changed

- The workspace menu leaves out Manage workspaces… when its dialog could only list the workspaces
  the menu already shows: a directory that does not manage workspaces, no Members tab and one
  tenant (decision 330).

### Fixed

- A locked card's menu no longer shows Move to… disabled: it is left out, as the spec says for a
  lock (05-shell §4.5). Rename, Size and Delete stay disabled with "This card is locked".
- The navigation panel's and the dock's resize grip is invisible until hover or keyboard focus, as
  the spec says (05-shell §2.3); at rest its three dots looked like a row's `⋮`.

## [0.8.0] - 2026-12-31

### Added

- `dock: { placeholder: false }`, in every shell: a docked card is left out of its parent's grid and
  canvas instead of leaving a "Docked" tile there; Undock brings its tile back. The default is
  unchanged.
- `transfer: { import?: false, export?: false }`, in every shell: leaves Import, or Export and Export
  as Markdown, out of the workspace menu, the top bar and the palette, and refuses the tools for every
  caller. Both default to true.
- `chrome: { recent: false }`: the navigation panel shows no Recent section.
- `controls.history: "never"` on a card type: no History in its card menu or the palette.
- `@chlorofil-os/core` exports `managesWorkspaces(directory)`: whether a directory lets users add,
  rename and delete workspaces (`manages()`, default true).
- Web Components: "N conflicts" opens the Conflicts dialog (Keep mine, Keep theirs), as in the other
  shells; the workspace menu finds an item by typing.

### Changed

- **Breaking:** on a document-mode backend (L0/L1) the view state (`ui`: focus, pins, Recent,
  expanded rows, dock, dismissed actions, theme) stays on each device, as in sync mode. A
  `PUT …/document` carries the tree alone, browsing makes no `PUT`, and a page opens on its own
  device's last view; the document's `ui` only seeds a device that has none. Local storage is
  unchanged.
- React and Web Components render from the same shell model as the native shells. No public export
  changed.
- The shells share one controller each for Share, the card picker, Notification settings, Manage
  workspaces, History and runtime field rows. No public export changed.
- React: Notification settings opens empty until its lists load; the Invalid data view has the other
  shells' markup.
- Web Components: Notification settings shows the saved quiet hours after Save; Share follows a rename
  while it is open.
- **Breaking:** with `builtInTypes: false`, workspace menu items for system types the app did not register
  (Templates, Activity, Keyboard shortcuts, Tool approvals, Debug) are left out instead of disabled.
  Without `dockType` the card menu has no Dock items and `ui.card.dock` is refused `unknownType`.
- **Breaking:** a directory whose `manages()` is false is read-only everywhere (this includes
  `createFixedWorkspaceDirectory`, which now reports `manages()` false): `workspace.directory.rename` is
  refused like create and delete, Manage workspaces only lists and opens, the palette and the
  workspace menu offer no New workspace, and an import goes into the current workspace only. The
  refusal reads "This app does not let you add, rename or delete workspaces".
- Vue: the import confirmation asks whether to import as a new workspace or replace the current one,
  as the other shells do.

### Fixed

- An app that imports only `mountChlorofil` from `@chlorofil-os/react` (or `mountChlorofilVue` from
  `@chlorofil-os/vue`) no longer bundles the Web Components shell, about 550 KiB minified (React) and
  1 MiB unminified (Vue): their `<ChlorofilWorkspace>` is now tree-shakable. `npm run check` checks
  this for every shell package.
- With an L1 backend, the first workspace in an empty directory is created under the configured
  `workspaceId` instead of a new id, so every device opens the same first workspace.
- The click-to-rename card title follows the card menu's Rename: it is plain text for a type with
  `controls.rename: "never"` and while the rename is refused (a locked card, read-only access).
- `workspace.card.copy` of several cards into their own parent puts the copies in the asked place,
  last if omitted.
- An open History dialog lists the new entry right after Restore, and drops an old error once a read
  succeeds.
- The assistant's Undo shows whenever `workspace.undo` allows it, not only within the newest 50
  history entries.
- React: the card settings' Close button uses the shell's wording; the `archive`, `history` and
  `undo-2` menu icons draw at once.
- Web Components: Rename and a template picked in the palette start the title edit.
- Web Components: switching between Classic and Cards keeps keyboard focus on the workspace menu's
  button; `#/settings/channels` opens Notification settings when the page loads.
- Web Components: a tile shows the full ring while a drop would nest into it; the breadcrumb unfolds
  again when the window widens, also with short titles.
- Settling the last conflict from the top bar moves keyboard focus to the stage; it was lost.
- Web Components, Vue, Svelte, Solid, Lit: Share, Watch and the file commands follow the active
  workspace when only some workspaces have a backend, as in React.
- Web Components, Vue, Svelte, Solid, Lit: `#/settings/channels` without notifications focuses the
  root card, as in React.
- The Vue, Svelte, Solid and Lit READMEs no longer show the removed `storage` option.
- Contract fake: a tab (`link`) arriving in the `dock` card is no longer refused with
  `parent-closed`, so docking a card is saved.
- Contract fake: the `dock` card may be created under a root with `canAddChildren: false` and is
  deleted once empty despite `canDelete: false`, so the first dock and undocking the last card are
  saved (#31).
- Contract fake: archive and restore are not moves; a card entering an archive is not checked and
  a restore from one checks only the arrival (#32).
- Contract fake: archived cards no longer count towards `maxChildren`, `maxPerParent` and
  `singleton` (#33).
- Contract fake: a bin item (trash or archive) is deleted despite `canDelete: false` (#34).

## [0.7.1] - 2026-12-27

### Added

#### Directory and tenancy

- `workspace.directory.create` takes `rootType`; new workspaces default to the mount's.
- The New workspace form offers the root type when there are several `rootTypes` (string
  `newWorkspaceRootType`, `WorkspacesHandle.rootType` / `rootTypes`, dev parameter `?rootTypes=`).
- The palette switches tenants (string `switchToTenant`).

#### Shells

- `HashSyncOptions.onReveal` and `StageController.reveal`, for a leaf's URL.
- Strings `switcherIn`, `switcherCurrentName`, `resultCount` and `resultCountOne`.

### Changed

#### Directory and tenancy

- Directory tools return `notMember`, `notAllowed` or `refused` instead of `failed`.

### Fixed

#### Sync and offline

- **Offline start on a backend** (decision 321): the backend directory, started while the backend
  cannot be reached, lists this device's last active workspace (of the tenant chosen last), else the
  configured `workspaceId`, else fails the boot with Try again, instead of opening a workspace
  without an id. It retries the capabilities (backoff, and on `online`); the first answer reads
  `/me`, applies the scoping and the tenant chosen last, follows the user stream and lists again.
  The tenant the first `/me` picks is stored as the one chosen last.
  Leaving tenant `local` shows no "You no longer have access" notice.
- At L3 and L4 an open tab learns of its workspace's deletion: a root tombstone on the stream makes
  the engine pull at once, and the pull meets the 410 (06-persistence-sync §9.6).
- An offline start with access to only part of a workspace shows the cached cards.
- An edit made during an offline first load no longer drops the server's cards.
- `pollMinSeconds` applies after an offline start.
- Queued moves and deletes are sent after the changes they depend on.
- A sync reset keeps the workspace on screen until the new copy is complete, and edits made just
  after it no longer become false conflicts.
- A refused push is retried while the live stream is open.
- One change the server refuses no longer blocks later ones. It is undone and listed as not synced.
- Undoing the creation of an unsent card also removes the unsent cards inside it.
- `resync()` reads again when the pull it waited for failed.
- A late push answer no longer overwrites a newer change.
- "Keep mine" works on a reorder conflict.
- A notice of refused or dropped changes shows once, not again after a workspace switch.
- The user stream no longer opens twice after a late failure.

#### Directory and tenancy

- A principal read that drops the active tenant opens the directory's tenant before the first
  remaining one.
- A failed first `/me` is retried, so the user no longer stays on tenant `local`.
- `user.reset` also re-reads the user and tenants.
- A workspace list arriving during a tenant switch no longer drops workspaces.
- Delete workspace needs root owner or tenant admin; a refused delete keeps unsaved edits.
- A refused tenant switch or role change resets its select, in the Share dialog too.
- With access to only part of a workspace, nothing can be added, moved, pasted or docked at its top
  level; the tools say why.
- The Members tab appears when member writes become available while the dialog is open (Web
  Components, Svelte), and empties its rows on a workspace switch.
- Changing the role of an email invite, or removing it, acts on its own grant.
- Import as new keeps the root type, and takes any of the mount's `rootTypes`.
- The empty state says why the last workspace is gone.
- Add file creates the card in the workspace it began in.
- The copy-link dialog's link names the workspace.
- Web Components: share tools and links turn on when the backend answers late, the inbox follows the
  active workspace, and an open rename field survives a list change.

#### Shells

- Docking and undocking can be undone and redone. Undoing a delete also brings back the card's dock
  tab.
- Docked tabs carry the user's stamp; docking ids and times come from the tool.
- Dock controls are disabled for users who may only view the root.
- Moving to a sibling in a hidden dock tab shows that tab. Viewers can open the docked card on show
  without a refusal.
- A URL naming a card in a hidden dock tab is put back to the card on the stage.
- Zoom out skips every docked ancestor.
- Unchecking Assistant undocks the assistant, not another docked card.
- A leaf's URL shows its parent and reveals the leaf.
- A tab closes in a workspace without a trash: it is deleted, after the confirmation Delete asks
  for, or at once with `layoutOptions.close: "delete"`.
- The Query card's type picker no longer offers the dock.
- Queries by `ids` skip template contents and the dock's own cards.
- A sorted or grouped layout shows every child, also past 500.
- Shift+click selects a range in the order a table's header sort shows.
- Creating or moving a card to an index is no longer off by one beside a dock.
- Archiving the last child removes its number; restoring it brings it back.
- Restoring a version keeps a move, delete or lock made while it loaded.
- A card whose `wakeAt` moves on without an edit is woken again.
- `describe`, `provideContext`, `childPreview`, `fieldsFor` and `queryOf` no longer receive private
  paths; `queryOf` gets function references resolved.
- `workspace.card.setPosition` ignores leaf cards and refuses to place one.
- With `tiles.storage: "parent"`, `setTile` works on cards that carry their own `tile`.
- Shift+arrow resize stops at the grid's columns.
- Batch actions refuse new-card titles over 200 characters.
- A declarative surface that reuses components can no longer hang the page; at most 200 are drawn,
  each use counted.
- Templates and bulk Move are disabled when they would be refused.
- A refused palette command keeps what was typed meanwhile.
- The switcher and field forms use the shell's strings.
- Quiet hours can be entered one field at a time, and a refused push read shows in the notification
  settings.
- A toolbar entry past the cap keeps its place in the card menu.
- Web Components:
  - Table cells, tiles, board lanes, toolbar entries, breadcrumbs and dialog controls keep focus
    and drafts between draws.
  - The active tab shows a new view source at once.
  - A recommended action runs with its current arguments, and a toolbar entry draws its own svg
    icon.
  - The field form is disabled when the role drops to viewer.
  - The panel scrolls the focused card's row into view.
  - The docked card's placeholder has its card menu.
  - Down and Up open every menu button's menu, and Plus says when it opens one.
  - A type's settings view gets the full view context, and Settings no longer mounts one on invalid
    data.
  - Focus returns where it was after a rename or after the panel closes, and stays with a view that
    took it (the trash's highlighted row).
  - A palette command straight after opening a card acts on that card, not on the one being left.
  - Quick repeated reorder keys on a tile all count.
  - The dock's `<aside>` holds its place, size and resize handle.
  - Tile titles and numbers have ids of their own, a tile that cannot be dragged says
    `draggable="false"`, the switcher, sheets and tool confirmation carry `role="dialog"`, and
    controls and sections that are not shown are left out of the DOM.

#### Native shells

- Reload card loads a lazy view again after its load failed (React, Vue, Svelte, Solid, Lit).
- A failed lazy view is not loaded again by every card change (Svelte).
- A docked child on a canvas shows the docked placeholder (React, Vue, Svelte, Solid, Lit).
- A rename from elsewhere no longer overwrites a title being typed (Vue, Svelte, Solid), nor does an
  untouched edit undo it (Lit).
- Enter and Escape during IME composition no longer commit or cancel a title edit (Vue, Svelte,
  Solid, Lit, Web Components).
- A tab strip's Plus activates only the card it added; a cancelled link picker no longer makes a
  later card the active tab (every shell).
- Table cells keep a typed draft and focus while other cards change (Solid).
- Calendar items and timeline bars keep focus while cards change (Solid).
- A type's icon view stays mounted when its card changes (Solid, Vue).
- A refused table cell checkbox or select edit shows the stored value again (Vue, Svelte, Lit).
- Recommended actions no longer show on a card with invalid data, and Settings no longer mounts its
  type's settings view (Vue, Svelte, Solid, Lit).
- `ctx.mountFields` draws the runtime fields form (Vue, Svelte, Solid, Lit).
- `ctx.mountFields` draws its form in the app's `strings` (React), and disabled on a read-only card
  (React).
- A runtime field's select follows the stored value (Lit).
- The selects in Notification settings follow their value (Lit).
- Panel rows open their card menu by the hover `⋮` and a long-press (Vue, Svelte, Solid, Lit).
- A canvas ignores `group` (Vue, Svelte, Solid, Lit).
- A board or calendar drop acts on the card it carries, not one dragged earlier (every shell).

#### Contract and fake

- `POST /links/{token}` documents 401.
- Deleting a workspace drops its pending scheduled notifications, in the fake too.
- `user.reset` also means re-reading `/me` and the tenant's workspace list.
- The `card.upserted` examples carry `createdAt`.
- The README no longer names the `workspaces` mount option.
- The fake leaves private paths out of card write answers, and ignores values sent there on a
  create.
- The fake lists and creates workspaces with the caller's `role`.
- The fake sends `workspace.reset` after a document `PUT`.
- The fake's empty pull keeps the request's checkpoint.
- The fake refuses invalid capabilities in a card patch.
- The fake gives an import job's cards the importing user's stamps.

#### Specs and docs

- The specs, decisions, README and guides follow the code and the later decisions.

#### E2E harness

- Headed runs park the desktop pointer, and the warm-up follows `E2E_HEADED`, so headed and headless
  runs see the same input.
- The dev server serves `/favicon.ico`.
- CI runs the shell-generic suites on the Web Components shell too.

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
