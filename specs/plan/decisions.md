# Plan decisions

The decisions in force, one entry each, grouped by the spec module they govern. Numbers are
permanent and never reused; code and docs cite them as `decision N`. "Defaulted" marks a rule
a maintainer may override. Spec references name files in [../spec/](../spec/); `DS §` is
[design-system.md](../design-system.md).

## 00 Overview

24. **Scope exclusions.** Out: real-time co-editing inside one card's data, custom roles,
    multi-parent cards, and the developer-owned list (decision 170) — 00-overview.
74. **No domain card types.** Built-ins are domain-free (decision 110); use cases are shown by
    an application's own types or `note` / `container`.
110. **Framework vs application.** A framework item is generic over all card types and domains, or
    is a contract, provision or API; everything else is the app's
    ([app-requirements.md](../app-requirements.md), code in the application). Built-ins: `container`,
    `note`, `link`, `trash`, `templates`, `assistant`, `app`, `query`, `file` (164), `activity`
    (187). Domain requirements stay out of framework code. Amended by decisions 204, 216, 246 and 265:
    the built-ins also hold `shortcuts`, `debug`, `dock` and `approvals`.
169. **Specs are module-wise.** `specs/spec/00…10-*.md` (behaviour) and
    `specs/plan/{README,decisions}.md` — 00-overview.
170. **Developer-owned list.** Domain rules, numbering / sequential keys, multi-currency maths,
    dedupe, approvals and state machines beyond locks, automation logic, effective dating, import
    parsing, email / PDF, permission policy beyond grants, server-side rule enforcement, scale and
    partial loading are the app developer's; a backend may import `core`'s pure functions — 00-overview.

## 01 Model

2. **Pointer.** Stored as `focusId`; `currentPath` derived — 01-model.
6. **Identity.** UUID is identity; display numbers are display-only; URLs and links use UUIDs —
   00-overview, 05-shell, 04-facts-query.
8. **Type fixed at creation** — 01-model.
75. **Trash.** Built-in `trash`, at most one per workspace (`trashExists`), the root's bin (159);
    `{ retentionDays }` 30, 1–365; `binned { bin, from, index, at }` on the top binned card; soft
    delete `workspace.card.trash`; in-trash cards read-only (`alreadyInTrash`), out of search,
    pickers, Recent and rollups; restore to origin (clamped index) else root; delete in trash,
    Empty trash and purge (boot, hourly) are permanent, not undoable, not logged; `onDelete(data,
    { id, type, title, path })` after commit, children first, every caller; codes `notInTrash`,
    `intoTrash`, `trashNotEmpty` — 01-model, 05-shell, 07-commands; DS §3.10–3.11.
76. **Trash details** (Defaulted). Focus redirect off an in-trash card in the reducer
    (`ui.binItem`), no history or Recent entry; purge timer owned by the boot; empty-trash on an
    empty trash refused `refused`; trashing a card holding the trash `intoItself`; delete result
    `{ id, title, deleted }`; `ctx.bin` and the `inBin` reference state — 01-model, 03-views.
95. **Placement rules.** `canMove` = any change of place, `canMoveOut` narrows it; parent flags
    `canMoveChildren`, `canMoveChildrenOut` (AND with the child's); `maxChildren`, `maxPerParent`,
    `singleton`; copy checks `canCopy` not `canMove`; rules apply to operations, never to state
    (no checks on load, import, merge, undo); no capability editor; permanent refusals hide the
    control, `parentFull` / `singletonExists` disable it — 01-model, 05-shell.
105. **Multi-workspace store.** Root `WorkspacesState { active, spaces, directory, device? }`, slots
    `loading | loaded | failed` around `WorkspaceState`; `WorkspaceStore` is the active slice's
    projection; a tool call binds to the workspace active at its start; one audit log per
    workspace; ≤ 5 loaded (`maxLoaded`), clean LRU unloaded; only the active one stays live — 01-model.
106. **Device prefs with the directory.** `theme`, `shellLayout`, `panelVisible`,
    `collapsedSections`, `singleKeys`, `dockWidth` live in `chlorofil:device`; single-workspace
    mounts keep them in `ui` — 01-model, 06-persistence-sync. Amended by decision 250: always in
    `chlorofil:device`; 206, 216, 239 and 265 add `panelWidth`, `debugModes`, `dockHeight` and
    `toolApprovals`.
107. **Workspace URLs and contract.** `#/w/<ws>[/c/<id>]` with the directory; `DELETE
    /workspaces/{ws}` at L1 (owner on root at L4); no team level (tenants above workspaces: 248);
    unknown `<ws>` → last active, "Workspace not found"; name = root title — 05-shell,
    06-persistence-sync.
108. **Workspace lifecycle** (Defaulted; always on and keys per tenant since 250). Keys
     `chlorofil:workspace:<id>`, `chlorofil:audit:<id>`; seed only for the first; switch flushes
     (`notSaved`); delete hard, never the last (`lastWorkspace`); tools
     `workspace.directory.{list,create,rename,open,delete}`; import `into: "new" | "current"`;
     `chlorofil-workspace-change` event — 01-model, 05-shell, 07-commands.
143. **Multi-workspace details** (Defaulted; always on since 250). Root actions `workspaceLoading`,
     `deviceSet`; `activate` carries `at` (reducer reads no clock); `setLive`, `refresh`, `isDirty`,
     `discard`; `LinkRedemption { workspaceId, cardId }`; a switch stops a running assistant turn
     and waits for its transcript save — 01-model, 06-persistence-sync.
150. **Audit meta on cards.** `CardMeta` carries `createdAt`, `createdBy`, `updatedAt`, `updatedBy`;
     the tool puts `stamp: { at, by }` on every mutating action and the reducer copies it (no clock
     read); `CardRecord` carries them read-only, server-assigned; queryable as meta fields; a record
     without stamps (hand-written seed, fixture, import) loads with `createdAt` / `updatedAt` = epoch
     and `*By` = `"local"` — 01-model, 06-persistence-sync.
151. **References.** A `CardRef` `{ ref: CardId }` in data or facts has integrity: follows moves,
     resolves (`RefRead`, `ctx.resolve`) `inBin` when the target is in a bin, re-links on restore,
     `missing` after purge, `noAccess` without a grant; backlinks via `ctx.query({ refersTo })` and
     `selectBacklinks`; reads through references within grants; `link` (`{ target: CardRef }`) is a
     placed shortcut built on a reference — 01-model, 04-facts-query.
158. **Locks.** A type's `locked(data, summary)` predicate makes the card read-only to every caller
     (`locked { cardId }`); `lockSubtree` extends it to the subtree; `whileLocked: true` actions
     still run (the way to unlock); generalises `canAddChildren: false` and "closed" — 01-model,
     02-card-types.
159. **Bins.** Trash is the root's bin (one user-placed `trash` card); a type with `archive: true`
     is an archive bin for its descendants: restore to origin, excluded from query / search /
     rollups, no purge countdown, no `onDelete` on archive, follows the owner's grants and moves
     with it. `binned { bin, from, index, at }` on bin items; `ui.binItem`; `ctx.bin`; tools
     `workspace.card.trash`, `.archive`, `.restore`, `.delete` (permanent on a bin item),
     `workspace.trash.empty`, `.purge`; codes `alreadyArchived`, `intoArchive`, `noArchive` —
     01-model, 03-views, 05-shell, 07-commands.
165. **Private data paths.** A type declares `privatePaths` visible only to a grant level
     (`editor`, `owner`), published in `SchemaInfo.privatePaths`; the backend strips them for lower
     grants; a lower-grant write is refused `privatePath`; summaries and facts never derive from
     them (`summarize` sees the stripped data) — 01-model, 06-persistence-sync.
248. **Tenant ↔ user ↔ workspace** (Defaulted; phase multi-workspace M0). Three levels,
     always: a tenant is the account boundary, owns workspaces and has members; a user is the `/me`
     principal and belongs to tenants; a workspace is one tree and belongs to exactly one tenant,
     fixed at creation (moving = export / import). `WorkspacesState` gains `tenants`,
     `activeTenant`, `me`; the directory lists the active tenant's workspaces. Locally one implicit
     tenant `local` and user `local` holding every role. Teams, billing, plans, SSO and branding stay
     application requirements (110). Amends 107 — 00-overview §2, 01-model §9,
     app-requirements §10.
249. **Membership = root grant, tenant roles** (Defaulted; phase multi-workspace M0).
     Workspace membership is a grant on the root (06 §9.1, `viewer | editor | owner`), no second
     role system; `WorkspaceEntry.role` is the caller's root role. Tenant role `member | admin`:
     admin creates and deletes the tenant's workspaces, manages tenant members and holds an implicit
     `owner` on every root in the tenant; a member creates workspaces (owner of each) and sees those
     it holds a grant in. A tenant keeps ≥ 1 admin, a root ≥ 1 owner. — 01-model
     §9, 06-persistence-sync §9.1.
250. **Multi-workspace always on** (Defaulted; phase multi-workspace M0). The
     `workspaces` mount option, host `?workspaces` and the single-workspace keys go; keys
     `chlorofil:tenant:active`, `chlorofil:tenant:<t>:workspaces`, `chlorofil:tenant:<t>:workspaces:active`,
     `chlorofil:workspace:<id>`, `chlorofil:audit:<id>`, `chlorofil:device`; `local` and one seeded
     workspace on first boot; old keys are not read (no migration, no shim). `maxLoaded` stays a
     mount option. Amends 108, 143 — 01-model §9, 06-persistence-sync §1.4.
298. **Root type per workspace** (Defaulted; calc-v2 A-1; amends the root-type check of
     09-architecture §5.1). A workspace's root type comes from its directory entry
     (`WorkspaceEntry.rootType`, a backend's `Workspace.rootType`). The mount's `rootTypes?:
     string[]` lists the types a root may have (default `[rootType]`; an unregistered one fails the
     mount) and `rootType` stays the type of a new workspace. `workspace.directory.create` takes
     `rootType?`, one of `rootTypes` (else `invalidArguments`). A slice whose stored root is in
     `rootTypes` loads as stored; one outside them is invalid stored data as before (decisions 60,
     61): one warning, a fresh root of the entry's type, its audit log cleared, `seed` only for the
     first workspace — 01-model §9, 06-persistence-sync §2.2, §5.5, 07-commands §5.1,
     09-architecture §5.1.

## 02 Card types

7. **Card content model.** `type` + `data` on the node, registry, three-size contract, thumbnails
   from the summary only — 02-card-types.
17. **Sizes.** Icon 72px wide; Open always visible; thumbnail 288×320 (`regular`) — 02-card-types.
    Superseded by decision 181: icon cells are 80px.
21. **Auto-naming** applies while `autoTitle` is set — 02-card-types.
49. **Iframe app card.** MCP Apps host; sandbox proxy on a separate origin when configured, else
    opaque-origin `allow-scripts`; CSP from declared domains; ≤ 1 iframe per stage; key relay by
    notification — 02-card-types, 05-shell.
50. **Third-party types run only as iframe cards** — 02-card-types.
71. **Note writes per input** (Defaulted). The note calls `ctx.setData` on each input;
    persistence debounces and the audit coalesces within 1s; `unmount` may run in the post-commit
    microtask; `ctx` closes when `unmount` returns — 02-card-types, 03-views.
78. **App card details** (Defaulted). "Add app…" is the new card's empty state; `ui/resource-teardown`
    best effort; data `{ state?, summary? }`; `MountOptions` includes `sandboxOrigin`; the sandbox
    page styles with inline `style` — 02-card-types.
81. **App and trash details** (Defaulted). `repairUi` drops a stale `ui.binItem`; retention shows
    `retentionRange` only out of range; new title selected after Plus; `app` summary "`<text>` ·
    `<host>`"; `host-context-changed` on settled resize (150 ms) and `languagechange`; calls before
    `initialized` queued; app wording from `ShellStrings` `app*` — 02-card-types, 05-shell.
83. **Framework gaps** (Defaulted). `cannotHold` words a parent's refusal of a child type for add,
    move, copy, restore (`notAccepted` / `acceptsNone`); `ctx.addChild(…, { rename: true })`;
    `intoTrash`, `trashNotEmpty`; `IconRef { name }` any lucide icon, lazy; `commandTitles`
    `"<tool>:<type>"`; worded views keyed by `views`; `ctx.readOnly` — 02-card-types, 03-views.
141. **`query` type** ("Filtered view", Defaulted). Generic over every type, `readScope: "parent"`,
    editor plus live list; domain views stay app types with fixed queries — 02-card-types,
    04-facts-query.
156. **Leaf types.** `leaf: true`: no children; rendered inside the parent's full view and its
    layout rows; not a tree row in navigation; still a card for tools, audit, search, references —
    02-card-types, 05-shell.
160. **Function references.** Data, facts and filters may hold `{ fn: "<name>", args: JSON }`;
    functions are registered by the app (`registerFunction`), pure, evaluated where the value is
    read; allow / deny lists per type and per workspace; data stays JSON — 02-card-types.
203. **Function policy of the shown workspace** (Defaulted; see 160, 105). With the `workspaces`
     mount option the policy (`setFunctionPolicy(workspaceId, …)`) of the workspace the shell shows
     (the root store's `active`) applies; the boot follows it (`followFunctionWorkspace`), so a
     switch re-evaluates summaries under the new workspace's policy. One workspace: the mounted
     `backend.workspaceId` — 02-card-types. Amended by decision 250: there is no `workspaces` option,
     the policy always follows the active workspace.
204. **Keyboard shortcuts card** (Defaulted). A system card on the pattern of 187, not a functional
     card Plus offers: the built-in `shortcuts` type (`SHORTCUTS_TYPE` in core, "Keyboard shortcuts",
     icon `keyboard`, data `{}`, singleton, no children, `{ canMoveOut: false, canCopy: false }`,
     never in Plus nor the query type picker) shows the shortcut rows (`shortcutSections`, the single
     source). `ui.shortcuts.open` (registered by every shell: the workspace menu's "Keyboard
     shortcuts", `?`, Ctrl/Cmd+/) focuses it, creating it under the root first when none is live.
     Tile: the count, rows with distinct chords, "+N more"; full view: the device's single-key
     shortcuts checkbox above every group, in columns sharing the card's width, the stage body the
     one scroller; summary text "N shortcuts", no facts. The checkbox reads core's `ctx.singleKeys`
     (`SingleKeysSwitch`: `on`, `set` calling `ui.singleKeys.set` as the user), given to the full
     view of a card of that type — 02-card-types, 03-views, 05-shell.
216. **Debug card and debug modes**. Built-in `debug` type (`DEBUG_TYPE` in core, "Debug", icon
     `bug`, data `{}`, singleton, no children, `{ canMoveOut: false, canCopy: false }`, never in Plus
     nor the query type picker), on the pattern of 204. `ui.debug.open` (every shell, the workspace
     menu's "Debug") focuses it, creating it under the root first. Device pref `ui.debugModes` (subset
     of `DEBUG_MODES`, in that order; unset = none; in `chlorofil:device`, kept on import, not
     exported), set by `ui.debug.set {mode, on}` (`ui` only, client-only, idempotent). Its full view
     gets `ctx.debug` (`DebugSwitch`: `modes`, `set(mode, on)`, `tools()` the `ui` caller's tool list,
     `run(tool, args)` calling one as `ui`): a checkbox per mode and a command runner (pick a command,
     JSON arguments prefilled from its input schema, Run, result). First mode
     `grid`: the tile grid overlay (05-shell §5.5), all shells, `shell-common/debugOverlay.ts`,
     geometry read from computed styles (nothing hard-coded). Second mode `spacing`: the box
     model (margin, border, padding, content box, labelled px) of the stage, each tile grid up to
     the stage, every tile and its direct parts — 01-model, 02-card-types, 03-views,
     05-shell, 06-persistence-sync, 07-commands.
161. **Type-defined commands.** A type (and the app) contributes card-menu, toolbar and palette
    entries bound to its actions, and an icon-size `badge` from the summary — 02-card-types, 05-shell.
164. **Attachments.** Contract level L5 Blobs `POST/GET/DELETE /workspaces/{ws}/blobs`
     (`BlobInfo { id, mime, size }`), size limit `limits.maxBlobBytes`; built-in leaf type `file`
     holds `{ blob: BlobInfo, name }`; not offered without L5 (Defaulted). Defaulted: a
     type declares the blobs it holds (`blobs(data)`) and that it is made from a file
     (`fromFile(blob, name)`); `workspace.card.create` refuses such a type `blobsUnavailable`
     without L5 and without `data`; Plus uploads first through the shell tool `ui.file.add`; a file
     over the limit is refused `fileTooLarge { max, limit }` before it is sent; full views get
     `ctx.blobs`; only a purge (a permanent delete with a trash, Empty trash, the expiry purge)
     removes blobs, never an undoable delete; the leaf's full view is also its Settings view;
     `suggestTitle` gets the new card's `data` — 02-card-types, 03-views, 06-persistence-sync,
     07-commands.
199. **Card-bound tool entries** (Defaulted; see 161, 164, 167). A type command entry's
     `tool.args` may be `(cardId) => JsonObject`, called with the id of the card the entry is shown
     for (`commandEntryCall`); an entry whose tool is not registered is hidden. The shell tool
     `ui.file.download { cardId }` (with a backend, beside `ui.file.add`) returns the card's first
     declared blob as a file named after its title; the `file` type's card menu offers it as
     Download in all shells — 02-card-types, 05-shell, 07-commands.
270. **`when` sees its card** (Defaulted; see 161). A command entry's
     `when(data, summary, card)` gets the id and type of the card the entry is shown for as a third
     argument, so an app entry can single out the root by `card.id === ROOT_ID`; additive, the
     shells' one call site (`typeEntries`) passes it — 02-card-types §2.7, 05-shell §4.11.
293. **Entries show another card's state** (Defaulted; see 161, 270). A command entry's `icon` and
     `label` may be functions `(data, summary, card)` like `when`, and `from: <type>` makes the
     three read the first live card of that type (tree order, outside the bins, not a dock) instead
     of the shown card; hidden while there is none (play/pause on the containers reading the player
     card). `typeEntries` and its callers take the tree; the React toolbar also subscribes to
     `entrySources` (the same array until a `from` card changes); the other shells redraw their
     entries on every workspace change. Additive — 02-card-types §2.7, 05-shell §4.11.
294. **Compact chrome on phones** (Defaulted; see 223). On a narrow (< 640px) or short (≤ 560px,
     a phone held sideways) viewport the `cards` shell frame and the `classic` stage row drop their
     8px margin, the stage body's padding falls from 24px to 6px × 8px (`--chlorofil-scroll-pad`
     0.5rem, no reserved scrollbar gutter) and the stage title bar tightens to 8px padding and
     6px × 4px gaps; a tile's toolbar also shows at rest under `(pointer: coarse)`, as browsers
     on touch screens may report hover. One `stageBar` class serves the six shells' title bars.
     Apps need not override shell internals to give a card the screen — 05-shell §2.8.
295. **A link names its target in a fact** (Defaulted; see 151, 220). A link's summary keeps its
     "Link" status and gains one fact, `link.target` (`LINK_TARGET_FACT` in core), the target as a
     `CardRef`. A parent that lists its links (a queue, a playlist) reads each target with `ctx.read`
     through its children's summaries; without the fact only the link's own views reach it
     (`ctx.link`). Not a number, so containers never sum it; backlinks match through the data —
     04-facts-query §6.
166. **Runtime fields.** A card may carry a field schema (JSON Schema subset) for its children of a
    type (`fieldsFor`); generic form and table rendering; values in the child's `data.fields` —
    02-card-types, 03-views.
213. **Tile span of a card type**. `CardTypeDef.tileSpan`
     `{ cols, rows }` (1–6 each, default 1×2) is the tile's default span; `tileSpans` `{ min?, max?,
     allowed? }` bounds it (an `allowed` list snaps to its nearest entry); `resizable: false`
     refuses `workspace.card.setTile`. The shorthand `thumbnailSize` maps `compact` 1×1, `regular`
     1×2, `wide` 2×2, under `tileSpan`. Checked at registration — 02-card-types §1, §2.1; DS
     §2.4.2.
246. **Dock card**. System type `dock`, one per slot
     (`position` `side` | `bottom`), a hidden child of the root created on the first dock and deleted
     once empty; `link` children only, layout fixed to `tabs`; never in the tree, layouts, search,
     queries, pickers, Plus or export; never stage, docked, renamed, moved, copied, binned; dropped on
     import. `ui.dockedCardId` / `ui.bottomDockedCardId` name it. — 02-card-types
     §4, 01-model, 05-shell §1.4.
303. **Scoped templates** (Defaulted; calc-v2 A-5). The templates card's data holds
     `scopes: Record<templateId, { under?: CardId[]; parentTypes?: string[] }>`, set by
     `workspace.template.setScope` (`ui`, idempotent, undoable `setData`); `under` offers a template
     only inside those cards, `parentTypes` only into parents of those types, both when both are set.
     `workspace.template.use` refuses an out-of-scope destination `templateOutOfScope`, so Plus and
     the palette follow; `workspace.template.list { parentId? }` keeps the usable ones and names each
     `scope`. In data rather than on the template, so a template stays plain data of its own type
     and a copy carries no scope — 02-card-types §4, 07-commands §5.1.
326. **History is a control; the title rename follows Rename** (amends 67). `ControlAction` gains
     `history`: `controls.history: "never"` leaves the card menu's History and its palette entry
     out, `"hide"` / `"disable"` act on History's refusal like the other controls. The
     click-to-rename title (stage, dock, tile; every shell, shell-common `titleEditable`) follows
     the card menu's Rename: plain text when the type's `controls.rename` is `never` or
     `workspace.card.rename` is refused now (a lock, the bin, read-only access, `canRename: false`),
     where it read `canRename` and the role only — 02-card-types §2.8, 05-shell §3, §4.1.

## 03 Views

28. **DOM-level view contract.** `CardView` `mount / update / unmount` with a plain `ctx`; built-ins
    via `fromReact`; icons as `IconRef` — 03-views, 02-card-types. Superseded by decision 220: the
    built-ins are framework-free DOM, not `fromReact`.
31. **Mixed frameworks.** Non-React views lazy-loaded per type, each runtime its own chunk —
    03-views, 05-shell.
88. **Framework adapters.** Vue 3.5.43, Svelte 5.57.1 (+ plugin 6.2.4), Solid 1.9.15, Lit 3.3.3,
    dev-only; no Angular (Web Components + `fromLit`); no SFC / JSX / decorators; bindings take the
    store and subscribe through `watch`; non-React frameworks only in adapters, bindings and e2e
    fixtures; `fromVue` mounts into its own child — 03-views, 09-architecture.
94. **Drag and drop with the dock.** The docked body is a nest target; its child tiles are sources
    and targets as on the stage; the placeholder tile is a target; the docked card is not a
    source; rules live in `shell-common/drop.ts` — 03-views.
99. **Single-source rules.** One rule in one place; shell-only tool modules in `shell-common`, not
    core; async view errors through `ctx.reportError(error)` — 03-views, 09-architecture.
154. **Layouts.** A set of cards (children or a query result) renders as `grid`, `list`, `table`
    (columns = facts / fields, inline edit through actions), `board` (columns by a fact value, drop
    calls a type action), `calendar`, `timeline` (date facts); `ctx.mountLayout(el, { source,
    layout, options })` — 03-views. Amended by decisions 209, 245 and 254: also `icons`, `tabs` and
    `canvas`.
157. **Selection and bulk.** Multi-select in the panel and layouts; tools accept id lists; a
    `batch` type action runs over a selection as one audited unit and one undo step and may create
    many cards — 03-views, 07-commands.
168. **Embeds and mentions.** A rich-text value may hold reference tokens (151);
    `ctx.renderTile(el, cardId)` renders a card's tile inline — 03-views.
172. **Layout and selection details** (Defaulted). The view's options type is `CardLayoutOptions`
     (`LayoutOptions` is the shell layout option); the `container` keeps `layout` (default
     `grid`) and `layoutOptions` in its data, chosen in its Settings view; in `grid` leaf children are rows
     under the tiles; the calendar opens on the current month, weeks from Monday; selection in
     `list` and `table` rows, leaf rows and the Cards tree; `ui.movePicker.open` /
     `.copyPicker.open` take `cardIds?` for a bulk move or copy; the `query` badge counts up to
     500 (`500+`); the `note` keeps `text` as a string or rich text `(string | { ref })[]`, edited
     with `[[<card id>]]`, a token shown as `@card` in its summary; a bulk or batch tool call may
     dispatch several reducer actions, and audit and undo still see one entry and one step —
     03-views, 02-card-types, 07-commands.
195. **View UI provisions.** So card views need no native browser UI, both shells offer:
     (1) `ctx.confirm(request)` → `Promise<boolean>`, the shell's themed confirmation; (2)
     `ctx.pick(anchor, options)` → `Promise<value | null>`, the shell's menu as a themed picker in
     place of `<select>`; both full views only, optional `ContextHost.confirm` / `.pick` hooks
     (absent, invalid request, re-ask or unmount → `false` / `null`), one open prompt per kind and
     mount; (3) page holds: `ChlorofilMount.hold(reason)`, `<chlorofil-workspace>.hold(reason)` and
     the view-scoped `ctx.holdPage(reason)` (released at unmount, `ContextHost.hold`) on core
     `createPageHolds()` per mount: a `role="status"` strip with the reason beside the storage banner
     and one `beforeunload` guard calling `preventDefault()` while any hold is active (the browser's
     leave box itself cannot be themed); (4) themed tooltips: one page-wide layer (shell-common
     `installTooltips`) for any element with `data-chlorofil-tip` (`TIP_ATTR`) in the document or an
     open shadow root, on hover after 500ms and keyboard focus, anchored by `anchorMenu` in the
     element's tree, else by coordinates; the shells' icon buttons use it instead of `title` —
     03-views §1.7, 05-shell §1.5, §6.4, 09-architecture §5. Amended by decision 222: every shell
     offers them, not both.
201. **Selectable layout items** (Defaulted; see 157). Grid tiles, board tiles, calendar items
     and timeline bars take the list-row gestures: Ctrl/Cmd-click toggles, Shift-click extends in
     the layout's drawn order (`layoutOrder`: a grid's tiles then its leaf rows per group, board
     lane by lane, calendar by date with a day's "+N more" cards, timeline as listed), Escape
     clears, the bulk bar acts on the selection. One capture-phase click handler on the layout
     frame selects before the item sees the click (`layoutItemAt` over the composed path, through
     the Web Components tiles' shadow roots); a plain click and drags are unchanged: list rows have
     no drag, a tile drag carries a multi-selection it belongs to (03-views §4), a drop on a board
     lane or calendar day calls `dropAction` for the dragged card only. A
     selected item is `data-selected="true"`: a tile (wherever a selected card's tile shows) and
     a calendar item get the opaque selected tint (183) and a tile the 2px `ring`; a timeline bar
     keeps its `primary` fill and takes the ring with a 1px offset. shell-common `selection.ts`,
     `layouts.ts`, `classes.ts`, all shells — 03-views §3.3, 05-shell §4.10; DS §3.2.
209. **Icons layout** (see 154, 201). The layout `icons`, in
     `LAYOUT_NAMES` (validated in core like the others) and second in `LAYOUT_CHOICES`, so any
     container (the root too), the trash and a query card can pick it; the root's default stays
     `grid`. Every item, leaf cards included, is the child icon cell of a thumbnail (80px cell, icon
     box or the type's icon view, two-line clamped title, summary badge) in auto-fill columns
     (`minmax(5.5rem, 1fr)`) across the width; no cap and no "+N more", the stage scrolls;
     `group` adds headers as in `grid`. The cell keeps the tile icon's behaviour: Open is a zoom view
     transition from the cell (each shell's tile lookup finds the stage's cells, zoom out lands on
     and focuses the cell), the card menu (right-click, Shift+F10, long press), drag and drop (edges
     reorder, the middle nests, the trash; the inset child rings), and as a layout item
     (`data-layout-item` on its Open button) the selection gestures of 201 in outline order, the
     selected cell taking the ring and the selected tint. No roving tab stop: each cell is a tab stop,
     as grid tiles are. shell-common `layouts.ts`, `classes.ts` `layoutIconGrid`, both shells —
     03-views §3.1, §3.3, 02-card-types §4, 05-shell §4.4; DS §3.12. Amended by decision 222: every
     shell, not both.
211. **Tile span layers** (see 154). A tile in a grid
     spans `cols` columns × `rows` row units. Configuration resolves in layers, each over the one
     before: framework defaults, the mount option `tiles` (212), the card type (213), the
     container's grid layout options (`packing`, `column`, `row`, `gap`, `maxCols`, `maxRows`,
     `spans: "on" | "off"`, `childSpans`; in its data, so they export, import and sync), the
     card's override (214). A tile's span: the card's `tile` → the parent's `childSpans` entry →
     the type's `tileSpan` → 1×2, clamped by the type's `tileSpans`, the container's and the
     mount's maxima, then fitted to the grid's measured columns by `tiles.clamp`. A layout outside
     `tiles.scope.layouts`, a docked container's grid without `scope.docked` and `spans: "off"`
     draw 1×2. One resolver, core `resolveTileSpan` (core/tiles.ts), for all shells and the tool;
     the map is `childSpans` (not `spans`, which is the on/off switch) — 03-views §3.1,
     02-card-types §1; DS §2.4.2.
215. **`ctx.tile`**. A thumbnail's context gets
     `tile: { cols, rows, width, height }`, its resolved span and pixel box, read-only; built-in
     thumbnails adapt to it (container icon count, note line clamp, query rows, activity and
     shortcuts rows, file preview) — 03-views §1.1.
217. **Row fit `fit`** (default `row`). Grid tile
     option `fit: "row" | "none"`, on the mount option `tiles` (default `row`) and a container's
     grid options (over the mount's); `none` keeps the plain row flow (tiles wrap, holes kept).
     A container's Settings layout picker (all shells) offers it on Grid as "Fit to rows"
     (Default / Fit rows / Keep sizes) beside "Packing" (Default / In order / Fill gaps); Default
     removes the key so the mount's `tiles` value applies. `row` draws a grid's
     tiles in row bands: a band starts with the next tile once the one before is full, takes that
     tile's rows as its height and its columns (at most the grid's), and every further tile in it
     is drawn at the band's height and narrowed to the columns still free, so no tile wraps and
     every band but the last is full width (no holes; `packing` has nothing left to fill). Drawn
     only: stored spans, `setTile` and the Size menu are unchanged, and a tall tile after a short
     one draws short. Follows the measured column count like `clamp`; a grid that doesn't honour
     spans ignores it. Core `fitTileRows` (core/tiles.ts) over the resolved spans, shell-common
     `tileSpansIn` for all shells; grids carry `data-fit`; the columns stretch in both modes
     (218) — 03-views §3.1, 05-shell §1.6; DS §2.4.2.
218. **Symmetric grids.** A tile grid (stage, bin, dock) has as many columns as fit at least
     `column` (288px) wide, stretched to share the whole width (`repeat(auto-fill,
     minmax(column, 1fr))`), its tiles filling their area (`--chlorofil-tile-width: 100%`), in
     both `fit` modes: no leftover strip at any width; a column grows by at most (column + gap) ÷
     count. The stage body and the dock body reserve the scrollbar on both edges
     (`scrollbar-gutter: stable both-edges`): no layout shift when it comes or goes, and equal space
     on both sides of the grid. Top and bottom match too: the scroller publishes its padding
     (`--chlorofil-scroll-pad`, stage 24px, dock 16px) and a layout's frame repeats it at its bottom
     as padding cancelled by a negative margin, as a long layout overflows the `min-h-0` view boxes
     and the scroller's own bottom padding is then not scrollable — 05-shell §1, DS §2.4.2.
257. **Tile shapes** (Defaulted; see 211, 213, 214). A closed set `TileShape = "rect" | "circle" |
     "pill" | "hexagon"`; free paths stay a view's job. Layers as spans: the card's `tile.shape`
     → the parent's grid option `childShapes` entry → the type's `tileShape` → `rect`; a shape
     outside the type's `tileShapes` (default `[tileShape]`, must hold it; `tileShape` defaults to
     the first of them, else `rect`) is skipped; a grid that
     does not honour spans draws `rect`. The aspect is the span's: the framework does not square
     a circle, a type limits its `tileSpans` for that. `workspace.card.setTile { shape? }`
     (extends 214): outside `tileShapes` `invalidArguments`; stored by `tiles.storage` (`card`:
     `CardNode.tile.shape`, a card without `tile` storing the base span it had; `parent`:
     `childShapes`); equal to the layer below = not stored; a reset of the span keeps it. Core
     `resolveTileShape` (core/tiles.ts) for all shells and the tool; persisted, synced and
     exported inside `tile` and `layoutOptions` (contract `TileSpan.shape`) — 02-card-types §1,
     §2.1, 07-commands.
258. **Shape rendering** (Defaulted). The frame keeps the rectangular grid box (placement,
     reorder line, nest and selection rings, drag ghost, resize outline, zoom) and, for a
     shape other than `rect`, loses its own surface: `::before` draws it 3px in (ellipse and
     round ends by `border-radius` with the border, hexagon by a `clip-path` polygon through a
     Tailwind arbitrary value with a drop shadow), `::after` the focus ring along the shape. The
     frame takes no pointer events, the surface and content do, so the hit area is the shape. Its
     padding insets bar and view box to the shape's safe box (circle 14.65% per axis, pill
     14.65% of the short side, hexagon 25% of the width per side); `ctx.tile` adds `shape` and
     `safe` (the insets in px, core `tileSafeInsets`), so built-in views need no shape code.
     The Size submenu lists the type's shapes when it has two or more. shell-common
     `tileShapeFrame`, all six shells — 05-shell §1.6.1, §3.1, 03-views §1.1; DS §2.4.2.
259. **Tile breakpoints** (Defaulted). `tiles.breakpoints`: name → least grid content width in px
     (or `{ min, maxCols? }`), `true` = `{ sm: 600, md: 900, lg: 1200 }`; absent = none (every grid
     at `base`, no `breakpoint` in calls). Each
     grid measures its own width (container, not viewport) in the ResizeObserver that counts its
     columns, takes the largest breakpoint reached, else `base`, carries `data-tile-breakpoint`
     and passes it in its `TileGrid`; `ctx.tile.breakpoint`. A breakpoint's `maxCols` caps spans
     there (else the next smaller one's, else the mount's). `canvas` grids use `base` (G7) —
     05-shell §1.6.2.
260. **Spans per breakpoint** (Defaulted; extends 211, 214). Each span layer (`CardNode.tile`, a
     `childSpans` entry, the type's `tileSpan`) is `{ cols, rows, bp?: { [name]: { cols, rows }
     } }`, its `cols` / `rows` the `base`. Resolution: the first layer present (211's order),
     then within it the active breakpoint's entry, else the next smaller one's, else its base;
     then the clamps. `setTile { breakpoint? }`: a configured name or `base`, else
     `invalidArguments`; omitted = the grid's active breakpoint (`RegistryOptions.tileBreakpoint`,
     the shell's lookup of the tile's grid; `base` without one). An edit lands on that breakpoint
     only (`bp[name]`; a card without an override stores the base it had), a reset at a name
     drops its entry, at `base` the whole span. The resize handle and Size submenu pass the
     breakpoint explicitly ("For this width") — 02-card-types §1, 05-shell §1.6.2, 07-commands.
219. **Wording keys everywhere.** Every word a shell or built-in view shows comes from `ShellStrings`
     (all shells): the container's views are worded like the other built-ins
     (`registerWordedViews`; empty states `workspaceEmpty` / `containerEmpty`), the Settings rows
     (`settingsUuid` … `settingsChildCount`), the quick switcher's command side (`noCommandsMatch`,
     `commandsSection`, `contentSection`, `switcherCurrent`, `commandBack`, `commandRun`,
     `commandFailed`, `fieldChoose` / `fieldMissing` / `fieldNotNumber` / `fieldProblem`),
     `binDelete`, `appAddPlaceholder`. Card type names: `typeNames` by type (`typeLabel`,
     `typeNameOf`) wherever the shell shows a type's label; a new card's stored auto-title still
     comes from the definition's `label` (core). Command titles stay `commandTitles`, refusals
     `refusals` by code. The UI primitives keep English prop defaults; every shell call site passes
     the key. Dev hosts: `?strings=<json>` — 05-shell §1.2.
220. **Framework-neutral built-ins**. Every built-in card type's views are framework-free DOM on
     the view contract (03-views §1), worded by `ShellStrings`, written once and mounted by all
     shells; no built-in needs React. Verified by a React-free Web Components host page, framework
     demo pages and a packaging check that `elements`, `vue`, `svelte`, `solid`, `lit` and `core`
     carry no React — 02-card-types §4, 03-views §1, 09-architecture.
221. **Locale and plural forms.** Mount option `locale` (BCP 47, all shells; default the
     browser's): the medium and short dates, the table preview's stamps and the calendar's month
     and weekday names format in it, and plural blocks choose by its `Intl.PluralRules`. Any
     wording template may hold ICU-style plural blocks,
     `{n, plural, =0 {…} one {# …} few {# …} other {# …}}` (`=N` first, then the locale's category,
     then `other`; `#` the number); a count key pair (`trashItemsOne` / `trashItems`) uses the
     plural key's block when it has one, so a translation gives every form in one key while the
     English pairs stay. The latest mount sets the page's locale (`setShellLocale`). Dev hosts:
     `?locale=` — 05-shell §1.2.
222. **Native shells per framework.** Full shells in Vue, Svelte, Solid and Lit beside React and
     Web Components, at full 05-shell parity, on a headless shell core (framework-free controllers
     in `shell-common`) that React and Web Components share; idiomatic wrapper packages around the
     WC shell for every framework; Angular uses the Web Components shell (no Angular dependency).
     `.vue` SFCs and Solid JSX through their Vite plugins. One set of e2e suites is the conformance
     gate for every shell — 05-shell, 09-architecture.
223. **Docked panel in `cards`** (see 05-shell §1.2, §2.3). At ≥ 1024px the navigation panel docks
     in both layouts (`core/panel.ts`: mode by width only); in `cards` it is a card left of the
     stage card (`card` surface, radius `card`, `shadow-sm`, the 8px gap the dock keeps on the
     right), in `classic` the receding sidebar. Below 1024px both overlay. `cards` keeps its open
     state in `ui.panelVisible`, default closed; the hover peek still floats — 05-shell, DS §2.5.
224. **Jumps slide in tree order**. A jump whose ends are the same box (no tile of the target on
     the stage) slides the stage body's old and new images across the box, in depth-first tree
     order: later → in from the right, earlier → in from the left; siblings and cards under other
     parents alike. Zooms to a tile and zoom out do not slide; without view transitions or under
     reduced motion the fallbacks of 184 apply — 02-card-types §1 "Motion".
225. **Zoom in to the content area.** A zoom in ends on the stage body's content
     area, not its outer edge: inside its padding and scrollbar gutters (the content's left, the
     padding's top, the same inset on the right), down to the lowest point the body can be seen,
     less its bottom padding. The stage's image is drawn unscaled, offset by the padding, inside
     that box. Zoom out and jumps keep the whole body — 02-card-types §1 "Motion". Superseded by
     decision 292: a zoom in ends on the whole stage body.
226. **Zoom in shows the new card early** (its 15% timings amended by decision 292). The stage's
     content fades in over the first 15% of a zoom in (drawn unscaled, so the growing card uncovers
     it without stretching). The chrome marked `data-zoom-swap` (React: stage title bar, `classic`
     top bar, navigation panel; Web Components: the stage title bar, inside the scoped transition)
     is its own layer that swaps old for new in one frame, at 15% on a zoom in, at once otherwise,
     instead of riding the page snapshot to the end; no cross-fade (two texts never overlap). The
     Web Components stage keeps its title bar node across the frame's rebuild and refills it, as a
     scoped transition aborts when a named element is removed in its update — 02-card-types §1.
292. **A zoom in grows one card into the stage.** A zoom in from a tile, at any depth, takes
     320ms `cubic-bezier(0.2, 0, 0, 1)`; other zooms keep `transition-state`. The moving card's
     fill, border ring and corner radii start as the tile's and end as the stage body's (its
     background, the stage frame's corners), so it lands as the stage instead of dissolving into it.
     A zoom in ends on the whole stage body, not its content area, so no padding ring snaps in. The
     tile's image fills the growing card and fades out by 20%, the stage's fades in from 12% to 50%,
     and the chrome swaps at 30% — 02-card-types §1.
227. **Shell conformance spec** (phase F0 of decision 222). The feature × shell matrix and the DOM
     contract the e2e suites query (data-* hooks, ids, roles, accessible names, ARIA states) are a
     spec file of their own, `specs/spec/10-shell-conformance.md`, not a section of 05-shell,
     collected from what the suites query in the React and Web Components shells; it adds no
     behaviour. A native shell's host page
     exposes `window.__chlorofil` as the React host does, renders in the light DOM or open shadow
     roots only, and need not carry the hooks only one shell has (10-shell-conformance §3.10);
     shared checks locate those by role and name — 10-shell-conformance.
228. **Host page registry** (phase F0 of decision 222). `chlorofil-os/test/e2e/hosts.mjs` maps a shell
     name to its host page (path under the dev server, page file, mount entry); `react` and `wc`
     are registered and a native shell adds one entry. Suites take a page by name
     (`hostPage(name)`), never by path. `E2E_SHELL` takes any registered name or a comma-separated
     list: the shell-generic suites (`motion`'s scale blocks, `panel-resize`, `tiles`) run on
     those hosts, on `react` and `wc` when it is unset; an unregistered name ends the run with
     exit code 2 instead of running no checks — 10-shell-conformance §1.
229. **Controller interface** (phase F1 of decision 222). A shell feature's logic is a framework-free
     controller in `shell-common` (`controller.ts`): `snapshot()` (the same object until the state
     changes), `subscribe(listener)` and `start()`, which attaches store watches, tools and timers
     and returns the stop; creating one has no side effect and a stopped one starts again. A
     controller reaches the workspace only through its `ShellContext` (`store`, `registry`,
     `layout`, `config`): it reads the store and changes workspace state only by a `ui` tool call;
     its snapshot is presentation state, never persisted. No DOM in the interface: what a
     controller needs from the page comes through its options, which the shell fills in.
     Controllers are unit-tested in `test/unit/shell-common/` under decision 109's rules (Node, no
     DOM, no framework), importing core, shell-common and lib — 09-architecture §1.2.
230. **Controller effects after render** (phase F1 of decision 222; see 229). A controller effect
     that needs the shell's rendered DOM (keyboard focus after the panel opened or hid) is not run
     from the state change but from the controller's `settle(page)` method, which the shell calls
     once it has rendered the current snapshot (React: an effect; Web Components: after its draw),
     passing the DOM moves as `page`; the controller compares with the snapshot of the last call and
     decides which move runs. Callbacks whose element exists before the
     controller starts stay creation options (the dock's focus moves). Feature controllers are
     flat files `shell-common/<feature>Controller.ts` (a subfolder cannot import its parent under
     the ESLint boundary) — 09-architecture §1.2.
231. **Bindings read a core source** (phase F2 of decision 222; see 229). The
     subscribe / snapshot shape is core's `SnapshotSource` / `StartableSource`
     (`core/snapshot.ts`, with `watchSnapshot`), which `Controller` extends, so a framework binding
     imports core alone (the 09-architecture §1 boundary) and serves every controller. React:
     `useControllerSnapshot`, `useControllerSelect`, `useControllerStart` (passive or layout
     effect, `restartOn`) and `useControllerWatch` (a slice change without a re-render) in
     `bindings/react.ts`. Binding unit tests live in `test/unit/bindings/` (Node, no DOM; React
     through `react-dom/server`) — 09-architecture §1.2.
232. **Vue controller composables** (phase F2 of decision 222; see 231).
     `bindings/vue.ts` binds any controller with `useControllerSnapshot` and `useControllerSelect`
     (a `shallowRef`, the slice set only on a change), `useControllerStart` and
     `useControllerWatch`, each released by `onScopeDispose`. `useControllerStart` starts in
     `onMounted` inside a component (a server render starts nothing) and at once in a bare effect
     scope; `restartOn` is a Vue watch source (ref or getter), restarting a running controller
     before the next render. No server-snapshot option. The tests mount components through Vue's own
     `createRenderer` over plain objects, no DOM or test dependency — 09-architecture §1.2.
233. **Svelte controller stores** (phase F2 of decision 222; see 231).
     `bindings/svelte.ts` binds any controller with stores, read as `$value`:
     `controllerReadable` (the snapshot) and `controllerSelect` (a slice, notified only on a
     change), subscribed to the controller only while the store has subscribers; the runes form
     is `controllerState(source, select?)`, Svelte's own `fromStore` over the same store
     (`.current`), so no `.svelte.ts` module and no compiler step in the binding.
     `controllerStart` (option `restartOn`, a store) and `controllerWatch` return their stop for
     `onMount` or `$effect`, which a server render does not run. The tests drive the stores
     through the store contract in Node; a compiled component is not covered (no compiler plugin
     in the Vitest config) — 09-architecture §1.2.
234. **Solid controller accessors** (phase F2 of decision 222; see 231).
     `bindings/solid.ts` binds any controller with the React / Vue names, called under a Solid
     owner and released by `onCleanup`: `useControllerSnapshot` and `useControllerSelect` return
     an accessor (`from`; the slice set only on a change), `useControllerStart` starts in
     `createEffect(on(restartOn, …))` (after the first render, none in a server render; a
     `restartOn` accessor change stops and starts it), `useControllerWatch` runs on a slice change.
     Vitest aliases `solid-js` to its browser build (`solid-js/dist/solid.js`): Node's export
     condition picks the server build, whose effects never run. The tests run the accessors under
     `createRoot` with `createRenderEffect` as the reader; a compiled JSX component is not covered
     (no Solid compiler plugin in the Vitest config) — 09-architecture §1.2.
235. **Lit reactive controllers** (phase F2 of decision 222; see 231).
     `bindings/lit.ts` binds any controller with reactive controllers added to their host at
     construction, attached while it is connected: `ControllerState(host, source, select?)` holds
     the snapshot or a slice in `value` and requests a host update only on a change (a change while
     disconnected is taken on reconnect); `ControllerStart(host, source, { restartOn })` starts in
     `hostUpdated` (after the first render; none in a server render), stops on disconnect, requests
     an update on connect so a reconnect starts it again, and restarts when the `restartOn` getter's
     value changes after an update; `ControllerWatch` runs `onChange` on a slice change while
     connected, with no update. The tests drive a plain `ReactiveControllerHost` with
     `ReactiveElement`'s call order in Node; a real `LitElement` host is not covered (a custom
     element needs a DOM) — 09-architecture §1.2.
236. **Vue shell frame** (phase F3 of decision 222). `src/shells/vue/` is `.vue`
     components (`<script setup lang="ts">`, runtime prop declarations, so no prop type is
     resolved across files) whose logic sits in typed `.ts` modules beside them (`shell.ts` the
     shell model, `stage.ts`, `tiles.ts`, `views.ts`), as `tsc -b` types a `.vue` import through a
     module shim and checks no template (no vue-tsc), and ESLint lints only the `.ts` files (its
     layer block: Vue alone among the frameworks; core, lib, shell-common, builtins,
     `bindings/vue` and itself). `mountChlorofilVue(element, options)` takes `mountChlorofil`'s
     options and returns its `ChlorofilMount`, plus `iconResolver` (SVG markup per icon name, as
     the Web Components shell's; no icon library in `@chlorofil-os/vue`). The mount's
     framework-free half (types, root check, boot, page holds and leave guard, the mount's custom
     properties, the handle, `window.__chlorofil`) is `shell-common/mountRuntime.ts`, which
     `mountChlorofil` runs too; `builtins/register.ts` registers the built-ins for both. Shell
     parts reach components as a `shell` prop (no provide / inject); a view's `ctx.mountLayout`
     and `ctx.mountChildIcons` elements are teleport targets. Host page
     `test/e2e/fixtures/host/vue.html`, registered as `vue` (decision 228) — 09-architecture §7,
     10-shell-conformance §1.
237. **Vue shell parity marks** (phase F3 of decision 222). The Vue column of the feature × shell
     matrix says `yes` for a row at parity, which the shared suites on the `vue` host page prove.
     The Vue shell starts the shared `createKeysController` with the shell and draws the toast stack
     (joining the open modal dialog, decision 196), the bell and the inbox as the React shell does,
     from the shared controllers — 10-shell-conformance §2.
238. **Native wrappers** (phase F4 of decision 222). `src/wrappers/` holds
     `<chlorofil-workspace>` as a Vue component (`defineComponent` with a render function, emits),
     a Svelte 5 component (`ChlorofilWorkspace.svelte`, lowercase callback props, typed in
     `svelte.ts` as `Component<Props, Exports>`), a Solid component (no JSX, callback props
     `onX`, `ref`) and a Lit element `<chlorofil-lit-workspace>` (reactive properties, the element
     in its light DOM, no styles of its own), on a framework-free `workspace.ts` (the inputs,
     their attribute text, identity-checked property sets, the events' camelCase names). Inputs
     are on the element before it is inserted, so it starts once; a property is set again only on
     an identity change. They register no card types. Each ships in its framework's package and
     imports the element from `@chlorofil-os/elements`, a dependency of `vue`, `svelte`,
     `solid` and `lit` (`scripts/packages.mjs` `externals`), so a page holds one copy of the Web
     Components shell; `svelte` compiles its `.svelte` file with `@sveltejs/vite-plugin-svelte`.
     Demo pages `test/e2e/fixtures/host/wrappers/`, host names `wc-<framework>` (decision 228),
     suite `wrappers-criteria` — 09-architecture §1, §5.5, §7, 10-shell-conformance §1.
240. **Svelte shell** (phase F5 of decision 222). `src/shells/svelte/` is Svelte 5
     runes components (`$props`, `$state`, `$derived`, snippets for slots, callback props for
     emits) whose logic sits in typed `.svelte.ts` modules beside them (runes in TypeScript,
     type-checked by `tsc -b` and linted, compiled by `@sveltejs/vite-plugin-svelte`'s module
     pass), on the Svelte binding (decision 233: `controllerState`, `controllerStart`,
     `controllerWatch`, `workspaceReadable` through `fromStore`); `.svelte` files are compiled
     but neither type-checked nor linted. The framework-free parts the native shells share are in
     `shell-common`: the shell model (`nativeShell.ts`, `createNativeShell` with the framework's
     render flush, Vue's `nextTick`, Svelte's `tick`), the menu entries (`menuEntries.ts`) and the
     switcher rows (`switcherView.ts`); the Vue shell re-exports them under its own names. A
     view's handed-over elements (`ctx.mountLayout`, `ctx.renderTile`, `ctx.mountChildIcons`) and a
     menu's host get the shell's content moved in by an attachment (`dom.ts` `portal`) from inside a
     wrapper that stays in place, since a Svelte block removes its DOM as a node range and must not
     end on a moved node; an overlay's exit copy is taken by
     an `out:` transition while it is still shown (Svelte removes a block's DOM before its
     teardowns run), a tile's in `onDestroy` (its content is still there, as in the Web
     Components shell's `disconnectedCallback`). `svelte.config.js` filters
     `state_referenced_locally` (a component's `shell` and a keyed row's id are read once by
     design) and `a11y_*` (the DOM is the conformance contract) in this shell only.
     `mountChlorofilSvelte` ships in `@chlorofil-os/svelte`; host page
     `test/e2e/fixtures/host/svelte.html`, registered as `svelte` (decision 228); the native shells'
     own checks are `test/e2e/native-shell.mjs`, run per shell by `vue-shell-criteria` and
     `svelte-shell-criteria`; CI runs the shell-generic suites with `E2E_SHELL=svelte` as with
     `vue` — 09-architecture §7, 10-shell-conformance §1, §2.
241. **Solid shell** (phase F5 of decision 222). `src/shells/solid/` is Solid JSX
     (signals, memos, `Show` / `For` / `Switch`) on the Solid binding, compiled by
     `vite-plugin-solid` for that directory only (`vite.config.ts` `SOLID_JSX`; the React plugin
     excludes it; no Solid hot reload). `mountChlorofilSolid`, host page
     `test/e2e/fixtures/host/solid.html` registered as `solid` (decision 228), `solid-shell-criteria`
     via `test/e2e/native-shell.mjs`; CI runs the shell-generic suites with `E2E_SHELL=solid` —
     09-architecture §7, 10-shell-conformance §1.
242. **Native shells are written against the contract.** Behaviour is in `shell-common`, the DOM
     contract is 10-shell-conformance and one suite set runs on every host; no shell is a template
     for another, each is idiomatic in its framework — 10-shell-conformance.
244. **Shell CI, size budgets, per-package framework** (phase F6 of decision 222). CI runs the
     shell-generic suites on each native shell's host (`vue`, `svelte`, `solid`, `lit`, two shards
     each); React, `wc` and every `<shell>-shell-criteria` suite run in the default shards.
     `scripts/size-budget.mjs` (in `check`) sums the gzip -9 size of each shell package's built
     `dist/**/*.js` against a budget of the measured size plus ~10 % (budgets now per 296).
     `scripts/package-frameworks.mjs` (in `check`, see 220) fails when a package's `dist` or
     manifest references a framework other than its own; `core` and `elements` own none.
296. **Size budgets re-baselined** (Defaulted; amends 244). The assistant composer (286–291) put
     the native shells 2–3 KiB over 244's budgets; the 244 rule is applied again to the sizes
     measured with it (react 227.0, elements 240.3, vue 247.8, svelte 257.2, solid 248.2, lit
     238.8 KiB): react 250, elements 264, vue 273, svelte 283, solid 273, lit 263 KiB. The built-in
     types stay bundled in each package: an app loads one shell package, so a shared copy would save
     it nothing, and importing them from `@chlorofil-os/elements` would load the Web Components
     shell into native-shell apps.
261. **Tab close action**. Closing a stage tab trashes the child by default;
     `layoutOptions.close: "delete"` deletes it instead (03-views §3.1). Per container, set in its
     Settings; the dock's tabs always undock.
263. **New card button on the tab strip**. The container's Plus after the tabs; the added card
     becomes active. On by default; `layoutOptions.newTab: false` hides it, per container in
     Settings. Not in a dock card (it takes no cards).
262. **One docked card, no strip**. A dock card with a single link shows the card's view without
     the tab strip, and the dock's title bar is that card's (number, title, menu); the strip and
     the "Dock" title return from the second tab. The dock card's tabs run edge to edge under the
     dock's title bar (no inset body).
245. **`tabs` layout**. A `LayoutName` for any container, stage or dock: children as tab tiles in a
     `tablist` strip, the active child's full view in the `tabpanel`; `layoutOptions.active` (unset
     = first), written by `workspace.card.setData`; ←/→, Home/End, Enter/Space, Delete; reorder by
     `orderKey`. Defaults: no tab limit, overflow to a "+N" menu; tab = compact tile ~32px;
     removing the active tab activates the right neighbour, else the left — 03-views §3.1,
     10-shell-conformance §3.6, DS §3.12.
254. **`canvas` layout** (Defaulted; phase canvas C0, goal G5, G7). A `LayoutName` for any
     container: each child tile at a stored cell position, overlap allowed. Positions live in the
     parent's `layoutOptions.positions: Record<CardId, { x, y, z? }>` (integers; `x`, `y` 0–999
     grid cells from the top-left, `z` ≥ 0, default 0), so they ride `setData`, undo, history,
     export, import and sync with no new model field; not per breakpoint. A tile spans its
     resolved span (211; the `base` one once breakpoints exist, G7) at its cell; a canvas honours
     spans whatever `tiles.scope.layouts` says (only `spans: "off"` draws 1×2). A child without
     an entry is auto-placed, drawn only: tree order, each at the first free cell (row by row,
     4 columns wide or its own width when wider) its span fits without covering a stored or
     earlier auto-placed tile. Overlapping tiles stack by `z`, then tree order; reading, Tab and
     selection order stay tree order. Entries of cards no longer children are ignored and
     dropped by the next `setPosition`. Core `core/canvas.ts` (`canvasPlacements`), one
     resolution for all shells and the tool; leaf children stay rows under the canvas (156) —
     03-views §3.1, 05-shell §1.7.
276. **Table rows always have a title column** (Defaulted). `layoutOptions.columns` (and a saved
     view's `columns`) that name no `{ meta: "title" }` column get it first, the rest in the
     author's order: the title cell's button is a table row's only mouse Open. The Settings columns
     editor shows the same list and offers no Remove for the title column; moving it stays free —
     03-views §3.1.
299. **`ctx.workspaceId`** (Defaulted; calc-v2 A-2). Every view context carries `workspaceId`, the
     id of the workspace its card belongs to (every workspace has one since 250), so an application
     that tags its domain requests with their workspace need not parse `#/w/<ws>` — 03-views §1.

## 04 Facts and query

9. **Rollups.** Through child summaries only, no cross-card writes; a container sums numeric facts,
   types aggregate the rest (148); across references per 152 — 04-facts-query.
10. **Path context.** Plain `ctx.path` array with `provideContext` data; no framework context —
    04-facts-query.
11. **Strict tree, reuse by reference.** One parent per card; reuse through references (151) and the
    `link` type — 04-facts-query.
112. **Read provision.** `ctx` reads other cards' meta and summary (with facts) in the read scope;
     never another card's `data` — 04-facts-query.
137. **`ctx.read` / `ctx.query` / `ctx.watch`.** On thumbnail and full contexts (an icon reads
     nothing); synchronous selectors, not logged; `CardRead = { meta, summary, location }`; refusals
     as values (`notFound`, `outsideScope`, `alreadyInTrash`, `alreadyArchived`, `invalidArguments`,
     `unmounted`) — 04-facts-query.
138. **Read scope default.** The card's own subtree; results never include the scope root or the
     reader; assistant types read their parent's — 04-facts-query (forms: 153).
139. **Query shape.** `types`, `ids`, `under`, `where` (149, ≤ 10), `sort`, `group`, `refersTo`,
     `limit` 1–500 (default 100); default outline order; bin items and templates' contents skipped;
     `{ items, total }`; `workspace.card.query` takes `cardId` for `under`, R, U A E, client-only —
     04-facts-query, 07-commands.
140. **Live results.** `ctx.watch(query, listener)` fires after a result change (unchanged items keep
     identity), not at once; ends with the mount; React `useCardQuery` — 04-facts-query.
142. **Iframe apps read no other card.** No `AppBridge` read; `workspace.card.query` not exposed to
     `iframe` or `card:` callers — 04-facts-query, 07-commands.
148. **Facts are any JSON.** Including `{ ref: CardId }`; the container rollup sums numbers only —
     04-facts-query.
149. **Filters on any JSON.** `eq`, `ne`, `in`, `exists`; `lt` / `lte` / `gt` / `gte` on numbers and
     strings (ISO dates compare as strings); `sort` and `group` by fact or meta — 04-facts-query.
152. **Rollups across references.** A type with `reads: ["refs"]` gets `env.refs` (`RefRead` per
     referenced card) in `summarize(data, children, env: SummaryEnv)`, recomputed when they change;
     `reads: ["query"]` + `queryOf` give `env.matches` (155) — 04-facts-query, 02-card-types.
153. **Read scope forms.** `readScope: "subtree" | "parent" | { ancestor: type }`; reads through
     references outside the scope allowed with a grant on the target — 04-facts-query.
155. **Saved views.** The `query` type persists filters, sort, group, layout and columns; its icon
     badge is the live count — 04-facts-query, 02-card-types.
163. **Time.** `summarize` receives `env.now`; a summary may set `wakeAt` (ISO) to be recomputed
     then; a type's `onWake: "<action>"` is called at wake, so a scheduled trigger calls a tool,
     not only notifies — 04-facts-query, 02-card-types, 07-commands.
269. **Query paging by `offset`.** `CardQuery.offset` (integer ≥ 0, default 0) skips that many
     ordered matches: `items` are [`offset`, `offset + limit`), `total` stays uncut, `groups`
     partition the page; on `ctx.query`, `ctx.watch`, `queryCards`, layout sources and
     `workspace.card.query` (client-only, so no contract change). An offset, not a cursor: a query
     runs synchronously over one snapshot in a deterministic order — 04-facts-query §3.2,
     07-commands §5.
277. **Opt-in rollup facts** (Defaulted; narrows 148). `CardTypeDef.rollupFacts?: string[]` names
     the number facts a parent `container` sums from that type's cards (a rank or a percentage
     summed is meaningless, and the container cannot tell it from a count); absent, every number
     fact. A container child passes its own sums through, and a
     type with its own `summarize` aggregates as it likes; registration refuses a non-string list —
     02-card-types §2.1, 04-facts-query §1.2.
302. **Non-sum rollups** (Defaulted; extends 277; calc-v2 A-4). A `rollupFacts` entry is a fact
     name (summed) or `{ fact, op }` with `op` `sum` | `min` | `max`; `min` / `max` keep the least
     or greatest number or string (ISO dates as strings, 149; numbers rank below strings), other
     values stay out. A fact's op is one across the registry (`rollupOpOf`; registration refuses a
     second type giving it another op), so a container rolls up a container child's `min` with
     `min` and the value reaches any depth. Core `rollUpFacts(children)` is the container's rollup,
     exported for a type's own `summarize`. Generic over facts: no domain keys — 04-facts-query
     §1.2, 02-card-types §2.1.

## 05 Shell

1. **Single stage** with one global pointer, no modal stacking — 05-shell.
3. **Escape zooms out one level**; icons stay primary — 05-shell; DS §0.
4. **Panel visibility** global; closed by default in `cards`, docked open in `classic` — 05-shell.
5. **Semantic tokens**, light and dark, dark default (`.dark` on `<html>`); `prefers-color-scheme`
   followed only when the user picks System — 05-shell.
12. **Hash deep links** `#/c/<uuid>`; every focus change pushes, zoom-out included — 05-shell.
    Amended by decisions 107 and 250: `#/w/<ws>/c/<uuid>` is the canonical form.
13. **Key ownership**: innermost app, then app modals, then shell — 05-shell.
18. **Delete** confirms unless a pristine leaf; focus repairs to the parent — 05-shell.
20. **Move** by drag and the Move picker; drop zones 25/50/25 — 05-shell, 03-views.
22. **Ctrl/Cmd+K** search palette — 05-shell.
30. **Theme contract.** CSS custom properties with shadcn/ui names and format; Tailwind is the
    reference shell's implementation, shipped as the `chlorofil` preset — 05-shell.
55. **Command palette** = search plus `>` command mode; switcher and Recent are navigation's —
    05-shell.
57. **Copy and duplicate.** `copy` action, deep copy with fresh UUIDs, own subtree allowed,
    `copyData` hook, references re-pointed inside the subtree, " (copy)" only in the same parent;
    Ctrl/Cmd+D, Copy-mode picker, Alt-drop, palette; plain creates on the wire — 05-shell, 01-model.
59. **Shell layouts.** `cards` default (stage card fills the viewport; title bar holds `[≡]`,
    breadcrumb, title, toolbar, workspace menu `[⋯]`); `classic` top bar + sidebar; `ui.shellLayout`
    and option `layout: { default, userCanChange }` — 05-shell. Amended by decision 223: the panel
    docks in `cards` too at ≥ 1024px.
62. **Navigation.** One panel (overlay in `cards` and `classic` < 1024px, docked ≥ 1024px):
    header, Jump to…, Pinned, Recent (10 kept, 5 shown), Cards tree; `Ctrl/Cmd+\`, hover peek, crumb
    menus, one card menu (`⋮`, right-click, Shift+F10, long-press), quick switcher; Alt+↑, Alt+, /
    Alt+., Ctrl/Cmd+[ / ] — 05-shell. Amended by decision 223: docked at ≥ 1024px in both layouts,
    an overlay below.
64. **Tailwind-only styling.** No hand-rolled CSS; index.css holds only directives and token blocks;
    shadcn token names, `--chlorofil-*` only with shadcn fallbacks; any shadcn theme or Tailwind kit
    works alongside; `className` appended via `cn`; `--radius` 0.75rem — 05-shell; DS §1, §4.
66. **Pins not merged across tabs** (Defaulted); `ui` follows the storage rule — 05-shell.
67. **Never-usable controls hidden.** (a) Unavailable now: disabled with the `canCall` reason;
    (b) never possible for the type or a permanent refusal: hidden; (c) a type may override per
    action — 05-shell; DS §2.4.7.
68. **`ui.theme` crosses tabs** (Defaulted): the one `ui` field taken from another tab's save —
    05-shell, 06-persistence-sync.
73. **Shell customisation** (Defaulted). Every option is optional; refusals keep their
    wording unless a type supplies `messages`; `controls` `"never"`; tiles `compact` 288×120,
    `regular` 288×320, `wide` 600×320; `builtInTypes: false`; `mountChlorofil(element,
    MountOptions)` — 05-shell; DS §2.4.2, §3.9. Superseded by decisions 211 to 213: tile sizes are
    spans, `compact` 288×148.
90. **The dock.** Any card docks beside the stage in the standard frame, as a tab of the slot's
    dock card (246, 247); the slot shows one, `ui.dockedCardId` (persisted, pruned, not imported);
    `ui.card.dock` / `ui.card.undock`; overlay < 1024px; mounted views: stage `full` + one docked
    `full` per slot — 05-shell.
93. **Dock rules.** Capability `canDock` (`notDockable`); a card is on the stage or docked, never
    both; the parent's tile is a "Docked" placeholder; only Undock takes it out; Escape / Alt+↑ in
    the dock do nothing — 05-shell.
100. **Small shell provisions.** Local notices (`ui`-only), shortcut sheet, activity view, Markdown export
     (whole workspace), templates (built-in singleton `templates` container copied on use), Web Push,
     `onError` hook, no telemetry — 05-shell, 06-persistence-sync. Amended by decisions 187 and 204:
     activity and shortcuts are cards.
113. **Native form controls.** Shared classes `fieldInput`, `fieldSelect`, `fieldTextarea`,
     `fieldCheckbox`, `fieldRadio` in `shell-common/classes.ts`; `@tailwindcss/forms` optional
     (`strategy: "class"`); `controlScheme` sets `color-scheme` and `accent-color` — 05-shell; DS §2.10.
118. **Single-key shortcuts can be off.** Device pref `ui.singleKeys` (`ui.singleKeys.set`) from the
     shortcut sheet and palette; Ctrl/Cmd+/ still opens the sheet — 05-shell. Amended by decision
     204: the sheet is the `shortcuts` card.
120. **Shell UI defaults** (Defaulted). Zoom animates from 96% / 104% with opacity (cross-fade under
     reduced motion); drag image is the tile in `dragPreview` classes; a failing `views.icon` falls
     back to the default icon; every malformed hash is "Card not found" — 05-shell, 03-views.
123. **Resizable dock.** 360px default, 280–640px, left-edge `separator` (arrows 16px, Shift 64px,
     Home / End, double click resets); `ui.dock.setWidth` → `ui.dockWidth`, a UI action, not
     audited — 05-shell; DS §2.3.
126. **Workspace channels in settings** (Defaulted). Listed under "Workspace channels" for a root
     owner (L4); below L4 shown while listed, hidden on 403 / 404 / 501; Edit per channel, secrets
     kept unless typed — 05-shell, 06-persistence-sync.
144. **Workspace menu fits the viewport.** Two columns from `sm` (`WORKSPACE_MENU_COLUMNS`), room
     below its button ≥ 60vh (`menuFitBelow`), scroll last — 05-shell.
181. **Tile anatomy.** Icon captions name only in 80px cells, word-boundary wrap, two
     lines then ellipsis; the number is not drawn at icon size (accessible name and tooltip keep it).
     The tile toolbar shows on hover, keyboard focus inside the tile or an open menu, always on
     `(hover: none)`, and stays in the tab order. A tile has one bar: icon, number, title,
     rollup count, toolbar; no footer — 02-card-types; DS §2.4.1, §2.4.2.
182. **UUID line off by default.** `chrome.cardIdLine` (default `false`) gates the UUID under the
     full-view title; `chrome.cardIds` keeps Copy card ID and the Settings row — 02-card-types,
     05-shell.
183. **State colours** within the shadcn contract (64): hover `bg-accent`, selected and current
     `bg-primary/10` (opaque `color-mix` on the desktop background); dark `--border` 217.2 32.6% 22%,
     distinct from `--accent`. OKLCH tokens and `light-dark()` not adopted (64, 5) — DS §1.
184. **Overlay motion and the top layer** (see 120, 144). Menus, dialogs, toasts and the overlay
     panel enter through `@starting-style` and exit where they stay in the DOM; menus are
     popovers placed by CSS anchor positioning in all shells (pointer-opened ones keep coordinates),
     React dialogs are native `<dialog>`, and zoom runs as a view transition with the 120 keyframes
     as fallback. All motion `motion-safe:`; nothing animates under reduced motion — 05-shell;
     DS §1.7.
185. **Calendar header.** The month grid has a `columnheader` row of locale short weekday names,
     Monday first; today is a filled `primary` date; a day shows 3 items then "+N more" — 03-views;
     DS §3.12.
186. **Breadcrumb forward trail.** `chrome.crumbTrail` (default `true`): after a zoom out the
     breadcrumb keeps the cards down to the deepest card visited on the current path, dimmed, after
     the current crumb; a focus off that path resets it; shell-local, not persisted. An application
     turns it off with `crumbTrail: false` — 05-shell §2.2.
187. **Activity is a card.** The built-in `activity` type (`ACTIVITY_TYPE`, data `{}`, singleton,
     no children, `{ canMoveOut: false, canCopy: false }`, never in Plus) shows the newest 50
     changes in its full view, rows in the trash's row style, and a count plus the newest change on
     its tile. `ui.activity.open` (the workspace menu's Activity) focuses it, creating it under the
     root first when none is live. Its views read `ctx.activity` (`ActivityFeed`: `list`, `subscribe`,
     `undo`), which core gives the thumbnail and full views of a card of that type from the
     shell's `ContextHost.activity` (`shell-common/activity.ts` `activityFeed`: the backend's feed
     with `features.activity`, else this device's audit log) — 02-card-types, 03-views, 05-shell.
188. **Bin layouts.** The trash's data takes `layout?` / `layoutOptions?` like a container (172);
     its Settings view holds the layout picker with "Items" (its own list, the default while
     `layout` is unset) first. With a layout its full view keeps the retention and Empty trash and
     renders the items through `ctx.mountLayout` (`source: "children"` of the trash means its
     items, newest first, neither sorted nor grouped); Restore (`workspace.card.restore`) and
     Delete permanently are on each bin item's card menu in every shell. An archive owner's
     archive stays the `ArchiveList` section — 02-card-types, 03-views, 05-shell.
189. **Tile preview.** A type's optional `childPreview(data)` (`"icons" | "list" | "table"`,
     core `CHILD_PREVIEWS`, read by `childPreviewOf`) picks how `ctx.mountChildIcons` previews the
     children in its thumbnail: the icon grid (default), compact `list` rows or a
     compact `table` (Title, Type, Changed: the `updatedAt` stamp), as many as fit, then "+N more";
     a row opens its child as an icon does. The container's data takes `preview?` (Icons removes
     it), chosen as "Tile preview" beside the layout picker in its Settings view; all shells —
     02-card-types, 05-shell, DS §2.4.2.
190. **Card move motion** (Defaulted; see 184). When the set or order of the cards a scope
     shows changes in place, tiles, icon cells and preview rows in a tile, layout items and tree
     rows glide (FLIP translate over `transition-state`, Web Animations API, measured before paint
     by a `MutationObserver`) and new ones fade and scale in from 96% over `transition-enter`;
     a leaving tile plays an exit (197), other leaving elements go at once. Scopes: the stage, the
     dock, each Web Components tile, each tree; a scope change (zoom), the first render and 300ms
     after it, the dragged card's drop, elements off-screen, > 600 tracked or > 150 moving, and
     reduced motion animate nothing. shell-common `cardMotion.ts`, all shells — 05-shell §6.3, §10;
     DS §1.7.
191. **Drag opacity** (see 120). `chrome.dragOpacity` (default 0.7) is the opacity of
     the card being dragged, `chrome.dragSourceOpacity` (default 0.3) that of the tile left in
     place, each clamped to [0, 1]. Given, the shell root carries them as
     `--chlorofil-drag-opacity` / `--chlorofil-drag-source-opacity`; unset, page CSS or the
     classes' fallback applies. `dragPreview` puts the drag opacity on the tile's children, border
     and `bg-card` fill, not on the tile: Chromium paints the drag image in the element's own effect
     state, so the element's own `opacity` does not reach the image.
     Both shells — 03-views §4, 05-shell §4.1; DS §3.3. Amended by decision 222: every shell.
192. **Spring-loaded crumbs** (Defaulted; see 186, 190). A card drag resting `SPRING_MS`
     (700ms) on an ancestor or forward-trail crumb zooms to its card as a click does (navigate,
     zoom transition, history entry), valid drop there or not; the current crumb, separators, `…`
     and non-card drags never spring. Leaving, a drop, Escape or the drag's end cancel; a quicker
     drop appends; the nest ring is the only cue. The drag continues on the new stage: Chromium
     keeps an HTML5 drag alive when its source element leaves the DOM but fires `dragend` only on
     the detached element, so `dragstart` adds a one-off `dragend` listener on the source tile
     itself. Timer and rule in shell-common `cardDrag.ts` (`crumbProps`,
     `crumbSprings`), all shells — 03-views §4, 05-shell §2.1, §2.2.
193. **Drag snap-back** (Defaulted; see 190, 191, 192). Chromium on Linux and Windows shows no
     return animation for a cancelled HTML5 drag, so the shell plays one: on a `dragend` with
     `dropEffect` "none" (Escape, released where no target accepts) or a drop no call accepts, a
     non-interactive, `aria-hidden` copy of the source tile in its drag-preview look starts where
     the drag image was (the last `drag` / `dragover` pointer position, tracked on the window,
     less the grab offset; `dragend`'s own coordinates are not used) and glides onto the tile's
     current box over `transition-state` (220ms `ease-out-expo`, Web Animations API); the source
     fade (`source`) ends when it lands, the tile fading in from the drag opacity over
     `transition-enter`. The copy is a manual popover in the tile's own tree (the document body;
     in the Web Components shell the tile's shadow root, whose adopted sheet and `dark` frame
     class it keeps), stripped of ids, roles, labels and card and drag attributes; custom
     elements and open shadow trees are copied flat, frames and media as empty boxes. None after
     a drop, under reduced motion, or with the source tile detached (a spring zoom), hidden or
     outside the viewport; a new drag lands a copy still in flight. shell-common `dragReturn.ts`
     from `cardDrag.ts`, all shells — 03-views §4; DS §1.7.
194. **Cancel returns from spring zooms** (Defaulted; see 192, 193). A drag cancelled
     (as in 193) after one or more spring zooms returns to the stage it started on. The drag
     records the focus and history position at its start and, for each spring zoom, the history
     position once its focus change lands. When every zoom pushed one entry (a new hash; with the
     Navigation API, the next index) and the history and focus are still at the last of them, the
     return goes back that many entries (`history.go`, the focus following `hashchange`), so Back
     afterwards goes where it went before the drag; otherwise (the history moved, or no hash
     routing) it focuses the origin (`workspace.nav.focus`, one new entry). Either runs as the
     change of the last spring crumb's zoom (the shells' `navigate` / `zoomTo` take an optional
     `update`), so the zoom view transition (184) plays; reduced motion navigates without it. Once
     the transition has finished (`zoomSettled`) and the dragged card's tile shows on the origin stage (up to
     500ms), the 193 copy snaps onto it from where the drag image was; no tile, no copy, the fade
     just ends. Back on the origin stage already (sprung there and back), only the history goes
     back. A drop after a spring zoom keeps the new stage. shell-common `dragReturn.ts`
     (`returnFromSprings`, `springEntries`), all shells — 03-views §4, 05-shell §2.2; DS §1.7.
196. **Toasts over modal dialogs** (Defaulted; see 184). The toast stack is a manual popover in
     the top layer; while a modal `<dialog>` is open it moves into the newest one (the rest of the
     document is inert) and shows above it, back to its place when the last one closes, so a
     toast's Undo stays clickable over a dialog. It never takes focus (a dialog's initial focus is
     set before it joins). shell-common `overlays.ts` `joinModals`, all shells — 05-shell §5.1.
197. **Tile exit** (Defaulted; see 190, 193). A leaving tile (a delete, a move out, undo
     of an add, a sync change) fades and scales out to 96% over `transition-enter` (Web Animations
     API). The shell holds an inert copy (193's copy rules,
     shell-common `inertCopy.ts`) as the tile leaves, before its content is torn down: the Web
     Components tile from its `disconnectedCallback` (not inside a card's teardown: a zoom or a
     redraw), the React tile from a layout-effect cleanup (`useExitCopy`). The scope whose
     observer sees the tile removed shows the copy (`aria-hidden`, inert, no pointer input,
     `data-card-exit`) absolutely placed in the element it left, at the tile's last measured box,
     and removes it when the exit ends. None when the tile's key is still shown (a move in place
     or a redraw), for the dragged card on its drop, on a scope change or in its settle window,
     off-screen, above 150 at once, or under reduced motion. Icon cells, preview and layout rows
     and tree rows still go at once. shell-common `cardMotion.ts` (`holdExit`), all shells —
     05-shell §6.3; DS §1.7.
205. **Hash navigation zooms** (Defaulted; see 184). A `hashchange` that moves the focus within
     the active workspace (Back, Forward, a pasted or typed card URL; in, out or a jump) runs as the
     same zoom view transition as in-app navigation: the inner card's tile morphs into the stage and
     back instead of the stage body playing `zoomMotion`. Core stays
     shell-free: `HashSyncOptions.navigate(targetId, focus)` (`core/browser/history.ts`) receives
     the focus dispatch, which skips itself once the hash has moved on (a later Back / Forward
     wins); the React shell runs it through `actions.navigate`, the Web Components shell through the
     stage's `zoomTo` (its `scope`), both ending in `zoomEnds` / `zoomTransition`. The target is the
     card the stage will show (a bin item's bin). The first hash on load, share links, the docked-card
     and not-found rewrites and a switch to another workspace focus without a zoom; reduced motion
     and no `startViewTransition` fall back as 184 — 02-card-types §1, 05-shell §2.5.
206. **Resizable navigation panel** (Defaulted; see 123, 106). 288px default, 240–480px (the
     overlay at most 100vw − 48px), docked and overlay alike: a right-edge `separator`
     (`resizePanel` "Resize navigation panel"; →/← 16px with → widening, Shift 64px, Home / End,
     double click resets to 288); a drag previews live (the stage reflows beside the docked panel)
     and saves once on release through `ui.panel.setWidth {width}` → `ui.panelWidth`, a device pref
     (`chlorofil:device` with the directory), a UI action, not audited, kept on import. The handle
     is the dock's strip, invisible until hover or focus; none under a coarse pointer or below 640px
     (the sheet keeps its width). Both shells share the handle behaviour (shell-common
     `attachResizeHandle`, also the dock's) — 05-shell §2.3, 07-commands, 01-model; DS §2.3. Amended
     by decision 222: every shell shares it.
207. **Motion scale** (Defaulted; see 184, 190, 193, 197). One knob for motion speed: the CSS
     custom property `--chlorofil-motion-scale` (default 1; 1.5 slower, 0.5 faster, 0 no motion,
     as `prefers-reduced-motion`; negatives as 0), set by page CSS on any ancestor of the mount or
     by the shell option `motionScale` (inline on `mountChlorofil`'s container; on
     `<chlorofil-workspace>`'s host, where the `motion-scale` attribute wins and applies without a
     restart), as the drag opacities (191); unset, nothing is set. CSS-timed motion: the preset's
     `duration-state`, `duration-enter`, the default `transition-*` duration and the
     `animate-zoom-in` / `-out` / `fade-in` keyframes are `calc(<token>ms*var(--chlorofil-motion-scale,1))`.
     JS-timed motion multiplies its DS token by the scale the element inherits (shell-common
     `motion.ts`: `motionScale`, `motionMs`, `motionAllowed`): the zoom view transition's
     animations (`ZOOM_MS`), card moves, entries and exits and their settle window and exit timer
     (`ZOOM_MS`, `ENTER_MS`, `SETTLE_MS`), the drag snap-back and the tile's fade-in and their
     limit (`ZOOM_MS`, `ENTER_MS`, `RETURN_LIMIT_MS`), the overlay exit copies' fallback timer
     (`EXIT_MS`). At 0 the reduced-motion path runs (no view transition, no Web Animations, no
     exit copies; the stage keyframes compute 0s), so no code waits on a `transitionend` that never
     comes. Not scaled: timings that are not motion (spring-load `SPRING_MS`, tooltip and peek
     delays, long press, toast lifetime, announce debounce, the spring return's `ARRIVE_MS` /
     `TILE_WAIT_MS` waits for focus and render, backoffs) and the loading skeleton's `animate-pulse`.
     Dev hosts: `?motion=<n>` — 05-shell §6.3, §9, 09-architecture §5.1, §5.2; DS §1.7.
208. **Open glyph off by default.** The decorative `Maximize2` in the top-right
     corner of a child icon cell and at the end of a `list` preview row (aria-hidden; the whole
     cell or row is the Open button) shows only with `chrome.openGlyph: true` (default `false`);
     off, the element is not rendered. The button's accessible name, its refusal tooltip and the
     cell's layout are unchanged. Both shells; dev hosts `?chrome=openGlyph` — 02-card-types §1,
     05-shell §4.1, 09-architecture §5; DS §2.4.1, §2.4.2. Amended by decision 222: every shell.
210. **Reorder line**. While a card drag is over a sibling's reorder edge zone and `checkCall`
     accepts the drop (move, or copy with Alt), one 2px `primary` line with rounded caps shows in
     the gap where the card lands: centred between the sibling and its neighbour on that side,
     vertical between items in a row (stage and dock tiles, the docked placeholder, icon cells),
     horizontal between stacked ones (preview rows, whose edge zones are their top and bottom
     quarters). An overlay (top-layer manual popover, `pointer-events: none`), one per shell; gone
     on leave, drop and cancel; nothing for invalid drops, the centre (nest ring), crumbs, bodies,
     lanes, days or the trash (its highlight unchanged). Side and geometry are shell-common's
     (`drop.ts` `dropLine`, `reorderLineBox`; `reorderLine.ts`), the same for every layout that
     wires `tileProps` — 00-overview §5, 03-views §4; DS §3.3.
198. **Bin facts in bin layouts** (Defaulted; see 188). In a bin's shell layout each item shows
     the facts its own list shows: List rows the same details line (`trashedFrom`, its age,
     `purgeIn`) under the title, Grid a caption under each tile (truncated, the full line its
     tooltip), Table three read-only, sortable columns after the default ones: `binFromColumn`
     "From" (the origin path), `binDeletedColumn` "Deleted" (`binArchivedColumn` "Archived" in an
     archive) and `binPurgeColumn` "Removed for good" (dates in the `{date}` style); a fact the
     item lacks (no origin, no purge in an archive) is left out or blank. Board, calendar and
     timeline add nothing. Layout items carry the bin item (`LayoutItem.bin`); one wording source,
     shell-common `binFacts.ts` (`binDetails`, `binFactText`), which the Items list uses too; both
     shells — 02-card-types, 05-shell §4.6. Amended by decision 222: every shell, not both.
202. **Layout picker controls** (Defaulted). The container's layout picker edits its options with
     structured controls built from what the children offer: `by`, `date`, `start` and `end` a
     grouped select of the children's facts, the meta fields and the runtime
     fields `fieldsFor` gives them (date settings: date-valued sources only), with "Custom…"
     keeping the text form (`<fact>`, `meta:<field>`, `field:<name>`) for anything the lists do
     not offer; `dropAction` a select of the child types' `{ value }` actions; board `lanes`
     and table `columns` list editors (add, remove, rename lanes, move up / down by buttons),
     prefilled from the data and the table's default columns, the first edit writing the whole
     list, a reset removing it. A new `by` drops `lanes`. Pure model in shell-common
     `layoutSettings.ts`, all shells render it — 05-shell §4.4, 03-views §3.
212. **Mount option `tiles`**. `ShellOptions.tiles`
     (all shells; `<chlorofil-workspace>` `options.tiles`): `column` / `row` / `gap` px (288 /
     148 / 24), `maxCols` / `maxRows` 1–6 (3 / 3), `packing` `ordered` | `dense`, `resize`
     `{ handle, menu, keys }` (all true), `presets` (Small 1×1, Medium 1×2, Tall 1×3, Wide 2×2,
     Large 2×3, Banner 3×1; `[]` hides the Size list), `scope` `{ layouts: ["grid"], docked: true }`,
     `clamp` `shrink` | `keep`, `storage` `card` | `parent`; values of the wrong kind default. The
     grid geometry is CSS: `--chlorofil-tile-column`, `-row`, `-gap` on any ancestor; the option,
     when given, sets them on the mount's container or host. The grid is `repeat(auto-fill,
     column)` tracks, `grid-auto-rows: row`, `grid-auto-flow: row` | `row dense`; a tile carries
     `--chlorofil-tile-cols` / `-rows` and sizes to `c·column + (c−1)·gap` × `r·row + (r−1)·gap`
     with a matching `contain-intrinsic-size`. `resize` and `presets` drive the Size menu and the
     resize handle. Dev hosts: `?tiles=<json>` — 05-shell §1.6, 09-architecture §5; DS §2.4.2.
256. **Canvas renderer** (Defaulted; phase canvas C2). A canvas is a CSS grid of fixed tracks
     (the grid geometry, 212: `column`, `row`, `gap`), as many columns and rows as its content's
     extent plus the mount's `maxCols` / `maxRows` (room to move and grow; fit to content), so a
     tile's cell is a grid line and overlap is the grid's. The canvas scrolls on both axes (the
     pan); no canvas zoom (the stage's zoom is a card zoom, 292). Each tile sits in a
     `data-canvas-item` frame with a move handle centred on its top edge (shell-common
     `canvas.ts`, every shell): a pointer drag moves the frame by whole cells (a transform, no
     layout shift), the release makes one `workspace.card.setPosition` (none when unchanged),
     Escape cancels; the handle is a focusable button named "Move {title}" whose arrows step one
     cell and Shift+arrows four, each one call, held at 0. A move raises the tile (the tool's `z`).
     The resize handle (214) works as on a grid. Shown where `setPosition` is accepted. The layout
     picker offers "Canvas" on containers, not on query cards — 05-shell §1.7, 03-views §3.1.
239. **Bottom dock slot.** Mount option `dock: { bottom?: boolean }`, default off. On: a second
     dock slot, a row under the stage (in `cards` under the navigation panel too), full width, at
     every width, never an overlay, showing its own card, `ui.bottomDockedCardId`, beside
     `ui.dockedCardId`; both slots in use at once, a card in one slot at most (docking to the other
     slot moves it), all docked-card rules for both. `ui.card.dock` and `ui.card.undock` take
     `position` (`side` | `bottom`); menu `dockToSide` and `dockToBottom`. Height 280px, 200–480,
     top-edge horizontal `separator` (↑/↓ 16px, Shift 64px, Home / End, double click resets);
     `ui.dock.setHeight` → device pref `ui.dockHeight`, a UI action, not audited, kept on import.
     Dock frames carry `data-dock-position`. Without the option nothing changes: no `position`
     argument, no `ui.dock.setHeight` —
     05-shell §1.4, 07-commands, 09-architecture §5. Amended by decision 247: `ui.card.undock` also
     takes `cardId`, and a slot holds several cards as tabs.
247. **Docking by link**. Docking X adds a `link` to X to the slot's dock card and activates it; X
     stays in place, its tile the docked placeholder; closing a tab or
     `ui.card.undock {cardId?, position?}` deletes the link; docking into the other slot moves it;
     `ui.dock.activate {cardId}`; refusal `notDocked`. Links drop on X's delete, trash, archive,
     `canDock` false or import; empty dock card closes the slot. Dock / undock logged as the link's
     create / delete (undoable), activate not logged. The assistant docks as an ordinary tab. Bottom
     slot in every shell with a dock — 05-shell §1.4, 07-commands §5.3.
322. **Docked cards without a placeholder** (amends 93, 247). Mount option
     `dock: { placeholder?: boolean }`, default true. False: a grid of a card's children and a canvas
     leave docked cards out instead of drawing the "Docked" tile; the card stays in the tree and in
     every other list, keeps its canvas cell, and its tile returns on Undock. A note replaces the
     tiles when every card there is docked — 05-shell §1.4, 09-architecture §5.
328. **A mount-only app drops the Web Components shell** (amends 238). A shell package's
     `<ChlorofilWorkspace>` wrapper is built in pure expressions (`/* @__PURE__ */`, no top-level
     property assignment), so an app that imports only `mountChlorofil` does not bundle
     `@chlorofil-os/elements`. `scripts/tree-shake.mjs` in `npm run check` bundles such an app for
     every shell package and fails when it does; the comment audit allows the annotation —
     09-architecture §5.5.
329. **The first workspace takes the configured id** (amends 108). A backend directory's
     `create` posts the configured `workspaceId` while the tenant's listing is empty, so the
     workspace the boot creates in an empty directory is the one §2.2 opens first on every device,
     and two devices of a new deployment create the same one (`POST /workspaces` is idempotent).
     A 409 (the id is taken, e.g. by a deleted workspace) falls back to a new id; any later
     workspace gets a new id — 06-persistence-sync §2.2.
323. **Unregistered system types are left out** (amends 67, 285). A workspace menu item whose
     tool is refused `unknownType` (Templates, Activity, Keyboard shortcuts, Tool approvals, Debug
     while the app registered no such type, `builtInTypes: false`) is left out, not disabled; the
     palette and `?` / Ctrl/Cmd+/ already skip a refused tool. The `dock` type is one of the
     built-in types `builtInTypes: false` leaves out (02-card-types §4, decision 285): docking needs
     it, so without it `ui.card.dock` and `ui.assistant.open` are refused `unknownType`
     `{ type: "dock" }`, the card menu has no Dock items and no dock card is written; an app that
     docks registers `dockType` — 05-shell §1.3, §1.4, 07-commands §5.3.
325. **Transfer and Recent switches** (Defaulted). Mount option
     `transfer?: { import?: boolean; export?: boolean }`, default both true, in every shell:
     `import: false` leaves Import out of the workspace menu, the classic top bar and the palette,
     and `workspace.import` refuses every caller `refused` ("This app does not offer import");
     `export: false` the same for Export and Export as Markdown (`workspace.export`,
     `workspace.export.markdown`). The Data group goes with its last item. `chrome.recent?: boolean`
     (default true): false leaves the navigation panel's Recent section out (`ui.recent` is still
     kept, the switcher still ranks by it) — 05-shell §1.2, §2.3, 09-architecture §5.
271. **Lost-focus adds do not rename** (Defaulted; see 83). A `ui` add that is not Plus
     (`workspace.card.create` / `workspace.template.use` from app code, `ctx.addChild`, inbound
     events) moves focus to the new tile (else its icon, else the stage heading) only when nothing
     has focus on the next frame, and never starts title editing; editing starts only for Plus,
     "New from template" and a recommended action's button, or `addChild { rename: true }` —
     05-shell §4.2, 03-views §1.
317. **Tenant chrome** (Defaulted; phase multi-workspace M5; details of 253, amends 05-shell
     §1.3). The workspace menu's tenant section is a Tenants group, first in the first column,
     with one `menuitemradio` per tenant (`workspace.tenant.open`, the active one checked) under
     the label "Tenants · {me.name}" (the account), not a Switch tenant ▸ submenu; Manage
     workspaces is headed by a tenant picker (a `select`, `workspace.tenant.open`). Both, and the
     label, only with more than one tenant (so never locally). A tenant switch announces "Opened
     {tenant}: {title}" (`openedTenant`); a workspace switch keeps `openedWorkspace` — 05-shell
     §1.3.
318. **Members tab** (Defaulted; phase multi-workspace M5; details of 253, 316). Manage
     workspaces has the tabs Workspaces and Members while a scope's member writes are offered
     (`workspace.members.setRole` passes `canCall`: L4 share on the active workspace, or a backend
     that manages tenant members); one tablist, the Workspaces tab first. Scope Workspace (the
     active workspace's root grants; the dialog never names another, so a member list needs no
     loaded slice beyond the active one) and, for a tenant `admin`, Tenant. Rows: name (and
     "You" on the user's own row), email, a role `select`, Remove (a `workspace.members.remove`
     call, no confirmation, as the Share dialog's Remove); an invite form (email, role, Invite).
     Without root `owner` or tenant `admin` the rows are read-only (selects and Remove
     disabled with the reason), an inherited role (a tenant admin's implicit owner, a group's)
     too. `lastOwner`, `lastAdmin`, `notAllowed` and other refusals show inline
     (`role="alert"`) until the next action; the list reloads after each write and on a workspace
     or tenant switch. Shared model: shell-common/tenancy.ts `createMembersController` — 05-shell §1.3.
319. **Empty tenant** (Defaulted; phase multi-workspace M5; amends 313, 314). A switch into a
     tenant without workspaces, and losing (lost access, 410) the tenant's last workspace, create
     none: the root state has no active workspace (`tenantEmptied`: `active` `""`, no slot, an
     empty directory) and every shell shows the empty state, a modal dialog that does not close
     ("No workspaces in {tenant}", a title field and New workspace, `workspace.directory.create`;
     the tenant picker with more than one tenant). A re-listing that brings workspaces back opens
     the most recently opened one. The first boot still creates one (decisions 108, 267) — 05-shell
     §1.3, 06-persistence-sync §1.4.
330. **No Manage workspaces… that only repeats the menu** (amends 324). With a directory that
     does not manage workspaces, no Members tab (`workspace.members.setRole` refused) and one
     tenant, the dialog would list the same workspaces the menu's radio items already open, so the
     workspace menu leaves Manage workspaces… out. Any one of management, the Members tab or a
     second tenant brings it back; the menu reads them when it opens — 05-shell §1.3.
331. **A type can hide Size** (amends 326's list of controls). `ControlAction` gains `resize`: the
     card menu's Size follows it like the other items (`hide` leaves it out while
     `workspace.card.setTile` is refused, a lock included; `disable` keeps it disabled; `never`
     always leaves it out and also removes the tile's resize handle). Without an entry Size keeps
     decision 67's rule. An app whose cards are all locked can then show a menu of what works —
     02-card-types §2.8, 05-shell §3.1.

## 06 Persistence and sync

14. **Storage adapter** `load / save / subscribe?`; localStorage implementation; export / import of
    the whole workspace, replace not merge — 06-persistence-sync.
19. **Share without L4** = copy the local deep link — 06-persistence-sync.
33. **Backend contract.** Backend-agnostic, OpenAPI 3.1 `contract/openapi.yaml` source of truth;
    RFC 9457 `urn:chlorofil:problem:*`; auth declared, not mandated; ETag / If-Match / 412 / 428;
    JSON Merge Patch — 06-persistence-sync.
34. **Realtime** = SSE `GET …/sync/stream`, CloudEvents, event id = checkpoint, `Last-Event-ID` /
    `lastEventId` resume, AsyncAPI 3; stream tickets for bearer auth — 06-persistence-sync.
35. **Replication** by checkpoints (checkpoint pull, push with `baseRev` + idempotent
    `mutationId`) in the core, no library; no CRDTs — 06-persistence-sync.
36. **Wire records** flat `{ id, parentId, orderKey, type, title, autoTitle, data, capabilities,
    rev, createdAt, createdBy, updatedAt, updatedBy, deleted? }` (150); client UUIDs; opaque
    `data`; fractional `orderKey` re-keyed at 64 chars; tombstones — 06-persistence-sync.
37. **Capability levels** L0–L4 plus features via `GET /capabilities`; paths under
    `/workspaces/{ws}` (root id `"root"` everywhere) — 06-persistence-sync.
38. **Conflicts** per card and field, 3-way, in the client; same-field → server value with "Keep
    mine"; delete wins; a backend may declare `server-lww` — 06-persistence-sync.
39. **HTTP client.** `HttpStorageAdapter` in `core/browser/http.ts`, pure sync in `core/sync/`,
    `fetch` + `EventSource` only; sync status non-persisted; generated contract types — 06-persistence-sync.
40. **Share at L4.** Share dialog with grants and link tokens, `#/s/<token>`, read-only viewer
    cards — 06-persistence-sync, 05-shell.
42. **Contract fake.** `contract/fake/server.mjs`, zero-dependency in-memory test double; not a
    reference backend, not deployed — 06-persistence-sync.
54. **Persistence debounce** 300ms trailing / 2s max wait; flush on hidden, `pagehide`, import,
    export and before applying external state — 06-persistence-sync.
60. **No data versioning.** No `schemaVersion`, migrations, legacy keys or version guards; no
    `dataVersion` / `migrate`; missing or invalid stored data → initial workspace; a shape change
    resets stored data — 06-persistence-sync.
61. **No interface versioning.** No contract version in paths, headers, bodies or `/capabilities`;
    `info.version` fixed `"0.0.0"`; plugin API unversioned — 06-persistence-sync, 09-architecture.
77. **Document mode** (Defaulted). PUT `If-Match` on a missing document → 412 `currentRev: null`;
    GET 404 keeps the base and recreates with `If-None-Match: *`; `WorkspaceState.sync` optional;
    keys `chlorofil:audit:<ws>`, `chlorofil:cache:<djb2 baseUrl>:<ws>`; PUT 4xx sticky — 06-persistence-sync.
79. **Sync repairs** (Defaulted). Two trash cards → smallest id survives, items moved; one push per
    card mutation in flight; a workspace lost on the server is recreated from the local tree;
    rejection notices use `ShellStrings.syncRejected*` — 06-persistence-sync.
80. **Roles** (Defaulted). `SyncStatus.access`; a card's role is the highest on it and its
    ancestors; read-only until answered; enforced where a tool dispatches (`readOnly`);
    `effectiveCapabilities` single source; L4 tools `ui.share.open`, `workspace.share.{grant,revoke,createLink}`
    — 06-persistence-sync.
82. **Sync structure** (Defaulted). `core/sync/document.ts`, `core/browser/documentTransport.ts`,
    shared `BackendLink`, `CacheStore`; `backend.pollSeconds` (30s); role asks per shown card;
    re-asks on focus, poll, `visibilitychange`, `online`; fake test switches — 06-persistence-sync.
85. **Contract toolchain** (dev-only). `openapi-typescript` 7.13.0, `@redocly/cli` 2.54.2,
    `@asyncapi/parser` 3.6.3, Schemathesis image 4.31.0;
    `contract:types`, `contract:lint`, `contract:check` (in `check`), `contract:fuzz`; import via
    `POST …/import` with `features.import` — 06-persistence-sync.
86. **Contract rules the fake enforces.** `RootCardNode` tree, required `CardNode` fields, duplicate
    ids 409 `id-conflict`, every body validated, `If-Match` checked before lookup (428) —
    06-persistence-sync.
96. **Runtime config.** `core/browser/runtimeConfig.ts` reads an optional `config.json` for a
    host application; `mountChlorofil` does not read it — 06-persistence-sync.
101. **Notifications and activity backend.** Per-user stream `GET /me/stream`; activity on the
     workspace stream; backend-declared connectors (`kind`, `configSchema`, `connect`); webhook
     HMAC-SHA256; server-feed undo only for this device's entries — 06-persistence-sync, 05-shell.
103. **Watching is its own provision** (8f); due-date reminders are app requirements on scheduled
     notifications — 06-persistence-sync.
125. **Schema publish retries.** Failed `PUT …/schemas` (network, 5xx, 429, 412) retried 1 s → 60 s
     ±20% while capabilities hold; other refusals final until the next fetch — 06-persistence-sync.
127. **Document-mode activity meta.** A PUT carries `meta` (`WriteMeta`) when exactly one audited
     card-writing call happened since the last save; never stored — 06-persistence-sync.
128. **Per-user stream replay.** Opaque positions; replay after `Last-Event-ID`; unreplayable →
     `user.reset` (`unknown-position | retention`); fake keeps 1000 events — 06-persistence-sync.
129. **Late capabilities.** `HttpClient.onCapabilities` / `capsVersion`; shells re-derive bell,
     activity and share — 06-persistence-sync.
130. **Watch events.** `watch.changed` / `watch.deleted` on the user stream; the client applies its
     workspace's; Watch items show once the list is read — 06-persistence-sync.
131. **Digest and quiet hours.** `hourly` / `daily` hold channel deliveries; quiet hours hold Web
     Push and channels (unknown zone = UTC); workspace channels and tests never held —
     06-persistence-sync.
162. **History.** Per-card and per-subtree history (who, when, what) from the audit log, or from
     the backend's feature `history` (`GET …/cards/{id}/history`, `CardVersion`); restore writes a
     new version; tools `workspace.card.history` / `workspace.card.history.restore` —
     06-persistence-sync, 07-commands.
200. **Orphaned blobs** (Defaulted; see 164). A blob is deletable when no card (live, binned or
     archived) holds it and no snapshot in the device's undo history holds it; snapshots of cards a
     purge removed do not count. A purge deletes its cards' blobs and the ones their undo entries
     recorded (a Replace's old file) once orphaned; undo entries leaving the history (cap, size
     limit, coalescing, clear) orphan the blobs only they held, deleted then. Pure
     `orphanBlobIds(candidates, tree, entries, gone)` in `core/blobs.ts`, deletion by the blob
     service; no local blob store — 06-persistence-sync, 02-card-types, 07-commands.
268. **Sync cache in IndexedDB.** `HttpStorageAdapter`'s device cache is in IndexedDB, not one
     `localStorage` entry (capped at ~5MB, a whole-blob rewrite per save): `core/browser/cacheDb.ts`,
     database `chlorofil-cache`, keys `[scope, key]`; sync mode one record per shadow card and
     outbox entry (with its outbox place) plus `checkpoint`, `title`, device `ui`;
     document mode `etag`, `server`, `pending`. The async `CacheStore` and the record diffing are
     pure (`core/sync/cache.ts`, `syncCache.ts`); a change writes only its records, one
     transaction per turn; `load` reads the cache before the mode starts. A failed write sets
     `SyncStatus.cacheFailed` and the `cacheFailed` banner (`role="status"`) until a whole rewrite
     succeeds. The 4MB size warning is local storage only
     (not for an adapter with `onStatus`). `localStorage` keeps only the principal record under the
     cache prefix; the old entry is not migrated — 06-persistence-sync §1.1, §1.3, 05-shell §10.
272. **Sign-in link from the active auth scheme.** The 401 banner's `loginUrl` is the one of the
     scheme the client uses (`bearer` with `getToken`, `cookie` with `credentials: "include"`),
     else of the first advertised scheme that has one; the contract allows `loginUrl` on any
     `AuthScheme` — 06-persistence-sync §5.1, §8.
251. **Tenant contract scoping** (Defaulted; phase multi-workspace M0). Flat paths plus
     `tenantId`, `/workspaces/{ws}/…` unchanged: `GET /tenants`, `POST /tenants` (L1, optional,
     absent = backend-provisioned), `GET / PATCH /tenants/{t}`, `GET / POST /tenants/{t}/members`,
     `PATCH / DELETE /tenants/{t}/members/{userId}` (L4); `Workspace.tenantId` required, `GET
     /workspaces?tenant=`, `POST /workspaces` takes `tenantId`; `GET /me` adds `tenants: [{ id, name,
     role }]`; problems `tenant-required`, `last-admin`, `not-member` — 06-persistence-sync §5.5.
252. **Directory events, lost access** (Defaulted; phase multi-workspace M0). The backend
     directory follows `GET /me/stream` (`directory.changed`, `membership.changed`) and does not poll
     `GET /workspaces`; a tenant switch flushes every loaded slice (`notSaved`) and unloads them;
     lost access (event, 403, 404 on the workspace or `not-member`) drops the entry and its slice,
     an active one moves to the most recently opened remaining workspace with "You no longer have
     access" — 06-persistence-sync §1.4, §9.6, 05-shell §1.3. Amended by decision 314: a 404 on the
     sync of a listed workspace is recreated (79), not lost access.
300. **Workspace gone** (Defaulted; calc-v2 A-7). A backend answers 410 `workspace-gone` to any
     `/workspaces/{ws}…` call for a deleted workspace. The client then drops it: the slice is
     unloaded, its stored document, outbox, checkpoint and audit log are removed, the entry leaves
     the directory, and nothing is ever re-created or seeded under that id; an active one moves to
     the most recently opened remaining workspace with "This workspace was deleted" (the lost-access
     path of 252). A 404 on a listed workspace is lost access (252), never a re-seed —
     06-persistence-sync §5.4, §9.6. Amended by decision 314: a 404 on the sync of a listed workspace
     is recreated from the local tree (79).
301. **OpenAPI links** (Defaulted; contract gap G16). `contract/openapi.yaml` gives each create
     operation `links` to the get, update and delete of what it made (cards, workspaces, tenants,
     members, grants, share links), so `contract:fuzz` runs Schemathesis's stateful phase against
     the fake — 06-persistence-sync §12.
311. **Tenant wire details** (Defaulted; phase multi-workspace M2; details of 251, 252). Tenant
     ids are opaque server-assigned strings; `POST /tenants { name }` is feature `tenantCreate`
     (the creator becomes its admin), `PATCH /tenants/{tenantId}` is a merge patch with `If-Match`
     (admin). Members are `{ userId, name, email?, role }`, added by a `user` or `email` principal
     (upsert, like grants) and changed or removed without `If-Match`. An unknown tenant answers
     403 `not-member` like one the caller is not in. A tenant admin's implicit root `owner`
     (249) shows as permissions source `tenant-admin`. Removing a member also removes their
     `user` grants and redeemed links in the tenant's workspaces; guests that were never members
     keep their grants. The user-stream directory events are feature `directoryEvents`
     (`GET /me/stream` with it or `notifications`); `directory.changed { tenantId }` on a
     create, delete or retitle of the tenant's workspaces and a tenant rename,
     `membership.changed` on a tenant role or a root role change of the user. A deleted
     workspace's id stays taken: `POST /workspaces` with it is 409 `id-conflict` — 06-persistence-sync
     §5.2, §5.5, §9.6.
312. **Two tenants on the fake** (Defaulted; phase multi-workspace M2). The contract fake serves
     tenants `acme` and `globex` (admin `admin` in both); a user seen first joins `acme` as
     `member` unless `--tenants acme=a:admin+b,globex=c` names their tenants; `contract:fuzz` runs
     it with `--tenants acme=fuzz:admin` and `--features …,directoryEvents` — 06-persistence-sync
     §12, `contract/README.md`.
313. **Tenant directory on a backend** (Defaulted; phase multi-workspace M3; details of 250, 252).
     The backend directory reads the user and its tenants from `GET /me` (`principalOfMe`); with
     no signed-in user or no tenant row it keeps tenant `local` and lists unscoped. The active
     tenant is `chlorofil:tenant:active` while the user is in it, else the first of `me.tenants`;
     `list` is `GET /workspaces?tenant=<t>`, `create` posts `tenantId`, the last active workspace
     and the `openedAt` times are per tenant (`chlorofil:tenant:<t>:workspaces:active`, `…:opened`).
     With `directoryEvents` it follows `GET /me/stream`: `directory.changed` and a root
     `membership.changed` of the active tenant re-list it, a tenant `membership.changed` reads
     `/me` again, the first connect re-lists (events missed before it). A tenant switch
     (`workspace.tenant.open`) flushes every loaded slice (`notSaved`), unloads them and opens the
     tenant's last active workspace (an empty tenant gets a new one); losing the active tenant
     switches to the first remaining one — 06-persistence-sync §1.4, §9.6. Amended by decision 319: an
     empty tenant opens its empty state, no workspace is created.
314. **Gone and lost on the sync path** (Defaulted; phase multi-workspace M3, calc-v2 A-7;
     amends the 404 sentence of 300). A 410 is read by its problem type: `checkpoint-expired`
     resets (§7.1 step 7), `workspace-gone` stops the engine for good (no pull, push, stream or
     document create again), clears its device cache (shadow, checkpoint, outbox) and reports
     `SyncStatus.gone: "deleted"`; a 403 `not-member` reports `gone: "lost"` without the clear.
     The boot then drops the workspace (300, 252): its slice unloads without a flush, a deleted
     one's audit log goes, its entry leaves the directory, and the page never loads that id again;
     an active one moves to the most recently opened remaining workspace with "This workspace was
     deleted" / "You no longer have access". A re-listing (user-stream event) without a loaded
     workspace is lost access the same way. A 404 on the sync of a listed workspace stays "the
     backend lost it" (decision 79: recreated from the local tree), so a restarted backend still
     converges; lost access is the listing's, `role: null`'s or a 403's. Losing the last workspace
     of a tenant creates a new one (new id) until the shell's empty state (M5) — 06-persistence-sync
     §7.1, §9.6. Amended by decision 319: it opens the empty state.
320. **Gone in document mode** (Defaulted; phase multi-workspace M5, calc-v2 A-7; extends 314).
     Document mode reads a `GET` or `PUT …/document` refused 410 `workspace-gone` or 403
     `not-member` as the sync engine does: it stops for good (no poll or push again, saves
     ignored), a deleted workspace's device cache is cleared, and the status reports `gone`, so the
     boot drops the workspace on the same path — 06-persistence-sync §9.6.
321. **Offline start on a backend** (Defaulted; release 0.7.1; amends 250, 313). While the backend
     cannot be reached, the backend directory lists one workspace: this device's last active one
     (of the tenant chosen last on it), else the configured `workspaceId`, which the boot opens
     from its adapter's cache. With neither, the listing rejects and the boot fails with Try again
     instead of opening a workspace without an id. The tenant and the scoping wait for the first
     `/me` answer after the backend answered (a failed `/me` decides nothing); until then the
     directory stays on tenant `local`, asks for the capabilities again (1 s → 30 s, at once on
     `online`) and, when they come, reads `/me`, follows the user stream and lists again. The boot
     then opens the directory's tenant (not the first of `me.tenants`), with no lost-access notice
     when it leaves `local`. On the L3 stream a root tombstone makes the engine pull at once, so the
     deletion's 410 reaches an open tab — 06-persistence-sync §1.4, §9.6.
327. **View state stays on the device in document mode** (Defaulted; review of 0.7.1; amends
     the HTTP paragraph of 06-persistence-sync §1.1, extends 265 and 268). Document mode keeps
     `ui` as sync mode does: a `PUT …/document` carries the tree alone (`ui` is optional in
     `WorkspaceDocument`), a save that changes only `ui` (focus, pins, Recent, expanded rows, dock,
     dismissed actions…) writes the device cache record `ui` and no `PUT`, and every state the
     mode loads, adopts or merges carries the device's `ui`, pruned to its tree. The server
     document's `ui` is read only when the device has none (its first load, a document an older
     client wrote; a cache from before this decision takes its cached document's `ui`), pruned,
     `toolApprovals` dropped; a document without a valid `ui` loads with the initial one. A 412
     merges the trees and keeps the device's `ui` whole, `ui.theme` included (sync mode never
     takes a theme from the server either; across tabs the device prefs carry it, 68, 250). The
     import's follow-up `PUT` stays: an export file leaves the dock cards out. Before, browsing
     wrote the shared document and the last writer's view became every new device's start view —
     06-persistence-sync §1.1, §3.3, §7.3.

## 07 Commands

43. **AI native.** An in-app MCP-shaped command registry controls the whole app — 07-commands.
44. **Registry** as an in-process MCP server without transport; JSON-RPC only at edges; tools wrap
    reducer actions; own JSON Schema subset validator — 07-commands.
45. **Naming** `workspace.*` / `ui.*` / `card.<type>.<action>`, `chlorofil://` resources, `.` ↔ `__`
    for model APIs, `__` forbidden in names — 07-commands.
46. **Confirmation** by caller kind and annotations; iframe callers limited to their own card —
    07-commands.
47. **Card actions** pure `(data, args) → { data, result }`, run unmounted via `runCardAction`; views
    use `ctx.callAction` — 07-commands.
48. **Undo.** Per-device audit log, 200 entries / 1MB, undo as a forward mutation, refused when
    changed since; redo by decision 284 — 07-commands.
63. **Undo in scope.** Audit-log save failures warn on the console only; the log starts empty with
    a fresh workspace — 07-commands.
111. **`ctx.call`.** Fixed allow-list of provision tools (`workspace.notify`, `.notify.cancel`,
     `workspace.people.list`) as caller `card:<id>`, own card only (`outsideScope`); iframe apps
     get the same list; it grows only by decision. Reaffirmed 2026-12-03: sign-in and account
     screens sit outside the card tree, mounted before the workspace — 07-commands. Amended by
     decision 306: `workspace.notify.batch` joins the list.
114. **Prefs are not undo steps.** Theme, layout and device prefs stay out of the audit log —
     07-commands.
119. **Open vs `canResize`.** `workspace.nav.focus { open: true }` refused `notResizable` for a
     card with `canResize` off; `zoomOut` likewise (`direction`) — 07-commands, 05-shell.
121. **`workspace.template.list`** (Defaulted). Read-only (U A E) list of the templates card's
     children; `card.list` / `.get` keep their scope check — 07-commands.
167. **Export.** A tool may return a file `{ file: { name, mime, blob | text } }`; query results
     export as CSV / JSON (`workspace.card.query` with `format`). Defaulted: the result
     carries `file` and `structuredContent` `{ file: { name, mime, size, text? } }`; shells
     download a `ui` call's file; CSV is RFC 4180 with a header, `columns` `{ fact } | { meta } |
     { location: true }` (default id, number, type, title, location, then the facts found); JSON
     is the result itself; without `limit` an export returns up to 500; `workspace.export` and
     `.export.markdown` return files the same way (downloaded for `ui` calls only) — 07-commands.
214. **`workspace.card.setTile`**. `{ cardId, cols?, rows? }` (I; U A E; `patchCard`): one axis
     omitted keeps its current value, both omitted resets. `tiles.storage: "card"` stores the span in
     `CardNode.tile` (reducer action `setTile`; persisted, validated, in snapshots, undo, history,
     exports, sync records and the contract's `TileSpan`), `"parent"` in the parent's
     `layoutOptions.childSpans` (the parent's `setData`). Audited and undoable. Refusals: the root or
     `resizable: false` `notResizable`; in a bin or locked (decision 158; the parent too with
     `parent`) `alreadyInTrash` / `alreadyArchived` / `locked`; the parent's grid outside
     `scope.layouts` or `spans: "off"` `layoutFixed`; a span outside the resolved limits
     `invalidArguments` `{ details }`; a parent whose data cannot keep `childSpans` `notEditable`.
     Existing codes only (no `notAllowed`) — 07-commands §5.1, 01-model §1.2, §3.
255. **`workspace.card.setPosition`** (Defaulted; phase canvas C1). `{ cardId, x?, y? }` (I;
     U A E; `patchCard`), `x`, `y` integers 0–999: one omitted keeps its drawn value (an
     auto-placed tile's too), both omitted remove the entry (auto-place). A set raises the tile:
     `z` = the highest other stored `z` + 1, unless it is already alone on top (then nothing
     changes). Writes the parent's `layoutOptions.positions` with the parent's `setData` (one
     audit entry, undoable), pruning entries of cards that are no longer its children. Result `{
     id, x, y, z }`, the drawn position after. Refusals: the root, or a parent whose layout is not
     `canvas`, `layoutFixed`; the card or the parent in a bin or locked (`alreadyInTrash` /
     `alreadyArchived` / `locked`); a viewer `readOnly` (06 §9.3); a parent whose data cannot keep
     `positions` `notEditable` — 07-commands §5.1.
264. **WebMCP on Chrome's imperative API** (see 179). Registers on `document.modelContext` (else
     `navigator.modelContext`) via `registerTool(tool, { signal })` with no `unregisterTool`,
     aborting a tool's `AbortController` on removal or change. Passes `outputSchema` when present and
     Chrome annotations (`readOnlyHint`, `consequentialHint = !readOnlyHint`,
     `untrustedContentHint: true`). `callTool(name, args, caller, { signal })`
     checks `signal?.aborted` on entry and after confirmation (`declined`, `"cancelled by the
     caller"`; an abort closes the open confirm dialog, decision 307). `execute(input, client)`
     parses string JSON (non-objects → `{}`), forwards `client?.signal`, and always resolves an MCP
     result (never throws). A `NotAllowedError` rejection logs one `console.info` and stops the
     edge; other rejections warn with the tool name. Other origins' tools: decision 308. Out of scope:
     declarative forms, resources, `requestUserInteraction` — 07-commands §2, §9.
265. **Tool approvals — auto-allow** (see 07-commands §4.1). All non-`ui` callers (`external`,
     `assistant`, `iframe`, `card`) can be pre-approved, keyed by `<CallerKind>:<tool>`
     (`approvalKey`; host policy may use `"*"` for tools). Three sources in lookup order inside
     `askThenExecute` (after `onToolPending`, before the handler): host policy
     (`BootOptions.confirm` / `RegistryOptions.autoAllow`), session set (in-memory), device pref
     `ui.toolApprovals` (persistent locally, `DevicePrefs.toolApprovals` in multi-workspace mode,
     kept on import, never exported, never synced, and never leaves the device, even with a backend
     in one-workspace mode). A request sets `ConfirmRequest.remember = true` only when
     non-destructive and without `confirmWhen` (only host policy can pre-approve destructive or
     `confirmWhen` calls); when `remember`, the dialog offers Cancel (default focus), Allow
     (`once`), Allow for this session (`"session"`), Always allow (`"always"`); `ConfirmHandler` answers
     `ConfirmAnswer = boolean | "session" | "always"`. `registry.confirm()` requests
     (assistant bulk, `ui/open-link`) are never rememberable and never auto-allowed. `callToolSync`
     keeps throwing for calls that need confirmation. `AuditEntry.approval`
     (`"session" | "always" | "policy"`) is recorded only when a pre-approval skipped the dialog.
     Revoke surface: framework-free built-in singleton card `approvals` ("Tool approvals",
     `ui.approvals.open` in the workspace menu after Keyboard shortcuts) calling
     `ui.toolApprovals.list` and `ui.toolApprovals.set` (both `ui`-only, `clientOnly`). Out of
     scope: per-agent identity, expiry times, remembering a deny — 07-commands §2, §4, §4.1, §5.3,
     §7.1, 01-model §1.3, §9, 02-card-types §4, 05-shell §1.3, §11, 09-architecture §5.1,
     10-shell-conformance §3.5, §3.9.
273. **Tool permission matrix** (owner 2026-12-03; extends 265). The approvals card answers not only
     "what have I granted" but also "what may each caller do, and what will it ask me".
     `registry.toolPermissions()` derives one row per tool a non-`ui` caller sees, with a cell per
     `AGENT_CALLERS` kind (`hidden`, `runs`, `asks`, `asksSometimes` for `confirmWhen`,
     `asksEveryTime` for destructive, `policy`, `session`, `always`) from the existing rules
     (`visibleTo`, `needsConfirmation`, §4.1 order) — no new rule. Rows group by what a
     tool works on (`toolGroup`, `TOOL_GROUPS`; card types' own actions as `type:<type>`). Exposed as
     `ui.toolPermissions.list` (`ui` only, `clientOnly`) and `ctx.approvals.permissions()`;
     `ctx.approvals.grant` pre-approves from the table. The card shows it worded for
     people, not tool terms (Browser AI, Asks you, Always allow, Ask me again; no alarm colours).
     Out of scope: switching a tool off for a caller (exposure stays in code), per-argument
     `confirmWhen` detail — 07-commands §4.3, §5.3, 02-card-types §4, 05-shell §5.6, §11.
283. **A create may name its card's id.** `workspace.card.create { id? }`: a UUID (the contract's
     `CardId`) that becomes the new card's id instead of one from `newId`; refused `idTaken`
     `{ cardId }` while a card of the workspace has it, a binned one included, and
     `invalidArguments` when it is not a UUID. A caller that may repeat a create (an integration
     run retried after a crash) so adds the card once. An id whose card was deleted for good is
     free again on the client; a backend refuses it through sync as any stale write — 07-commands
     §5.1, §2.
284. **Redo** (amends 48). `workspace.redo` (`ui`, `assistant`; Ctrl/Cmd+Shift+Z) applies the entry
     the newest undo reversed again, while nothing but undos and redos was logged after that undo:
     the undo read backwards (`planRedo`: every touched card must equal the entry's `before`, else
     `changedSince`), one `applyRecords` with `after`. The undo entry gets `redoneBy`, the entry
     loses `undoneBy` and is undoable again; a new change ends redo (`nothingToRedo`). Logged as
     `workspace.redo`, not undoable. Merged logs keep a redo made in either tab. Live region
     "Redid <title>" (`ShellStrings.redid`, `cannotRedo`), shortcut row `redo` — 07-commands §7.2,
     05-shell §6.2.
285. **Host API: `dockType`, `STAGE_HEADING_ID`, `focusStageHeading`.** `@chlorofil-os/react` and
     the native shell packages export `dockType` with the other built-in definitions, so a host
     with `builtInTypes: false` can register the type the dock slots need, and the stage heading's
     id with `focusStageHeading(root?)`, so app code that changes the stage moves keyboard focus as
     the shell does — 09-architecture §7.
297. **External clients trash and restore** (Defaulted; see 264, 265, 273). `workspace.card.trash`
     and `workspace.card.restore` are exposed to `external` and confirm like its other writes, so
     a WebMCP client can remove a card from a workspace with a trash (where `workspace.card.delete`
     purges only bin items) and bring it back. Chrome's API carries no destructive hint beside
     `consequentialHint`, so `delete` and a write look alike to an agent: a known limit —
     07-commands §5.1.
306. **Batch scheduled notifications** (Defaulted; extends 110, 111). `POST
     /workspaces/{ws}/notifications/batch` (`createNotifications`, feature `notifications`) takes
     `{ items }`, 1–500 `NotificationCreate`, and answers 200 `{ results }`, one per item in order:
     `{ receipt }` or `{ problem }` (RFC 9457). Items run in array order, each on its own, as
     `createNotification` would (a repeated `key` replaces the earlier item's); a body that breaks
     the schema is a 400 for the whole request, a refused item (403, 404, a principal without
     access) a `problem` beside the others. Client: `NotificationsApi.createMany`; tool
     `workspace.notify.batch { items }` (U A E +card F; `PROVISION_TOOLS` grows by it), each item
     the `workspace.notify` input, `confirmWhen` any item goes to `recipients.workspace`; a card's
     or a frame's items default `cardId` to its card and another is `outsideScope`; result
     `{ results: ({ receipt } | { problem: { type, title, status, detail? } })[], failed }`. One
     request instead of one per reminder — 06-persistence-sync §5.3, 07-commands §4, §5.1.
307. **A cancelled call closes its confirmation** (amends 264). `ConfirmHandler` takes
     `(request, { signal? })`; `callTool` passes its `CallOptions.signal`. When the signal aborts
     while the dialog is open the registry stops waiting and returns `declined` ("cancelled by
     the caller") at once, and the shell-common dialog controller closes the dialog it drew for
     that request (not a newer one), so every shell's dialog goes away with no answer —
     07-commands §2, §4, §9.
308. **Other origins' WebMCP tools** (Defaulted; G8, extends 264). Mount option
     `webmcpTools: { fromOrigins, source? }` (absent: off; dev `?webmcpTools=<origin>,…`): the
     page model context's `getTools({ fromOrigins })` (Chrome), else its `tools` (a WebMCP
     `ToolSource`), or the host's `source`, lists the tools other origins expose to this one; only
     those whose `origin` is in `fromOrigins` (secure origins; others dropped with one warning)
     and not the page's own count. Tools `workspace.webmcp.list { origin? }` (R, U A) → `{ tools:
     { origin, name, title, description, inputSchema, readOnly, consented }[] }` and
     `workspace.webmcp.call { origin, name, args? }` (U A, client-only) run the remote tool
     through `tool.execute(args, { signal })`, else `executeTool(tool, args, { signal })`, `args`
     always an object. Consent: the first call to an origin in a session asks the user ("Use
     tools of <origin>", `registry.confirm`, never rememberable or auto-allowed), declined →
     `declined`; a remote tool without `readOnlyHint` also confirms for the assistant
     (`confirmWhen`). Unknown origin or tool `notFound`; a remote error or throw `refused` `{
     origin, name }`. Result `{ origin, name, result }`: the remote `structuredContent`, else its
     text. Known limits: the declarative form API, `chlorofil://` resources over WebMCP and
     `requestUserInteraction` are not built — 07-commands §5.1, §9.
253. **Tenant and member commands** (Defaulted; phase multi-workspace M0).
     `workspace.tenant.{list,open}`; `workspace.directory.{list,create}` take optional `tenantId`;
     `workspace.members.{list,invite,setRole,remove}` with `scope` `workspace` (root grants, through
     `ShareClient`) or `tenant` (tenant members), audited, not undoable; refusals `notAllowed`,
     `lastOwner`, `lastAdmin`, `notMember`. Shell: tenant section in the workspace menu, tenant picker
     and Members tab in Manage workspaces, account menu showing `me`; tenant chrome hidden with one
     tenant — 07-commands §4.2, §5.1, 05-shell §1.3.
315. **Tenant tools** (Defaulted; phase multi-workspace M4; details of 253, 311).
     `workspace.tenant.list` and `.get { tenantId? }` (read-only; ui, assistant, external),
     `.open { tenantId }` (the tenant switch of 313; ui only) and `.create { name, open? }` behind
     `features.tenantCreate` (`refused` without it; ui, assistant; the creator is its admin and,
     unless `open: false`, it is opened). `workspace.directory.list` and `.create` take `tenantId?`:
     a tenant outside `me.tenants` is `notMember`; a create in another tenant than the active one
     is opened (with `open`) after a tenant switch. Locally only `local` — 07-commands §5.1.
316. **Member tools** (Defaulted; phase multi-workspace M4; details of 253).
     `workspace.members.{list,invite,setRole,remove}` with `scope` `workspace` or `tenant`.
     Workspace scope: grants on the root of a loaded workspace (default the active one) through its
     `ShareClient`: `invite` grants an `email` principal, `setRole` upserts the member's own root
     grant (an email invite's `email` grant, else a `user` grant), `remove` deletes that own grant
     (`notMember` when there is none); tenant scope:
     `/tenants/{t}/members` (`invite` adds an `email` principal). Problems: `last-owner` →
     `lastOwner`, `last-admin` → `lastAdmin`, `not-member` → `notMember`, `forbidden` →
     `notAllowed`, others `refused` `{ problem }`. Without L4, `list` answers the user alone with
     its role and the writes are refused `refused`. "Audited" is the backend's record: they change
     no tree, so they write no local audit entry, and are not undoable. Exposed to ui and assistant;
     `remove` is destructive — 07-commands §5.1.
324. **A directory that does not manage workspaces is read-only** (amends 108). With
     `WorkspaceDirectory.manages()` false (an L0 backend, `createFixedWorkspaceDirectory`, or an
     app's own directory saying so; `managesWorkspaces`) `workspace.directory.create`, `.rename`
     and `.delete` refuse every caller `refused` "This app does not let you add, rename or delete
     workspaces", and so does `workspace.import` into a new workspace (it asks
     `workspace.directory.create`), while one into the current workspace still runs. The workspace
     menu has no New workspace…, the palette no New workspace, Manage workspaces only lists and
     opens (no New, Rename, Delete), and the import's confirmation does not ask where the file goes
     (`PendingImport.asNew`) — 05-shell §1.3, 06-persistence-sync §3, 07-commands §5.1.

## 08 Assistant

286. **User messages** accept plain text or ordered text, card and file parts. Default limits are
     ten cards and four files per message (08-assistant §1.1).
287. **Pinned context** resolves only the newest message’s cards within scope. Older references
     become links. Drop forwarded apps, children beyond ten, then pins from the end (§3).
288. **Attachments** require L5 and advertised MIME types. Store blob references with the
     conversation. The backend reads the bytes (§5).
289. **Composer** keeps a Markdown textarea, removable chips, scoped mentions, a context
     preview, history recall and a page-lifetime draft per card (§1).
290. **Edit and resend** replaces the latest user turn only. Workspace changes remain in the
     audit log and can be undone separately. Retry repeats a failed turn (§1).
291. **Voice** uses opt-in browser dictation and recorded audio attachments. No spoken replies
     or required transcription service (§1).

52. **Model provider default** = stateless backend proxy (`features.assistant`, SSE,
    `AssistantEvent`s); tools always in the client; other providers are the app's (178) —
    08-assistant.
53. **Generative cards** as validated data; the declarative UI card (`a2ui`) and model-written
    HTML behind flags — 08-assistant.
89. **Assistant is a card, no model access shipped.** UI, turn loop, `ModelProvider`, HTTP and dev
    stub providers; the app owns the backend; built-in leaf `assistant`, scoped to its parent's
    subtree; conversation ≤ 64KB in data via `card.assistant.record` (not audited); tool results cut
    to `maxToolResultChars` (2,000); copy keeps the conversation without `auditId`s; one turn per
    page; `ui.assistant.open` — 08-assistant.
97. **A declined confirmation ends the turn** with notice `declined`; later calls recorded unrun —
    08-assistant.
115. **Provider stream ends at `RUN_FINISHED` / `RUN_ERROR`**; the body is cancelled there —
     08-assistant.
116. **No provider → no assistant offered.** `offerAssistant` registers `ui.assistant.open` while a
     provider resolves (`providerResolves`); Plus and templates follow; existing cards stay —
     08-assistant, 05-shell.
117. **Dev assistant backend on provider APIs.** `contract/dev/assistant.mjs` (Node built-ins only)
     serves `createAssistantTurn` by calling the Anthropic Messages API or the OpenAI Chat
     Completions API with native tool definitions; key and model from the environment
     (`ASSISTANT_PROVIDER`, `ASSISTANT_MODEL`, `ASSISTANT_TIMEOUT` 300 s); dev only, no model
     access in the packages (89) — 08-assistant.
274. **Assistant panel opens cards** (Defaulted). A tool row's target and a `#/c/<id>` link in
     the reply open the card with `workspace.nav.focus` as `ui`, no confirmation (a click on an
     in-app card, like an inline tile); a missing or binned card is plain text or does nothing.
     The system prompt asks for card links in that form — 08-assistant §1, §6.
275. **A create titles the card in its `addChild`** (Defaulted). `addChild` takes an optional
     `title` (the card's first title, `autoTitle` off; ignored for a type with `canRename` false),
     so `workspace.card.create` and batch-action creates need no `rename`, which a lock on the
     initial data refuses — 01-model §3, §5.
122. **Child facts as their own field** in the turn context, inside the untrusted block —
     08-assistant.
124. **Bulk answer in the transcript.** `{ kind: "bulk", id, changes, approved }` after the asking
     row; worded `assistantBulkApproved` / `assistantBulkDeclined` — 08-assistant.
178. **No Chrome AI or BYOK provider.** The framework ships neither the Chrome built-in AI provider
     nor a dev-only browser-key provider; an app plugs either in through the mount option
     `assistant: { provider }` with any `ModelProvider` — 08-assistant.
179. **Flagged AI extensions** (Defaulted). Flags `external.webmcp`, `iframe.appTools`,
     `assistant.a2ui`, `assistant.htmlApps` in `core/flags.ts`, all off, read as `registry.flags`,
     dev `?flags=a,b`. WebMCP on the page's model context (264), following the tool list; without
     one, one console info line. App tools: `appCapabilities.tools` → `tools/list` after
     `initialized` and on `notifications/tools/list_changed`, ≤ 20, descriptions untrusted,
     annotations ignored. A2UI: type `a2ui` pinned to 0.8, flat components from a nine-component
     catalogue, literal or path values into `dataModel`, actions `render`, `updateData`,
     `userAction` (`ui` only, `lastAction`), React views only. HTML apps: a create with inline
     `html` and any domains confirms (`confirmWhen`); without domains none — 08-assistant,
     07-commands, 02-card-types. Superseded by decision 220: the `a2ui` views are framework-free, in
     every shell.
304. **Server-backed assistant tools** (Defaulted; calc-v2 A-3). Three generic pieces, no domain
     code: (1) a single-card action may declare `load(data, args, { cardId, signal })`, an async
     fetch whose JSON result `run(data, args, loaded)` adopts purely; the tool is async, rechecks the card
     after the await, carries `loaded` in `runCardAction`, refuses `declined` when aborted and
     `actionFailed` when `load` throws; (2) `ToolEnv` gains `signal` (the call's
     `CallOptions.signal`) and `current()`, and the audit `before` is the state before the call's
     first change, so any async handler, host `app.*` tools included, can await and then write;
     (3) the turn loop passes its signal to every call, so Stop aborts a pending fetch. Tools still
     run in the client (89); the application's API stays the application's — 07-commands §2, §3,
     §6.1, 08-assistant §2.

## 09 Architecture

26. **Layering.** Framework-free `src/core/` (zero deps), thin bindings, React reference shell;
    ESLint `no-restricted-imports` / `no-restricted-globals` and greps enforce it — 09-architecture.
27. **Store** `getState / dispatch / subscribe`; `subscribe` does not call at once; Svelte gets a
    store-contract wrapper — 09-architecture.
29. **Signals** through store actions and hyphenated `chlorofil-*` DOM CustomEvents; owning card
    from the event path — 09-architecture.
32. **Web Components shell and packages** — 09-architecture.
84. **ES2022 target** for the app, core and package builds — 09-architecture.
91. **Web Components shell** (Defaulted). `<chlorofil-card>` takes `commands`, `config`,
    `iconResolver`, `notice`, `titles`, `inbound`, `size`, `stage`, slots; one adopted constructable
    sheet per shadow root; `routing="none"` → `NO_HISTORY`; boot, view mount, tree, breadcrumb,
    drop, dialogs models shared in `shell-common` — 09-architecture.
92. **Packages.** npm workspaces `@chlorofil-os/{core,react,elements,vue,svelte,solid,lit}`, public
    on the npm registry (`publishConfig.access: "public"`, published with provenance); named
    per-module `exports` with `.js`; `coreExternal`
    keeps one core graph; unminified ES2022 with type-checked `.d.ts`; `theme.css` — 09-architecture.
102. **Core performance.** Batched path-copy, inbound-reference map, memoised bins, per-node search
     cache; `bench:core` and `gen:workspace` dev tools outside `check` — 09-architecture.
133. **WC card actions.** `<chlorofil-card actions>`; toolbars `[Add] | [Share, ⋮] | [Zoom out]` and
     `[Add] | [⋮] | [Open]`; recommended actions on the stage card only — 09-architecture, 05-shell.
134. **WC dialogs and menus** in vanilla DOM: native `<dialog>` with `showModal()`, card menu as a
     manual `popover`; shared shell-common models — 09-architecture.
135. **WC workspace menu** with Data group and transfer / share tools; `#/s/<token>` redeemed —
     09-architecture.
136. **WC parity.** Switcher and palette, Pinned and Recent, Jump to…, hover peek, drag and drop,
     `wide` tiles, crumb folding, the dock, the confirmation dialog; `options.sandboxOrigin` and
     `assistant`; palette Delete / Empty trash confirm — 09-architecture.
147. **Framework repo and application repo.** This repo is the framework; applications are
     separate repositories built on the packages. Host pages and fixture types live in
     `chlorofil-os/test/e2e/fixtures/host/`; framework PWA support is Web Push only — 09-architecture.
175. **Mount handle and package gaps.** `mountChlorofil` returns `ChlorofilMount` (`store`,
     `commands`, `focusCard(id)`, `unmount()`; the names of `<chlorofil-workspace>`'s members);
     `@chlorofil-os/react` exports `NOTE_TYPE`; `@chlorofil-os/core` ships `sandbox-proxy.html`
     (copied from `public/`), which an app with `sandboxOrigin` serves — 09-architecture,
     02-card-types.
177. **Framework-free built-ins for elements.** `@chlorofil-os/elements` exports `containerType` and
     `noteType` with vanilla DOM views (`src/builtins/types.ts`) on the shared view-less definitions
     in `shell-common` (`containerData.ts`, `noteData.ts`), so a Web Components app needs no own
     root type; the element still registers none itself — 09-architecture, 02-card-types.
267. **Mount ready and boot-owned saving.** The boot attaches the persistence loop before it
     resolves (one workspace as several), so a write made as soon as the mount has a store is
     saved; `Boot.dispose` flushes and stops it. `ChlorofilMount.ready` and `<chlorofil-workspace>`'s
     `ready` resolve once the boot has resolved and the caller's role on the root is known (at once
     without roles); they never reject (a failed boot goes to `onError`, Try again can still boot)
     and stay pending after unmount; the element hands out a new one on a restart after it
     resolved. Multi-workspace seeds the first workspace the boot creates also when the directory
     stored it with a child-less root (a backend's `POST /workspaces`); a backend workspace the
     boot did not create is never seeded, an application awaits `ready` and seeds idempotently
     itself — 09-architecture §5.1, §5.2, 06-persistence-sync §1.2, §2.2, §9.1.
278. **App stylesheets in the WC shell's shadow roots** (Defaulted; amends 91).
     `ShellOptions.cardStyleSheets?: readonly CSSStyleSheet[]`: `<chlorofil-workspace>` and every
     `<chlorofil-card>` adopt the shell sheet, then these in their order, the same shared sheet
     objects in every root, so an app's card views use its CSS without a `<style>` per mount. The
     light-DOM shells (React, Vue, Svelte, Solid, and Lit, whose elements render into their light
     DOM) need none: the page's CSS already reaches their card views — 09-architecture §5.1,
     §5.2, §5.4, 05-shell §1.2.
279. **Tailwind an optional peer of `@chlorofil-os/react`** (Defaulted). `peerDependenciesMeta`
     marks `tailwindcss` optional beside `@tailwindcss/forms` (113): a host that uses only
     `fromReact`, `useCardQuery` or the React wrapper (280) with the Web Components shell, whose
     sheet is compiled in, builds no Tailwind. The ranges stay React 18 and Tailwind 3; a host
     that mounts `mountChlorofil` still needs Tailwind and the preset — 09-architecture §7.
280. **React wrapper** (extends 238; phase F4 of decision 222). `src/wrappers/react.ts` is
     `<ChlorofilWorkspace>` for React 18, shipped from `@chlorofil-os/react` (`scripts/packages.mjs`
     `modules`, `externals`; `@chlorofil-os/elements` a dependency of `react`). React 18 sets a
     custom element's props as attributes and gives its properties only through a ref after
     insertion, so the wrapper makes the element (`createWorkspaceElement`), puts the inputs on it
     in a layout effect and then appends it to a host `<div>` styled `display: contents` inline (no
     Tailwind needed, 279); it starts once. Callback props `onFocusChange` … `onError`,
     `className` on the element, the forwarded `ref` the element; the element leaves a microtask
     after the effect's cleanup unless the effect ran again, so `StrictMode` does not restart it.
     No JSX `IntrinsicElements` typing: the other wrappers ship no framework template typing for the
     tag either. Demo page `wrappers/react.html`,
     host `wc-react`, in `wrappers-criteria` — 09-architecture §5.5, §7, 10-shell-conformance §1.
282. **Native shell hosts on the packages.** `@chlorofil-os/{vue,svelte,solid,lit}` each export
     `./tailwind-preset` (the `chlorofil` preset, `chlorofilContent` naming the package's own built
     files), `./theme.css` and `./icons` (`SHELL_ICONS`, `shellIconResolver`: the SVG markup of the
     icon names the shells and built-in types draw, generated from Lucide's data, for the mount's
     `iconResolver`), and from their entry the host API `@chlorofil-os/react` exports (storage
     factories, workspace directories, built-in type definitions and ids, option and view UI
     types; `src/builtins/hostApi.ts`). A native-shell host installs its shell package, core, its
     framework and Tailwind 3; no React. The entry bundles no icon table and `iconResolver` is
     optional; `tailwindcss` is the host's dependency, not a peer of these packages (a wrapper
     host needs none). Packaging checks P5 and C9 — 09-architecture.

## Plan and process

87. **Node 24** everywhere (`engines.node >=24.18`); CI on `ubuntu-24.04`, actions on Node 24 majors.
109. **Vitest** 5.0.3 for pure `src/core` unit tests in `test/unit/core/`, Node environment, no
     coverage or DOM; `npm run test:unit` in `check`; state built through public core APIs.
266. **Vitest runs the browser suites.** `npm run test:e2e` is `vitest run -c vitest.config.e2e.mjs`:
     the global setup builds and starts the dev server, a suite stays plain Node ESM on the
     Playwright library, loaded by Node in a process of its own, and each check its reporter
     records is one test. `E2E_JOBS` suites at a time, the `SERIAL` ones alone after them;
     `E2E_SUITES`, `E2E_SHARD` and suite names select; one project per host when `E2E_SHELL` names
     several.
132. **Pinned images.** Base images pinned `image:tag@sha256:…`.
