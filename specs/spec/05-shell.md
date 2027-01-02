# 05 Shell

Navigation, card actions, search and palette, notices, accessibility, theming, rendering limits.
Every control is a registry call with caller `ui` (07-commands). A control the card's type can
never use is not shown; one refused now is disabled (`aria-disabled`, still focusable) with the
refusal worded by `strings.refusals` as its tooltip (§6.4; `title` on a menu item or a row) and
`aria-description` (decision 67); a type overrides either per action (`controls`, 02-card-types).
DS = `specs/design-system.md`. Per-shell features and the DOM hooks, roles and names the e2e suites
query: [10-shell-conformance](10-shell-conformance.md).

## 1 Stage and layouts

### 1.1 Single stage

One pointer `ui.focusId`; the stage renders `selectNode(tree, focusId)` at `full` size in the one
full card frame (`card` surface, `border`, card radius, title bar per DS §1.10). Exactly one card
is full. Root is an ordinary card except: not deletable, no Zoom out, not movable, copyable or
dockable. A leaf card is never the stage card (§2.10).

### 1.2 Layouts

`ui.shellLayout`: `cards` (default) or `classic`. Same parts in both; the layout places the
breadcrumb and workspace actions and docks or overlays the panel.

```text
cards:   ┌ stage card ─────────────────────────────────────────────────────────────────────┐
         │ [≡] │ crumb ›▾ … ›▾ current │ icon 1.2 Title │ [+] │ [Share] [⋮] │ [Zoom out] │ [⋯] │
         ├ "Not saved" banner ─────────────────────────────────────────────────────────────┤
         │ full view                                                                       │
classic: top bar: [≡] │ breadcrumb │ [jump][theme][export][status][import][assistant][⋯]
         panel (docked, w-72) │ stage (icon, number, H1, toolbar)
```

- `cards`: no top bar, no permanent sidebar. Title bar: `[≡]` (`PanelLeftOpen` / `PanelLeftClose`,
  `showPanel` / `hidePanel`, `aria-expanded`, `aria-controls`, `aria-keyshortcuts` `Control+\` or
  `Meta+\` on macOS/iOS, `ui.panel.toggle`), breadcrumb (flexible item, never pushes the toolbar or
  `[⋯]` out), type icon, `NumberBadge`, H1 editable title, toolbar (§4.1), `[⋯]`. Save-failure
  banner under the title bar. Panel docked at ≥ 1024px as a card left of the stage card (decision
  223), overlay below; dock right of the stage card.
- `classic`: `<header>` top bar h-12 with the toggle, breadcrumb, `IconButton`s and `[⋯]`; the
  save-failure banner sits there. Panel docked at ≥ 1024px, overlay below. Dock right of the
  stage area.
- Option `layout: { default: "cards" | "classic"; userCanChange: boolean }` (default `cards`,
  `true`; React prop, `<chlorofil-workspace>` attributes; not persisted). Effective layout =
  `ui.shellLayout` when `userCanChange` and set, else `layout.default`. With `userCanChange: false`
  the stored value is ignored, the Layout item hidden and `ui.layout.set` fails `canCall`.
- `ui.shellLayout` unset until the user picks (`setShellLayout`); persisted, global, not exported.
  Switching changes no focus, URL or history. `ui.panelVisible` unset = layout default (`cards`
  false, `classic` true); `togglePanel` writes it, `setShellLayout` clears it. Shells read
  `selectShellLayout(state, layout)` / `selectPanelOpen(state, layout)` only.
- `transfer?: { import?: boolean; export?: boolean }` (default both true, decision 325): false
  leaves that half out of the workspace menu, the classic top bar and the palette, and its tools
  (`workspace.import`; `workspace.export`, `workspace.export.markdown`) refuse every caller
  `refused`.
- Other mount options: `chrome` (§4.1), `strings: Partial<ShellStrings>` (§11), `locale` (BCP 47,
  §11; decision 221), `cardStyleSheets` (the app's constructable sheets the Web Components shell
  adopts in its shadow roots; the light-DOM shells need none, 09-architecture §5.4, decision 278).

### 1.3 Workspace menu

One `role="menu"` opened by `[⋯]` (`Ellipsis`, `workspaceMenu`) and the panel's workspace header;
menu pattern §3.2. No global "Add card" (DS §3.8). Items exist while their tool is registered;
an item whose tool is refused `unknownType` (its system type not registered, `builtInTypes: false`)
is left out, not disabled (decision 323):

| Group | Items |
| --- | --- |
| Tenants | "Tenants · {me.name}": a `menuitemradio` per tenant (`workspace.tenant.open`, the active one checked); more than one tenant only (decision 317) |
| Workspaces | per workspace a `menuitemradio` (`workspace.directory.open`); New workspace… (only while the directory manages workspaces, decision 324); Manage workspaces… (left out while its dialog would only list them: a directory that does not manage workspaces, no Members tab, one tenant; decision 330) |
| Navigate | Jump to card… (`ui.switcher.open`); Show / Hide navigation panel (`ui.panel.toggle`); Templates; Activity (`ui.activity.open`, focuses the activity card, §5.2); Notification settings… (`ui.notifications.open`); Keyboard shortcuts (`ui.shortcuts.open`, focuses the shortcuts card, §5.4); Tool approvals (`ui.approvals.open`, focuses the approvals card, §5.6); Debug (`ui.debug.open`, focuses the debug card, §5.5) |
| View | Theme (`ui.theme.set`); Layout: Cards / Classic (`menuitemradio`, `ui.layout.set`) |
| Data | Export (`workspace.export`), Export as Markdown, Import… (`workspace.import`); each half left out with `transfer: { export: false }` / `{ import: false }`, the group with its last item (decision 325) |
| Assistant | `menuitemcheckbox` (`ui.assistant.open`; checked while an assistant card is docked, unchecking calls `ui.card.undock`) |
| Status | save status; sync status at L2+ (non-focusable) |

- From `sm`: two columns (Tenants + Workspaces + Navigate | the rest), status under both. Grows to 8px
  above the viewport bottom (≥ 60vh, `menuFitBelow`), then scrolls (decision 144).
- Save-failure banner `role="alert"`; `<html data-save-failed>` while shown.
- Manage workspaces (decisions 108, 253): a tenant picker (`select`) with more than one tenant, then
  a `tablist` Workspaces | Members while `workspace.members.setRole` passes `canCall` (decision 318):
  - **Workspaces**: open; rename; delete (confirmed, never the last, only with root `owner` or
    tenant `admin`); create by title and, with more than one of the mount's `rootTypes`, root type.
    A directory whose `manages()` is false only lists and opens: no New, Rename or Delete
    (decision 324); without a Members tab or a tenant picker the menu leaves the dialog out
    (decision 330).
  - **Members** (`workspace.members.*`): scope Workspace (the active workspace's root grants) or
    Tenant (tenant `admin` only); name, email, role select, Remove (no confirmation); invite by
    email; "You" on the user's own row; inherited roles read-only, all read-only without the role;
    every refusal inline `role="alert"`, `lastOwner` / `lastAdmin` included; reloaded after each
    write and switch. Hidden below L4.
  - Markers `activeWorkspaceBadge`, `workspacePending`. A switch announces `openedWorkspace`, a
    tenant switch `openedTenant` ("Opened {tenant}: {title}").
- Account: `me.name` labels the Tenants group (decision 317); tenant chrome (the group, the
  picker) is hidden with one tenant, and locally.
- Empty tenant (decision 319): with no workspace in the active tenant (a switch into an empty
  tenant, access to the last one lost, or it deleted elsewhere; the user's own delete of it stays
  refused, `lastWorkspace`) the shell shows a modal dialog that does not close: `emptyTenantTitle`
  "No workspaces in {tenant}", `emptyTenantBody`, a title field and New workspace
  (`workspace.directory.create`), and the tenant picker with more than one tenant. Emptied while
  open (`emptied`, 01-model §9), its text starts with the reason, "This workspace was deleted." or
  "You no longer have access."

### 1.4 Dock

Decisions 90, 93, 94, 123, 136, 239, 246, 247, 322, 323. A card with `canDock` (default true), not root, not a
leaf, shows its full view in a side slot (toolbar, card menu, Undock). Docking needs the `dock`
type: without it (`builtInTypes: false` and no `dockType`) `ui.card.dock` is refused `unknownType`
and the card menu has no Dock items (decision 323).

- The slot shows one docked card, `ui.dockedCardId` (persisted; dropped on delete, trash,
  archive, `canDock` turning false, import); further docked cards are tabs (Dock tabs, below).
  `ui.card.dock {cardId}`, refused `notDockable`, or `readOnly` under a root that allows nothing
  (06-persistence-sync §9.1); `ui.card.undock {cardId?}`; menu `dockToSide` / `undock`.
  `ui.assistant.open` docks an assistant card.
- Below 1024px it overlays the stage body at the right edge, below the title (and top) bar.
- One state at a time: docking the stage card or its ancestor moves the stage to the card's parent.
  Opening the docked card from anywhere keeps the stage, answers `{ id, docked: true }` and focuses
  the dock (`data-dock-focus`, else its H2); Zoom out skips every docked ancestor; a URL naming it
  is put back. Its tile is a dimmed placeholder (`docked` badge, no view; activation `showInDock`;
  menu Undock). Undock puts the parent on the stage, focus on the tile.
- `dock: { placeholder: false }` (decision 322; default true) draws no placeholder: a grid of a
  card's children (on the stage or in the dock) and a canvas leave docked cards out, also of a
  Shift-click range. On a canvas the card keeps its cell. With every card there docked, the text
  `allDocked` ("All cards here are docked.") replaces the tiles. When `ui.card.dock` takes the
  focused control away with the tile, focus goes into the dock. The other layouts, child previews,
  a query's grid and the navigation panel list the card as before.
- The dock body, a docked container's child tiles (also drag sources) and the placeholder are drop
  targets; the docked card is not a source. Escape and Alt+↑ inside do nothing.
- Width 360px, 280–640 by the left-edge `separator` handle (`resizeDock`, `aria-valuenow`; ←/→
  ±16, Shift ±64, Home/End, double click resets): `ui.dock.setWidth {width}` on release, device
  pref `ui.dockWidth` (kept on import, not audited, decision 114). ≤ half the row; as overlay ≤
  stage width − 1rem.
- Bottom slot (decision 239): the mount option `dock: { bottom: true }` (default off) adds a
  second slot, a full-width row under the stage (in `cards` under the navigation panel too), at
  every viewport width and never an overlay. It shows its own card, `ui.bottomDockedCardId`,
  beside the side slot's.
  - Both slots can be in use at once, a card in one slot at most (docking it to the other slot moves
    it). Every rule above holds for both (never the stage card, dimmed placeholder tile, Zoom out
    skips it, dropped on delete or `canDock` off, focus goes into the dock showing the card).
  - `ui.card.dock {cardId, position?}` (`side` default, `bottom`); `ui.card.undock`
    `{cardId?, position?}` (`cardId` wherever it is docked; else the active tab of `position`'s slot,
    unnamed: the side slot when a card is there, else the bottom one). Menu: `dockToSide` and
    `dockToBottom`, each `undock` on the card in that slot.
  - Height 280px, 200–480 by the top-edge `separator` handle (horizontal; ↑/↓ ±16, Shift ±64,
    Home/End, double click resets): `ui.dock.setHeight {height}` on release, device pref
    `ui.dockHeight` (kept on import, not audited); ≤ half the page.
  - Every dock frame carries `data-dock-position` (`side` | `bottom`) beside `data-docked-card`,
    for a full view that lays itself out for the column or the row.
  - Without the option the tools take no `position` and `ui.dock.setHeight` is not registered
    (`registerUiTools` option `dockBottom`).
- WC shell: `<chlorofil-card dock>` (or `dock="bottom"`). A shell without a dock registers none of
  `ui.card.dock`, `ui.card.undock`, `ui.dock.setWidth`, `ui.assistant.open` (`registerUiTools`
  option `dock`) and undocks at boot (`createBoot` `shell.dock: false`).
- Dock tabs (decisions 246, 247, 262): each slot holds its dock card (02-card-types §4), shown in
  the `tabs` layout (03-views §3.1); `ui.dockedCardId` / `ui.bottomDockedCardId` name the card shown,
  the target X of the dock card's active link (derived from the dock cards on every change).
  - Docking X adds a `link` to X to the slot's dock card and activates it; already there →
    activates it; in the other slot → its link moves. X stays in its place in the tree; its tile
    there is the placeholder above. The single-card rules above hold per tab.
  - Closing a tab (its close button, Delete in the strip, Undock) deletes the link: X is undocked.
  - A link goes when X is deleted, trashed, archived, `canDock` turns false or on import; the
    right neighbour (else the left) becomes active; an empty dock card closes the slot.
  - One tab: no strip, the dock frame's title bar is X's (number, title, menu). From the second
    tab the title bar reads "Dock" and the strip runs edge to edge under it (decision 262).
    Opening a docked X activates its tab, then focuses as above.
  - `ui.assistant.open` docks the assistant card as an ordinary tab.
  - Bottom slot in every shell with a dock (decision 247).

### 1.5 Page holds

Decision 195. An app's long-running work (an upload engine that runs on after its card view
closed) holds the page: `ChlorofilMount.hold(reason)` / `<chlorofil-workspace>.hold(reason)`
(09-architecture §5), or `ctx.holdPage(reason)` from a full view (03-views §1.7, released at
unmount). Each returns `{ release() }` (idempotent). State: core `createPageHolds()` per mount (`get()` oldest first,
`subscribe`); no React context.

- Indicator: while any hold is active, a `role="status"` strip `[data-page-hold]` (`pageHoldBanner`,
  `accent` tokens) with the newest hold's reason, and `strings.pageHeldMore` ("{reason} (+{n}
  more)") with more than one; beside the storage banner (§1.2: under the stage card's title bar in
  `cards`, in the top bar in `classic`). Gone with the last release.
- Leave guard: one `beforeunload` listener per mount (shell-common `guardUnload`), registered
  while any hold is active, calling `preventDefault()`; removed with the last release and at
  unmount (or element disconnect). The browser's own leave dialog cannot be replaced or
  worded: the in-app indicator is the themed part, the browser box only confirms.
- `unmount()` releases the mount's own holds.

### 1.6 Tile spans (decisions 211–214)

The mount option `tiles` (`ShellOptions.tiles`, all shells; `<chlorofil-workspace>`'s
`options.tiles`), every key defaulted:

| Key | Type | Default | Effect |
| --- | --- | --- | --- |
| `column` / `row` / `gap` | px | 288 / 148 / 24 | grid track width, row unit, gap; given, set on the mount's container or host as `--chlorofil-tile-column`, `-row`, `-gap` (page CSS on any ancestor sets them otherwise, like `--chlorofil-motion-scale`) |
| `maxCols` / `maxRows` | 1–6 | 3 / 3 | the largest span anyone can set |
| `packing` | `"ordered"` \| `"dense"` | `"ordered"` | `grid-auto-flow: row` or `row dense` (dense: visual order may differ from tree order) |
| `fit` | `"row"` \| `"none"` | `"row"` | `row`: tiles fill row bands, each band as tall as its first tile, the rest narrowed to its free columns and drawn at its height, so no tile wraps (decision 217; the columns stretch to the full width in both modes, decision 218; drawn only, a container's grid option `fit` overrides) |
| `resize` | `{ handle?, menu?, keys? }` | all true | which resize affordances exist (the resize handle and its keys, the card menu's Size list) |
| `presets` | `{ label, cols, rows }[]` | Small 1×1, Medium 1×2, Tall 1×3, Wide 2×2, Large 2×3, Banner 3×1 | the card menu's Size list; `[]` hides it |
| `scope` | `{ layouts?: string[]; docked?: boolean }` | `{ layouts: ["grid"], docked: true }` | the layouts that honour spans (others draw 1×2), whether a docked container's grid does (clamped to its width) |
| `clamp` | `"shrink"` \| `"keep"` | `"shrink"` | on a grid narrower than a span: the columns that fit (the grid's column count measured on resize), or keep it and scroll |
| `storage` | `"card"` \| `"parent"` | `"card"` | where `workspace.card.setTile` stores an override: `CardNode.tile`, or the parent's grid options `childSpans` and `childShapes` |
| `breakpoints` | `true` \| `Record<name, px \| { min: px; maxCols?: 1–6 }>` | none | responsive spans (§1.6.2, decisions 259–260): name → the least grid width it applies from; `true` = `{ sm: 600, md: 900, lg: 1200 }`; none = every grid at `base` |

Values of the wrong kind fall back to the default. Resolution, the type fields and the grid
options: 02-card-types §1, §2.1, 03-views §3.1. Dev hosts: `?tiles=<json>`. `fit`: decision 217;
`presets` and `resize.menu` drive the card menu's Size submenu (§3.1); `resize.handle` and
`resize.keys` apply to the resize handle (below).

Resize handle (all shells; shell-common `tileResize.ts`): a corner grip at a tile's
bottom-right, `nwse-resize`, shown while the tile is hovered or holds focus under a fine pointer
(none under `(pointer: coarse)`), only where the tile can be resized: `resize.handle` on, the type
not `resizable: false`, a grid that honours spans (`scope`, the container's `spans`) and a
`workspace.card.setTile` the registry accepts (not locked, not in a bin). Not on a docked
placeholder, a board lane or a bin tile.

- Drag: snaps the tile's box to whole tracks of its grid (the computed column, row unit and gaps)
  within the resolved limits (the type's `tileSpans`, the container's and the mount's maxima, the
  grid's columns; an `allowed` list snaps to its nearest span); a dashed `primary` outline of the
  snapped span with a "2×1" label shows in the top layer (no layout shift). The release makes one
  `workspace.card.setTile` (none when unchanged); Escape cancels (and is not a zoom out).
- Keys (`resize.keys`): the handle is a focusable `slider` named "Resize {title}" (`resizeTile`),
  valued "2 by 1" (`tileSpanText`); Shift+←/→ one column less or more, Shift+↑/↓ one row, each one
  call. With `resize.keys: false` it is pointer only (out of the tab order and the accessibility
  tree).
- It never starts a card drag (`data-no-drag`; its presses and clicks stop at it); a drag from the
  tile's body still moves the card.
- With breakpoints (§1.6.2) it writes the grid's active breakpoint: its call carries
  `breakpoint`, and its limits use that breakpoint's `maxCols`.

#### 1.6.1 Tile shapes (decisions 257–258)

A tile draws its resolved shape (02-card-types §1) in every shell; its frame carries
`data-tile-shape` (`rect`, `circle`, `pill`, `hexagon`). shell-common `classes.ts`
`tileShapeFrame` holds the classes (Tailwind only):

- The frame stays the rectangular grid box. For a shape other than `rect` its own border,
  background and shadow go; its `::before` draws the surface (`bg-card`, 3px in from the box):
  `circle` an ellipse of the box (`rounded-[50%]`, bordered), `pill` fully rounded ends on the
  short side (`rounded-full`, bordered), `hexagon` a flat-top hexagon with its points left and
  right (`clip-path: polygon(…)` through an arbitrary value, a drop shadow instead of a border).
- Safe box: the frame's padding insets the bar and the view box into the largest centred box
  inside the shape: `circle` 14.65% of each axis, `pill` 14.65% of the shorter side on every
  edge, `hexagon` 25% of the width left and right; `rect` none. `ctx.tile.safe` gives these
  insets in px (the frame measured with the view box; core `tileSafeInsets`). Views need nothing
  else: the view box lies in the safe box, and `ctx.tile.width` / `height` are its size, so the
  built-ins' fit counts follow.
- Hit area: the frame takes no pointer events; its surface and content do, so a press outside
  the shape reaches what lies under it. The resize handle stays at the box's corner.
- Focus ring: a shaped tile's `::after` draws the ring along the shape (a 2px `ring` border for
  `circle` and `pill`, the hexagon outline for `hexagon`) instead of the box ring. The selection
  ring, the reorder line, the nest ring, the drag ghost, the resize outline and the zoom keep
  the rectangular box.

#### 1.6.2 Breakpoints (decisions 259–260)

With `tiles.breakpoints`, each tile grid (stage, dock, nested) measures its own content width
(shell-common `observeGridMeasure`, one ResizeObserver with the column count) and takes the
largest breakpoint whose `min` it reaches, else `base`; it carries `data-tile-breakpoint`, and its
tiles resolve their spans at it (02-card-types §1). A breakpoint's `maxCols` caps spans there
(else the next smaller breakpoint's, else `tiles.maxCols`). `ctx.tile.breakpoint` is the active
one. Resizing the window (or a panel) past a `min` redraws the spans; `fit` and `clamp` apply to
the result. The resize handle and the Size submenu write the active breakpoint only (their calls
carry `breakpoint`; the Size item reads "For this width" as its second line). `canvas` grids use
`base`. Without the option nothing changes: every grid is `base`, calls carry no `breakpoint`.

### 1.7 Canvas (decisions 254–256)

A container whose layout is `canvas` (03-views §3.1) draws its child tiles at their cells
(shell-common `canvas.ts`, all shells):

- Frame: `data-canvas` on a CSS grid of fixed tracks from the grid geometry (§1.6 `column`, `row`,
  `gap`; a container's own grid options over the mount's), `--chlorofil-canvas-cols` columns and
  `--chlorofil-canvas-rows` rows: the content's extent plus `tiles.maxCols` / `tiles.maxRows`, so
  there is room to move and grow and nothing more (fit to content). It scrolls on both axes (the
  pan); there is no canvas zoom.
- Tile: a `data-canvas-item="<id>"` frame placed at grid line `x + 1` / `y + 1` spanning the
  resolved span, `z-index` = its `z`, `data-canvas-x` / `-y` / `-z` the drawn position,
  `data-canvas-auto` while auto-placed; inside, the card's thumbnail (its title bar, menu, drag
  and drop, resize handle and selection as on a grid), or for a docked card its placeholder (§1.4).
  DOM order is tree order.
- Move handle: a 40×12 grip pill centred on the tile frame's top edge, `move` cursor, shown while
  the tile is hovered or holds focus under a fine pointer (always under `(pointer: coarse)`), only
  where `workspace.card.setPosition` is accepted. A focusable button named "Move {title}"
  (`moveTile`), described by the position "column 3, row 2" (`tilePositionText`, 1-based).
  - Drag: moves the tile frame by whole cells (a transform; no layout shift), held at column and
    row 0; the release makes one `workspace.card.setPosition { cardId, x, y }` (none when
    unchanged); Escape cancels (and is not a zoom out). The press never starts a card drag
    (`data-no-drag`; its presses and clicks stop at it).
  - Keys: ←/→/↑/↓ one cell, Shift+arrows four, each one call, held at 0; the handle keeps focus.
- A move raises the tile (`z`, decision 255). The layout picker (§4.4) offers "Canvas" for a
  container (not a query card); switching away keeps `positions`, so switching back restores them.

## 2 Navigation

### 2.1 Zoom in and out

- In: tile Open or icon tile, panel row, crumb-menu item, switcher result, menu Open, sibling
  keys, link target, layout row open. `focus(id)`, one history entry, stage scrolls to top, focus
  to the stage H1.
- Out: Zoom out (`Minimize2`), Escape, Alt+↑, a crumb or `…` item, a card drag resting on a
  crumb (decision 192), Back. `focus(ancestorId)`, one history entry, focus to the tile just left
  if visible, else the H1.
- While a modal dialog is open, focus-on-navigate does not run.

### 2.2 Breadcrumb

- `<nav aria-label="Card path">` with an `<ol>`. Ancestors are buttons (`workspace.nav.focus`);
  the current card plain text, `aria-current="page"`, `primary`. Titles only.
- Each `ChevronRight` (12) after a crumb is a menu button (28×28, `cardsIn`) listing that crumb's
  non-leaf children; the one on the path has `Check` and `aria-current="true"`. > 12 items scroll.
  No separator after the current crumb, except before a forward trail.
- Forward trail (`chrome.crumbTrail`, default on, decision 186): after a zoom out, the cards
  between the current card and the deepest card visited on its path follow the current crumb as
  dimmed ancestor-style crumbs (separators, drop targets, a click focuses). A focus off that path
  starts a new trail; the trail is shell-local, not persisted. Forward crumbs shrink first.
- Widths: ancestor ≤ 160px, current ≤ 320px, truncated with `title`. > 5 items: root, `…`
  (`showHiddenPath` menu of hidden ancestors), last 2 ancestors, current. Narrow: ancestors shrink
  to min(text, 3rem), then fold into `…` (kept longest: parent, root, nearest outwards); current
  shrinks last; re-fits on resize. Never wraps.
- Crumbs are drop targets; separators and `…` are not. Ancestor and forward-trail crumbs are
  spring-loaded: a card drag resting on one for 700ms zooms there and goes on (decision 192,
  [03-views §4](03-views.md)); a drag cancelled after such zooms returns to the stage it started
  on, undoing their history entries while the history is still at them (decision 194).

### 2.3 Navigation panel

`NavPanel`, `<nav aria-label="Workspace">`.

| | `cards` ≥ 1024px | `cards` < 1024px | `classic` ≥ 1024px | `classic` < 1024px |
| --- | --- | --- | --- | --- |
| Mode / default | docked (a card), closed | overlay, closed | docked, open | overlay, closed |
| Open state | `ui.panelVisible` | `ui.panelVisible` | `ui.panelVisible` | shell-local, closed on load and on narrowing |

- Surfaces (DS §2.5): docked in `classic`, the panel recedes (`muted` at 40%, rows dimmed until
  hover or current); docked in `cards`, a card (`card` surface, radius `card`, `shadow-sm`, 8px
  from the stage card, as the dock) with the same rows; the overlay is a `popover` surface.
- Overlay: left edge, card-styled, 8px inset, the panel width (≤ 100vw − 48px), non-modal ≥ 640px,
  `inert` when closed. Closes on toggle, `Ctrl/Cmd+\`, Hide, Escape, row activation, menu Rename,
  and a pointer-down outside (not swallowed). Docked: the panel width, stage reflows, stays open.
- Width (decision 206) 288px, 240–480 by the right-edge `separator` handle (`resizePanel`,
  `aria-valuenow`; →/← ±16, Shift ±64, Home/End, double click resets), docked and overlay: a drag
  previews live (the stage reflows beside the docked panel), `ui.panel.setWidth {width}` on release,
  device pref `ui.panelWidth` (kept on import, not audited, decision 114). The handle is invisible
  until hover or focus (the dock's strip, `panelResizeHandle`); none under a coarse pointer or
  below 640px (the sheet keeps its own width, §2.8). Shared with the dock: shell-common
  `attachResizeHandle`.
- `ui.panel.toggle {open?}` from every toggle; in the narrow `classic` overlay it flips the
  shell-local state.
- Hover peek: closed panel, mouse (`pointerType === "mouse"`, `(hover: hover) and (pointer:
  fine)`), nothing dragged or open, pointer ≤ 8px from the left edge for 300ms. No focus move, no
  write; hides 400ms after leave unless focus is inside; Hide becomes `keepPanelOpen`
  (`ui.panel.toggle {open: true}`).
- Contents: workspace header (root title, `ChevronsUpDown`, `workspaceMenuOf`) and Hide; Jump to…
  (search-styled button, `jumpShort`, hint "Ctrl K" / "⌘K" `aria-hidden`, `aria-keyshortcuts`,
  named by its text with no `aria-label` (§6.1), `ui.switcher.open`); then scrolling sections
  Pinned (`ui.pinned`), Recent (first 5; none with `chrome.recent: false`, decision 325), Cards
  (tree). Empty sections hide. Section headings are disclosures; collapse in
  `ui.collapsedSections` (`ui.panel.setSection`).
- Rows: icon (16), title (`title` = home path), badge (§4.11); no numbers; 32px (44px coarse).
  Named by their content (title, bin suffix, badge), no `aria-label` (§6.1). The focused
  card's row: `muted` background, `accent` text, `aria-current="page"`. Activation `workspace.nav.focus`. Right-click, Shift+F10, ContextMenu,
  long-press and the hover `⋮` (`tabindex="-1"`, `aria-hidden`) open the card menu. Not drag sources
  or drop targets.
- Pinned: `ui.pins.add` / `.remove` (appends), `ui.pins.move` (Alt+Shift+↑/↓, menu Move up /
  down). No cap. A pin of a binned card stays, muted with `inTrash` / `inArchive`, opening the
  bin; permanent delete prunes it. Not exported; no cross-tab merge (decision 66).
- Cards tree: from root (level 1, no chevron, always expanded). `role="tree"` (`cardsSection`),
  `treeitem`s with `aria-level`, `aria-setsize`, `aria-posinset`, `aria-expanded` (non-leaf
  children only). Leaf cards are not rows (decision 156). Chevron toggles `ui.tree.setExpanded`
  (outside the tab order); it and the row's hover `⋮` are 24px square, 14px icons, in all shells.
  `ui.expandedRows` persisted; every focus change expands all ancestors and scrolls the row into
  view (`block: "nearest"`); a user collapse holds until the next focus change. Only expanded rows
  render.
- Selection (decision 157): the Cards tree is `aria-multiselectable`; Space and Ctrl/Cmd+click
  toggle, Shift+click and Shift+↑/↓ extend among siblings of one parent; `aria-selected`. One
  shell selection (03-views §3.3, `ui.selection.set`), cleared on focus change and by Escape
  (`ui.selection.clear`).
- Keys (APG tree): one tab stop per tree (roving); Up/Down, Right/Left expand-collapse or move,
  Home/End, type-ahead, Enter, Shift+F10. Pinned and Recent are single-level trees.
- Focus: opening focuses the focused card's row (Cards heading if collapsed); closing returns
  focus to the prior element (H1 if gone); hiding the docked panel with focus inside → H1; focus
  already outside stays. A menu opened on a row closes with the panel.
- More than one workspace: shows the active one; pins, recent, expanded rows per workspace;
  `collapsedSections`, `panelVisible`, `panelWidth` device prefs (decisions 106, 206).

### 2.4 Key ownership

For any keydown, innermost first (bubble):

1. The focused element in a card view; consuming = `preventDefault()` + `stopPropagation()`.
2. The card's container (the `mount` element, 03-views); consuming = `preventDefault()`.
3. Modals and menus handle Escape on their own element, never `window`.
4. The key controller (`src/core/browser/keys.ts`), the one `window` listener. It ignores
   `defaultPrevented`, `isComposing` and editable originating targets (`composedPath()[0]` is
   `input`, `textarea`, `select`, `[contenteditable]`) except for Ctrl/Cmd+K, `Ctrl/Cmd+\`,
   Ctrl/Cmd+/. Unconsumed Escape: clear a selection, else close an open or peeking overlay
   panel, else zoom out; root no-op. Escape and Alt+↑ from inside the dock are left alone.
5. It only calls tools: `ui.selection.clear`, `ui.panel.toggle {open: false}`,
   `workspace.nav.zoomOut`, `ui.switcher.open`, `workspace.undo`, `workspace.card.move`, §2.6.
   `KEYMAP` is data: `{ key, tool, args, when?, name, group, singleKey? }`, first match wins.
6. Iframe apps relay unconsumed Escape, Ctrl/Cmd+K, `Ctrl/Cmd+\`, Ctrl/Cmd+Z; rule 4 applies.

`EditableText` cancel calls `preventDefault()`; `defaultPrevented` is the only signal trusted.

### 2.5 Deep links and history

- `#/` root, `#/c/<uuid>` card (`#/c/root` rewritten to `#/`): the plain forms, still read; the
  canonical ones name the workspace (below). `#/settings/channels` opens Notification settings
  (OAuth return), then the card hash. `#/s/<token>`: 06-persistence-sync.
- Each user focus change, zoom out included, assigns `location.hash`; `hashchange` → `focus(id)`
  without pushing. On load the hash wins, else `ui.focusId`. A `hashchange` that moves the focus
  within the active workspace (Back, Forward, a pasted URL) runs as the shell's zoom
  (02-card-types §1 "Motion"; `HashSyncOptions.navigate`, decision 205); load, links and
  workspace switches focus without one.
- Unknown, deleted or malformed (`#/c/`, bad escape, extra segments, other `#/…`, unsupported
  `#/s/…` / `#/settings/channels`): focus root, `replaceState` `#/`, warning `notFound` (decision
  120). Only `""`, `#`, `#/` are silent.
- A leaf's hash focuses its parent and reveals the leaf (§2.10; `HashSyncOptions.onReveal`), at
  load too: its history entry becomes the parent's, with no second one. With the parent docked the
  stage stays, the entry becomes the stage card's and the leaf is revealed in the dock.
- Several workspaces (decision 107), always since decision 250: `#/w/<ws>`, `#/w/<ws>/c/<uuid>`
  are the canonical forms; plain forms (`#/`, `#/c/<uuid>`, `#/c/root`) are rewritten for the
  last active one, so old card links still resolve, and "focus root, `#/`" above means
  `#/w/<ws>`. A listed `<ws>` opens then focuses (refused: hash put back); unlisted:
  `workspaceNotFound`. Switches push one entry; links, inbox and push targets carry the workspace.
- `createHashSync(store): () => void` (`src/core/browser/history.ts`), started once per shell
  (React `useLayoutEffect`, WC `connectedCallback`). No router.

### 2.6 Navigation keys

| Key | Tool | Effect |
| --- | --- | --- |
| `Ctrl/Cmd+\` | `ui.panel.toggle` | panel |
| Ctrl/Cmd+K | `ui.switcher.open` | switcher |
| Alt+↑ | `workspace.nav.zoomOut` | parent; root no-op (the page scrolls) |
| Alt+, / Alt+. | `workspace.nav.sibling {offset: -1 \| 1}` | non-leaf sibling, no wrap; at an end the `firstSibling` / `lastSibling` refusal is announced |
| Ctrl/Cmd+[ / ] | `workspace.nav.back` / `.forward` | history |

- Ctrl/Cmd = `metaKey` on macOS/iOS (platform from `navigator.userAgentData.platform`, else the
  user agent), `ctrlKey` elsewhere, the other not held. Hints and `aria-keyshortcuts` name only
  the platform chord. `\ [ ] , .` match `event.code`.
- A key calls `preventDefault()` only when its tool ran. Alt+←/→, Ctrl+U, Ctrl+Shift+U and
  Ctrl/Cmd+Alt+arrows stay unbound.

### 2.7 Quick switcher

`ui.switcher.open`: focus-trapped `Modal`, `aria-label="Jump to card"`, top 12vh, 560px (≤ 100vw
− 32px). Input: `combobox`, `aria-autocomplete="list"`, `aria-activedescendant`,
`jumpPlaceholder`.

- Empty: Recent (all), then Pinned not in Recent; both empty: `searchHint`.
- Query: `workspace.search` over titles (root and leaves included), case-insensitive substring;
  rank exact, prefix, word prefix, other; ties by Recent, depth, tree order; ≤ 20; focused card
  labelled "Current".
- Option: icon, title (match `font-semibold`), badge, parent path (`muted-foreground`, truncated
  from the start). Name "`<title>`, in `<parent path>`". Up/Down wrap; Enter opens and closes;
  Escape closes, focus returns (H1 if gone). Live "N results" 500ms after typing.

### 2.8 Narrow widths and touch

Narrow < 640px; touch = `touch` or `pen`. Panel: sheet `min(320px, 100vw − 48px)` over a
`bg-black/50` scrim (tap closes, swallowed), not trapped. Switcher full width, ≤ `100dvh`.
Long-press (500ms, < 10px) opens the card menu at the point; the next click and a native
`contextmenu` from it are swallowed. Coarse pointer: rows and menu items ≥ 44px. No hover peek.
Compact chrome (decision 294) on a narrow or short (≤ 560px high) viewport: no shell margin
around the stage, stage body padding 6px × 8px with no reserved scrollbar gutter, stage title
bar padding 8px and gaps 6px × 4px. A tile's toolbar shows at rest without hover or with a coarse
pointer.

### 2.9 Recent cards

`ui.recent`: ≤ 10 ids, newest first, unique; `focus` pushes the card left. Never the focus, a leaf
or a binned card; pruned on delete; persisted, not exported.

### 2.10 Leaf cards

Decision 156. A `leaf: true` card renders inside its parent's view and layout rows (03-views); it
is never a tile, tree row, crumb-menu item, picker destination, sibling-key stop, dock or stage.
`workspace.nav.focus` on a leaf focuses its parent (never a leaf), answers `{ id, reveal:
leafId }`, and the shell scrolls the leaf's row into view and focuses it (switcher, pins, links,
deep links, notices reach leaves this way). Leaves keep the card menu on their row, tools, audit,
search and references.

## 3 Card menu and menus

### 3.1 Card menu

Same items from every entry point: thumbnail `⋮` (`cardActions`), stage toolbar `⋮`, right-click,
Shift+F10 / ContextMenu on a focused tile or row, long-press, a row's hover `⋮`. The shell takes
`contextmenu` only there. Name `cardMenuOf`. Groups (separators between):

| Group | Items (tool) |
| --- | --- |
| 1 | Open (`workspace.nav.focus`; not on the stage card) |
| 2 | Rename (`ui.card.beginRename`); Pin / Unpin (`ui.pins.add` / `.remove`); Move up / down (`ui.pins.move`, Pinned rows); Dock to side / Undock; Size ▸ (`workspace.card.setTile`, below) |
| 3 | Copy link (`workspace.share.copyLink`; at L4 Share… `ui.share.open`); Copy card ID (clipboard, no tool; `chrome.cardIds`); Watch / Stop watching, Watch subtree (`workspace.watch`, §5.3) |
| 4 | Move to… (`ui.movePicker.open`); Duplicate (`workspace.card.copy`, Ctrl/Cmd+D); Archive (`workspace.card.archive`, §4.7) |
| 5 | type entries (decision 161, §4.11) |
| 6 | History (`workspace.card.history` in the History dialog: who, when, what; the subtree switch; Restore = `workspace.card.history.restore`, toast with Undo; 07-commands §7.3; `controls.history`, decision 326); Settings (`ui.settings.open`) |
| 7 | Restore (`workspace.card.restore`; bin items only, decision 188); Delete (`workspace.card.trash`, `destructive`; "Delete permanently" = `workspace.card.delete` on a bin item) |

Size (decision 214) is a submenu "Size of {title}":

- One `menuitemradio` per `tiles.presets` entry (§1.6) the card may take (within its type's
  `tileSpans` and the container's and mount's maxima), its span as a second line, checked on the
  span the tile resolves to, each `workspace.card.setTile {cardId, cols, rows}`.
- Then, only while an override exists where `tiles.storage` keeps it (`CardNode.tile`, or the
  parent's `childSpans` entry): "Reset to default" (`setTile {cardId}`) after a separator.
- A type with two or more `tileShapes` (decision 257): after a separator, one `menuitemradio` per
  shape ("Rectangle", "Circle", "Pill", "Hexagon", in `tileShapes` order), checked on the resolved
  shape, each `setTile {cardId, shape}`.
- With breakpoints (§1.6.2) each call carries the grid's active `breakpoint`, the checks read the
  spans there, Reset shows while that breakpoint (or `base`) has an override, and the Size item's
  second line is "For this width" (`tileSizeForWidth`).
- Left out with `resize.menu: false`, when no preset fits, on root and bin items, for a type with
  `resizable: false`, and when the parent's grid does not honour spans (`scope.layouts`,
  `scope.docked`, `spans: "off"`); a refused reset call (a locked card) disables it with the reason.

Hidden: Delete and Move to… on root, Rename with `canRename: false`. Hints right-aligned
(`aria-keyshortcuts`). With a multi-selection that includes the card it is the bulk menu (§4.10).

Placement (decision 184): a manual popover in the top layer, under `⋮` end-aligned by CSS anchor
positioning (`anchor-name` on the opener, `position-anchor`, `position-area`), flipped above near
the viewport's bottom and to the other side near its edge (`position-try-fallbacks: flip-block,
flip-inline`); at the pointer (right-click, long-press) by coordinates, 8px inside the viewport;
≤ 60vh; `card` surface, `icon` radius with `control`-radius items inset 4px, `drag-preview`
shadow; it fades in from 95% and back on close.

### 3.2 Menus

One component (APG menu button) for card, workspace, crumb, Plus and bulk menus. Button
`aria-haspopup="menu"`, `aria-expanded`, `aria-controls`; Enter/Space/Down open on the first
item, Up on the last. Items `menuitem` / `menuitemradio` / `menuitemcheckbox`; Up/Down wrap,
Home/End, type-ahead, Enter/Space activate, Escape closes (consumed), Tab closes and moves on,
outside pointer-down closes (not swallowed). A pointer move focuses the item under it: focus is the
one highlight, so a hovered and a keyboard-focused item never light together.

An item with a submenu (`aria-haspopup="menu"`, `aria-expanded`, a trailing chevron) opens it beside
itself on Enter, Space, Right or a click, focus on its first item. In the submenu Left and Escape
close it back to the item, Tab closes both and moves on, choosing an item closes both; a pointer
move onto another item, or a keyboard move in the parent, closes it.

Focus after close: the opener; after an action where it leads (Open → H1, Rename → input, dialog →
dialog then opener, Delete → next sibling tile, else previous, else H1).

## 4 Toolbar and card actions

### 4.1 Toolbar

| Size | Toolbar | Elsewhere |
| --- | --- | --- |
| icon | Open | card menu |
| thumbnail | `[Add] \| [type entry] [⋮] \| [Open]` | rename: the bar's title; move: drag |
| full | `[Add] \| [type entries] [Share] [⋮] \| [Zoom out]` | rename: H1 |

The click-to-rename title (stage H1, dock, tile bar) is editable exactly when the card menu
offers Rename: not with `controls.rename: "never"`, not while `workspace.card.rename` is refused
(a lock, the bin, read-only access, `canRename: false`); then it is plain text (shell-common
`titleEditable`, decision 326).

- `⋮`: `EllipsisVertical`, distinct from the workspace `[⋯]`. Thumbnail bar budget 264px: icon
  20, subtle number ~24, three `xs` buttons 72, gaps and dividers ≈ 150px; the title takes the
  rest and truncates, the rollup count at the bar's right end, under the on-demand toolbar
  (decision 181).
- `chrome: { numbers?, cardIds?, cardIdLine?, crumbTrail?, recent?, openGlyph?, dragOpacity?, dragSourceOpacity? }`
  and type `display.number` / `display.cardId`:
  - `numbers`, `cardIds` (default true): false drops `NumberBadge`s, or Copy card ID (card menu)
    and the Settings UUID row.
  - `cardIdLine` (default false, decision 182): the UUID line with `copyId` under the full-view
    title, where `cardIds` and `display.cardId` allow it.
  - `crumbTrail` (default true, decision 186): the breadcrumb's forward trail (§2.2); false
    drops it.
  - `recent` (default true, decision 325): the navigation panel's Recent section (§2.3); false
    drops it (`ui.recent` is still kept and still ranks the switcher).
  - `openGlyph` (default false, decision 208): the decorative `Maximize2` (aria-hidden, 12) in a
    child icon cell's top-right corner and at the end of a `list` preview row; the cell or row
    stays the one Open button either way.
  - `dragOpacity` (default 0.7), `dragSourceOpacity` (default 0.3), clamped to [0, 1]
    (decision 191): the opacity of the card being dragged (the drag image) and of the tile left in
    place; given, the shell root sets `--chlorofil-drag-opacity` /
    `--chlorofil-drag-source-opacity` inline, unset it sets nothing, so page CSS can set them
    ([03-views §4](03-views.md)).
- Add absent with `acceptsChildren: false`; disabled on Unknown-type cards.
- Presentational controls (begin rename, Settings, pickers, Share dialog, card menu) are `ui.*`
  tools for caller `ui` only.

### 4.2 Add

- Last child, `defaultData()`, auto-named; focus unchanged; the new tile gets focus with its title
  editing (also "New from template").
- Any other `ui` add (`workspace.card.create`, `workspace.template.use`: app code, `ctx.addChild`,
  inbound events) leaves focus where it is. When nothing has focus on the next frame, focus moves
  to the new tile (else its icon one level deeper, else the stage heading) without editing its
  title; the title edits only for Plus, a recommended action's button (DS §3.9) or an asked
  rename (03-views §1, decision 271).
- Addable: types `checkCall` accepts now, `defaultChildType ?? "container"` first, then
  registration order; `assistant` only while a model provider resolves (decision 116). One type:
  Plus adds it; several: a menu. Label `addType` (default child type's label, lower case) or
  `addCard`. `link` reads `linkExisting` and opens `ui.linkPicker.open`. A type with `fromFile`
  (`file`, decision 164) only while `ui.file.add` is registered (a backend) and accepts it: it
  runs `ui.file.add` (picker, upload, then create); its refusal (`fileTooLarge`, a failed upload)
  is a warning toast.
- Hidden for `childrenClosed` or `locked`. Disabled with `parentFull`, or when no type fits.
- `workspace.card.create {index}` inserts there.

### 4.3 Rename

In place, DS §2.2: Enter/blur commit, Escape cancels (consumed), blank reverts. Commit sets
`autoTitle=false` even unchanged. ≤ 200 chars after trimming. F2 on a focused tile.

### 4.4 Settings

Focus-trapped `Modal`: type label, UUID (copy), number, home path, child and descendant counts
(`settingsChildren`), inbound references (`settingsLinks`), then `views.settings`. `settingsRows`
picks fixed rows (`[]` = view only); number and UUID rows follow `display.*` / `chrome.*`. A
container's view (the root's too) holds the layout picker and beside it "Tile preview" (Icons,
List, Table; `strings.previewLabel`, `previewNames`): its thumbnail's `preview`, Icons removing it
(decision 189).

The layout picker (decision 202; shell-common `layoutSettings.ts`, all shells; each change one
`setData` of `layout` / `layoutOptions`, 03-views §3):

- Layout: a select of `LAYOUT_CHOICES` (Grid, Icons, List, Table, Tabs, Board, Calendar, Timeline,
  Canvas; the trash's own view first, decision 188; a filtered view offers `QUERY_LAYOUT_CHOICES`,
  the same without Tabs and Canvas, decision 256). Icons (decision 209) shows the stage's children
  as icon cells and has no settings beyond `sort` / `group` in data.
- Grid, on a container (not the trash, whose bin tiles keep 1×2): "Fit to rows"
  (`layoutGridSettings.fit`: Default, Fit rows, Keep sizes → `fit` row / none, decision 217) and
  "Packing" (Default, In order, Fill gaps → `packing` ordered / dense, decision 212) and "Tile
  sizes" (Default, Sized, Uniform → `spans` on / off); Default removes the key, so the mount option
  `tiles` applies. Then number fields "Column width (px)", "Row height (px)", "Gap (px)", "Max
  columns", "Max rows" (`layoutGridNumbers` → `column`, `row`, `gap`, `maxCols`, `maxRows`),
  empty showing "Default" and removing the key; a value the grid options refuse
  (`gridOptionsProblem`: px above 0, gap 0 or more, spans whole 1–6) is marked `aria-invalid`, one
  line after the fields names the field and its range (`layoutGridNumberProblem`,
  `layoutGridNumberRange`), and nothing is written.
- `by` (board), `date` (calendar), `start` / `end` (timeline): a select of the sources the
  children offer, in `<optgroup>`s `layoutSourceGroups`: Facts (every key their summaries
  publish), Card (title, type, number, created / updated and by whom; `layoutMetaNames`), Fields
  (the runtime fields `fieldsFor` gives their types). `date`, `start` and `end` list only
  date-valued sources: a fact whose every value seen is an ISO date, `createdAt` / `updatedAt`, a
  field with `format: date` / `date-time`. "None" removes the setting; "Custom…"
  (`layoutCustom`) shows a text input of `<fact>`, `meta:<field>` or `field:<name>`, also shown
  when the set value is not listed; an unknown meta field marks it invalid and writes nothing. A
  new `by` removes `lanes`.
- `dropAction` (board, calendar): a select of the child types' non-batch actions that take
  `{ value }` and are exposed to `ui`, by title; "None" removes it; a set name no type has stays a
  choice.
- `lanes` (board): an ordered list of inputs, prefilled with `lanes` or else the `by` source's
  values among the children (a field's `enum`); rename in place (Enter / blur), move up / down,
  remove, add (input + "Add lane"); a typed lane takes the known value whose text it is (numbers
  stay numbers). A lane named twice is refused inline (`layoutLaneTaken`, `role="alert"`). The
  first edit writes the whole list; "Lanes from the data" removes `lanes`.
- `columns` (table): the columns as a list (the default columns until set: title, runtime
  fields, six facts), move up / down, remove, and a grouped select of the sources not shown with
  "Add column"; "Default columns" removes `columns`.
- List buttons are icon buttons (`layoutMoveUp`, `layoutMoveDown`, the remove wording with the
  entry's name), `aria-disabled` at either end; after a move or removal focus follows the entry
  (`focusAfter`).

### 4.5 Move

- Drag the tile (03-views); Alt+Shift+←/→ reorders among siblings.
- Move to… opens the picker (`moveTitle`): non-leaf, non-binned cards; invalid destinations
  disabled with the refusal inline (current parent `alreadyThere`); `pickerFilter`; arrows skip
  disabled rows. One row is lit: the hovered one, else the active one; a pointer move over an
  enabled row makes it active. Appends; focus unchanged. Toggle `pickerMode` Move / Copy (Copy
  enables self and descendants; hidden in the link picker); `ui.copyPicker.open` opens in Copy
  (`copyTitle`).
- Refusals (decision 95, 01-model): Move to… hidden for `notMovable`, `cannotLeave`,
  `childrenLocked`, `childrenKept`, `locked`; rows show `childrenClosed`, `parentNotAllowed`
  (`cannotLiveIn`), `parentFull`, `locked`, Copy also `singletonExists`. A refused reorder is
  announced and changes nothing; `canMoveOut` / `canMoveChildrenOut` do not block it.

### 4.6 Delete and the trash

One trash, owned by root (decision 159).

- Delete (toolbar, menu, palette, drop on the trash) = `workspace.card.trash {cardId}`: to the end
  of the trash, no dialog, toast `trashed` with Undo. Refused: root, the trash, a binned card
  (`alreadyInTrash` / `alreadyArchived`), `notDeletable` (`canDelete: false`, `controls.delete:
  "never"`), `intoItself`, `locked`.
- Without a trash, Delete = `workspace.card.delete`, undoable on this device: it asks first
  (`deleteTitle`), except for a leaf holding its type's default data with no link to it.
- With a trash, `workspace.card.delete` needs a direct bin item, trash or archive (`notInTrash`
  otherwise); the trash card itself only when empty (`trashNotEmpty`).
- Restore (`workspace.card.restore`, any bin): to origin and index (clamped), else end of the bin
  owner (root for the trash) when the origin is gone, binned, locked, full, closed or forbids the
  type (list shows `trashedFrom` "Root"); `singletonExists` disables it.
- The trash's full view (decision 188): the retention and Empty trash, then its items as its own
  list (rows: icon, title, `trashedFrom`, when, `purgeIn`; Restore, Delete permanently) or, with a
  `layout` chosen in its Settings view (first choice `trashLayoutItems` "Items"), the shell layout
  of them; there each item's card menu has Restore and Delete permanently. The layouts show each
  item's facts as its own list words them (decision 198): List rows the details line, Grid a
  caption under the tile (full text as tooltip), Table the read-only columns `binFromColumn`
  "From", `binDeletedColumn` "Deleted" (`binArchivedColumn` "Archived" in an archive) and
  `binPurgeColumn` "Removed for good" after the default ones.
- Permanent: Delete permanently, `workspace.trash.empty()`, `workspace.trash.purge()` (past
  `retentionDays`; at boot, then hourly; announces `purged`). Not undoable or audited; `onDelete`
  runs; the first two confirm (`deletePermanentlyTitle`, `emptyTrashTitle`, + `deleteLinks`;
  default Cancel).
- Trashing the focus or its ancestor focuses the parent (`replaceState`). `ui.recent` and
  `ui.expandedRows` drop the card; a permanent delete also prunes pins.

### 4.7 Archive

Decision 159. Under an archive owner (nearest ancestor whose type has `archive: true`) the card
menu and palette offer Archive: `workspace.card.archive {cardId}` into that owner's bin; undoable,
toast `archived` with Undo, focus rule of §4.6; no owner → `noArchive`. The owner's full view
lists its archive (`ctx.bin`, 03-views) with Restore (`workspace.card.restore`, to origin) and
Delete permanently (`workspace.card.delete`, confirmed, `onDelete` runs). Archived cards drop out
of search, palette targets, pickers, Recent and the tree; no purge; pins show `inArchive`.

### 4.8 Open and Zoom out

Decision 119. Open = `workspace.nav.focus {cardId, open: true}`, refused `notResizable {cardId,
direction: "in"}` for `canResize: false`; `workspace.nav.zoomOut` from such a card is refused
`notResizable {direction: "out"}` (root: `atTop`). Without `open` every card is reachable. A link
card's Open focuses its target.

### 4.9 Copy and duplicate

`workspace.card.copy`; no button.

| Entry | Destination |
| --- | --- |
| Duplicate: Ctrl/Cmd+D on a focused tile, menu, palette | right after the source |
| Copy to…: picker Copy mode, palette | chosen card, last child |
| Alt/Option drop | drop position |

- Ctrl/Cmd+D: focused tile only, `preventDefault`. Root: all disabled.
- `notCopyable {cardId}` (any subtree card with `canCopy: false` or `controls.copy: "never"`):
  Duplicate absent, Ctrl/Cmd+D consumed, Alt-drop no-drop. `singletonExists` and arrival refusals
  disable. Move locks are ignored.
- Fresh ids, same nesting; `type`, `capabilities`, `autoTitle` kept; `data` via `copyData` or
  `structuredClone`; references inside the subtree re-pointed. Top title in the same parent: first
  free "X (copy)", "X (copy 2)" … (≤ 200) unless `autoTitle`. Not copied: audit, grants, tokens,
  recent, pins, expansion, focus.
- Focus unchanged; toast `copied` / `copiedOne` with Undo; one audit entry; creates sync parent
  before child (06-persistence-sync).

### 4.10 Selection and bulk actions

Decision 157. With more than one card selected (panel tree or a layout's items: rows, grid and
board tiles, icon cells (decision 209), calendar items, timeline bars, decision 201; 03-views
§3.3), the card menu on a selected card is the bulk menu (`bulkMenuOf`): Move to…
(`moveManyTitle`), Duplicate, Archive, Delete, and `batch` type actions offered by every selected
card's type. Each is one call
with the id list: one audit entry, one undo. Any card's refusal disables the item with its reason.
Toasts `trashedMany`, `movedMany`; live `selectedCount`.

### 4.11 Type entries and badges

Decision 161. A type (and the app, per type) declares entries bound to its actions (02-card-types).
Menu: group 5 in order. Toolbar (`toolbar: true`): full view ≤ 3, thumbnail the first; the rest in
the menu. Palette: for the focused card. Shown and disabled by the action's `canCall`; hidden
while its tool is not registered (decision 199). Icon and label are read when drawn; an entry with
`from` is redrawn when its `from` card changes, not only its own (02-card-types §2.7,
decision 293; React: `entrySources` as a store selector).

A summary `badge` renders icon-size on the icon tile's corner, after the `NumberBadge`, at the end
of panel rows and switcher options; its text is in `title` and the tile's accessible name.

## 5 Notices, activity, notifications, shortcuts

Decisions 100, 101.

### 5.1 Notices

`WorkspaceState.notices`, `ui`-only (never persisted, exported, synced, audited), ≤ `MAX_NOTICES`
= 3 (oldest dropped):

```ts
type Notice = { id; level: "info" | "success" | "warning" | "error"; text;
  action?: { label; tool; args }; sticky?; source: "local" | "server"; cardId?; at; caller? };
```

- `ui.notify` (exposed to `ui`, `assistant`), `ui.notify.dismiss`; views `ctx.notify({ level, text,
  action?, sticky? })`; iframe `chlorofil/notify` (no action). An action runs as the poster
  (default `ui`), dismisses, and is disabled while refused.
- Each per-user `notification.created` except `sync.*` is posted `source: "server"` (caller `ui`),
  `cardId` only for this workspace; its action runs as `external`.
- Toast stack bottom right, newest last, `<section aria-live="polite">`, `error` `role="alert"`;
  text, action, Dismiss; non-sticky clears after `TOAST_MS` = 5s, paused on hover or focus.
- The stack stays visible and usable over an open modal dialog: a manual popover that joins the
  newest open modal dialog and never takes focus (decision 196).
- Shell notices: UI trash/archive/move/copy (success, Undo = `workspace.undo {entryId}`, disabled
  once newer changes exist); `notFound`, expired share link, refused undo (`cannotUndo`), local
  edits a remote delete overrode (warning); server-refused mutations (error). Save-failure and size
  warnings stay banners.

### 5.2 Activity

The activity card (decision 187; no dialog): `ui.activity.open` focuses the `activity` card,
creating it under the root first when none is live. Its full view lists the newest 50 changes as
rows in the trash's row style (icon of the first card touched; tool title; time; who: `ui` =
"You", assistant, external, app; cards as links, plain when gone). Undo only for this device's
newest undoable `auditId`, the entry `workspace.undo` would reverse. Its tile shows
`activityCount` and the newest change.

It reads `ctx.activity` (03-views §1), which the shell builds with `activityFeed`. `ActivitySource`
(`shell-common/activity.ts`: `list(limit)`, `subscribe`), entries `{ id, at,
actor: { kind, id?, name? }, tool?, summary, cards, auditId?, undoable }`: locally
`workspace.history.list`; with `features.activity` the backend feed (`serverActivity`, refreshed
on `activity.appended` and own audited calls; "Deleted card" for gone cards).

### 5.3 Inbox, settings, watches

With `features.notifications` (decisions 103, 126, 128, 129):

- Bell left of `[⋯]` with the unread count, `ui.inbox.open`: all workspaces, newest first; Mark
  read, Remove, open card, Mark all read, Show older. Follows `GET /me/stream` (backoff resume from
  the last event id; re-read on first connect and `user.reset`).
- `ui.notifications.open`: Channels (Edit, Send test, Remove; Add: `form` connectors from
  `configSchema`, `secretFields` masked and kept unless retyped; `oauth` Connect returns to
  `#/settings/channels`), Workspace channels (root owners), preferences matrix (backend kinds +
  `*` × In app, Push, channels), digest, quiet hours, push on this device, Watching.
- Watches: `workspace.watch` from the menu (Watch / Stop watching / Watch subtree) and palette
  ("Watch", "Watch card and subtree", "Stop watching"); `card.changed` per other user's write,
  `card.deleted` on permanent delete. The client keeps `GET /me/watches` current via
  `watch.changed` / `watch.deleted`; Watch items show once read. Watching list: title (else
  `watchingCardGone`), "and subtree", "No access" (`inaccessible`), Stop watching.
- Late capabilities turn these on without remount. Every shell uses native `<dialog>` (decision
  184).

### 5.4 Keyboard shortcuts

The shortcuts card (decision 204; no dialog): the workspace menu's "Keyboard shortcuts", `?`
(outside editable targets, single keys on) and Ctrl/Cmd+/ call `ui.shortcuts.open`, which every
shell registers; it focuses the `shortcuts` card, creating it under the root first when none is
live (02-card-types §4). Rows generated from `KEYMAP` (`name`, `group`) plus the
tile and pin chords, grouped Navigation, Editing, Panels; ⌘ ⌥ ⇧ on Apple platforms, `keyNames`
elsewhere. The full view puts the checkbox `shortcutSingleKeys` (§6.2, `ctx.singleKeys`) above them.

### 5.5 Debug modes

The debug card (decision 216): the workspace menu's "Debug" calls `ui.debug.open`, which every
shell registers; it focuses the `debug` card, creating it under the root first when none is live
(02-card-types §4). Its full view has a checkbox per debug mode (`ctx.debug`,
`ui.debug.set {mode, on}`), on this device only: device pref `ui.debugModes` (not exported, kept
on import, not an undo step). Below them, the command runner: a command of the registry
callable as the user (`ctx.debug.tools()`, the `ui` caller's list), its arguments as a JSON object prefilled from its
`inputSchema` (required properties: `const`, first `enum`, `default`, else the type's empty value),
Run (`ctx.debug.run`, caller `ui`, so audited and undoable like the shell's own controls) and the
result (structured content, else the text; a refusal or `isError` as an error). Modes:

- `grid`: an overlay over every tile grid of the shell (`[data-tile-grid]`, through open shadow
  roots: stage, dock, nested grids), read from the grids' computed styles: the content box, column
  tracks labelled with their widths, column and row gaps, row tracks, the width no column fills
  (both sides of a centred grid) and a summary line ("grid W · N cols × C · gap G · used U ·
  empty E"). Pointer-transparent, `aria-hidden`, drawn in the element's shadow root (Web
  Components) or on `document.body` (React) (shell-common/debugOverlay.ts).
- `spacing`: a second such overlay shading the box model of the stage body, every element from a
  tile grid up to the stage, every tile and each tile's direct parts: margin (`warning`), border
  (`primary`), padding (`success`) and the content box (`info` dashed outline), each labelled
  with its non-zero padding and margin in px (`p 8/12/8/12`, `m 4`).

### 5.6 Tool approvals

The approvals card (decision 265; no dialog): the workspace menu's "Tool approvals" calls
`ui.approvals.open`, which every shell registers; it focuses the `approvals` card, creating it
under the root first when none is live (02-card-types §4). Its full view calls
`ui.toolApprovals.list` via `ctx.approvals` and renders three sections: **Host policy** (no Revoke
button), **This session**, and **Always** (each row has a Revoke button calling
`ui.toolApprovals.set` with `allowed: false`).

Below them, the permission table (decision 273) from `ui.toolPermissions.list` via
`ctx.approvals.permissions()`, worded for the user rather than in tool terms (`permissions*`
strings), under a heading and intro:

- Filters (view-local, not data): **Show** (Everyone or one caller, named Browser AI, Built-in
  assistant, Embedded apps, Card add-ons, default Browser AI) and **Only actions that change
  things**. For one caller, its hint and "`{total}` actions · asks you before `{asked}`".
- One `tbody` per group (a named group, or a card type's own actions under its type name) with a
  heading row and its count. A row: the tool's title, the tool name under it, what it does (Only
  looks, Makes changes, Can remove or overwrite) and one cell per shown caller.
- A cell: the state's word (Allowed, Asks you, Sometimes asks you, Always asks you, Allowed by the
  app, Allowed this session, Always allowed; `hidden` a dash) with its hint as `title`. An `asks`
  cell offers **Allow this session** and **Always allow** (`ctx.approvals.grant`), a `session` or
  `always` cell **Ask me again** (`revoke`). Only Allowed (green) and stored approvals (blue) are
  coloured.

## 6 Accessibility and keyboard

### 6.1 Structure

- `<main aria-labelledby="<stage H1>">`; panel and breadcrumb `<nav>`s; `classic` adds `<header>`.
  The stage card is not a dialog.
- Thumbnail `<article aria-labelledby>`; icon tile `<button aria-label="Open <number> <title>">`;
  `IconButton`s have `aria-label` and the themed tooltip (§6.4), no native `title`. Tiles are named
  by number and title; crumbs, menu items and switcher options by title. Panel tree rows, `list`
  layout rows and the panel's Jump to… have no `aria-label`: their content names them (WCAG 2.5.3
  Label in Name; a title-only label misses the badge, summary line or shortcut hint shown with it).
  Never UUIDs.
- APG: tree view, disclosure, menu button, combobox in a modal.
- Polite live region: `opened`, `linkCopied`, `moved`, `deleted`, `undid`, `pinned`, `unpinned`,
  sibling-end refusals, "N results", `selectedCount`, and "Assistant: `<tool title>` `<target>`"
  per successful assistant write. UI trash, archive, move and copy speak through their toast.

### 6.2 Keyboard map

| Key | Where | Effect |
| --- | --- | --- |
| Tab | anywhere | DS §2.4.8 order |
| Enter / Space | tile Open, row | zoom in |
| Escape | shell | clear selection / close overlay panel / zoom out |
| Escape | title edit, dialog, menu | cancel (consumed) |
| Ctrl/Cmd+K, `Ctrl/Cmd+\`, Ctrl/Cmd+/ | anywhere | switcher, panel, shortcuts card |
| Alt+↑, Alt+, / Alt+., Ctrl/Cmd+[ / ] | shell | §2.6 |
| Shift+F10, ContextMenu | tile, row | card menu |
| F2 | tile | rename |
| Ctrl/Cmd+Z | shell | `workspace.undo` (browser text undo in editable targets) |
| Ctrl/Cmd+Shift+Z | shell | `workspace.redo` (decision 284; browser text redo in editable targets) |
| Alt+Shift+←/→ | tile | reorder |
| Ctrl/Cmd+D | tile | duplicate |
| Alt+Shift+↑/↓ | Pinned row | reorder pins |
| Space, Shift+↑/↓, Ctrl/Cmd+click, Shift+click | Cards tree, layout rows | select |
| Arrows, Home, End, type-ahead | trees, menus | navigation |
| `?` | shell, single keys on | shortcuts card |

"Shell" = not in an editable target. No other global shortcuts; `?` is the only single key
(decision 118): `ui.singleKeys.set {on}`, device pref `ui.singleKeys` (not exported, kept on
import, not an undo step); off, the controller skips `singleKey` bindings.

### 6.3 Visual

Focus ring 2px `ring` (outside the edge on tiles, icon buttons and calendar items, DS §1.6);
contrast ≥ 4.5:1 text, ≥ 3:1 UI; `prefers-reduced-motion` honoured.

Motion scale (decision 207): every motion duration is its DS §1.7 token times
`--chlorofil-motion-scale` (default 1, 0 none, as reduced motion), from page CSS on any ancestor of
the mount or the shell option `motionScale` (`<chlorofil-workspace>`: also the `motion-scale`
attribute), which sets it inline on the mount's container or host; unset, nothing is set.

Theme: light tokens on `:root`, dark on `.dark` (`darkMode: ["class"]`). `ui.theme` is `"dark"`
(default), `"light"` or `"system"` (Workspace menu Theme: Dark / Light / System; `ui.theme.set`,
persisted). `system` follows the device's `prefers-color-scheme`, live, without a reload
(`followSystemTheme` sets the store-only `systemTheme`, `selectThemeMode` resolves). The class is
set before first paint from the stored theme (for `system` from `matchMedia`), so there is no
flash; `createThemeSync(store, root, { quietClass })` owns
it from boot and suppresses transitions for the flip (`[&_*]:!transition-none`). `ctx.theme.mode`,
`chlorofil-theme-change` and the `classic` theme toggle use the theme in effect (the toggle sets the
other fixed mode).

Card moves (decision 190, DS §1.7; shell-common `cardMotion.ts`, all shells): when the set or order
of the cards a scope shows changes in place (a reorder by drag, keys or Move up / down, a move to
another card, an add, a delete or restore, undo of those, a sync change):

- Tracked elements that stay but moved glide from their old box to the new one (FLIP: a translate
  over `transition-state`, Web Animations API, composited on their own transform); new ones
  fade and scale in from 96% over `transition-enter`.
- A leaving tile (decision 197) fades and scales out to 96% over `transition-enter`: a
  non-interactive, `aria-hidden` copy of it (`data-card-exit`, taken as it leaves, before
  its content is torn down) stays out of the flow where the tile was until the exit ends. Other
  leaving elements go at once (the siblings closing the gap show it).
- Tracked: tiles, icon cells and preview rows inside a tile, layout items (list and table rows,
  board cards, calendar and timeline items) and navigation tree rows. A scope is the stage, the
  dock, each Web Components tile and each tree.
- Not animated: a change of the stage's or dock's card (a zoom), the first render and its deferred
  tiles (300ms after a scope change), the dragged card on its drop (nor its exit), anything outside
  the viewport, and everything under `prefers-reduced-motion: reduce`.

### 6.4 Tooltips

Decision 195. One themed tooltip layer per page (shell-common `installTooltips`, installed by
all shells), for every element carrying `data-chlorofil-tip="text"` (`TIP_ATTR`, core) in the
document or any open shadow root: shell chrome and card views of any framework alike (the
attribute is the contract).

- Shows after 500ms of hover (at once within 300ms of another closing), at once on keyboard
  focus (not on focus that follows a pointer press or Escape, e.g. a menu closing). Hides on
  leaving, blur, a pointer press, Escape (not consumed), a scroll or wheel, a window blur,
  and when the attribute is removed (a changed value updates it). A press or Escape keeps it hidden on that element until another is
  hovered or focused. None on touch or on an element with `aria-expanded="true"` (its menu open).
  Hover follows `pointermove` and focus `focusin` and `keyup` on the document (a `pointerover` or
  `focusin` between two elements of one shadow tree never reaches it).
- A manual popover (top layer) `role="tooltip"` `id="chlorofil-tooltip"`, `pointer-events-none`,
  `popover` tokens, `text-xs`, ≤ `max-w-xs`; fades in over `duration-enter` with motion allowed
  (`tooltipPopup`). In the element's own tree (the document, or a shadow root with the shell's
  styles) it is anchored 4px below it by CSS anchor positioning (`anchorMenu`, `tooltipAnchored`,
  flipped above near the bottom) and the element's `aria-describedby` names it while shown,
  unless its text equals the element's `aria-label`; elsewhere it is placed under it by
  coordinates (`placeUnder`, clamped 8px inside the viewport).
- The shells' icon buttons (`IconButton`, elements `iconButton`) carry the attribute ("<label>"
  or "<label>: <reason>", decision 67) and `aria-label`; no native `title`.

## 7 Search and command palette

The switcher is also the palette.

- Content: `workspace.search {content: true}` also matches `describe(data)` (not `summary.text`);
  group "In content" with a ≤ 80-char snippet, title matches not repeated.
- Commands: tools exposed to `ui` whose title (`commandTitles`) matches, as "Rename · 1.2 Project
  Y"; `card.<type>.*` and type entries for the focused card only; hidden when `canCall` fails.
  Enter calls with `cardId` / `parentId` = focused card (with a selection, `batch` tools take the
  selection); other required properties get a form from the schema subset (07-commands), fields
  validated on Enter (`aria-invalid`, `aria-describedby`), tool refusals shown under the form.
- Not listed: unrenderable reads (`workspace.card.get`, `.list`, `.query`, `workspace.search`,
  `workspace.history.list`), tools needing another card id, `workspace.trash.purge`, plumbing
  (`ui.panel.setSection`, `ui.tree.setExpanded`, `ui.cardMenu.open`, `ui.card.beginRename`,
  `ui.actions.dismiss`, `workspace.nav.focus`). A lone string-enum argument lists one entry per
  value minus the current one ("Theme: Dark"). Unavailable Back, Forward, Undo hidden.
- Rename and Delete follow the menu paths; destructive tools confirm. "Duplicate card", "Copy
  to…", "Empty trash" (non-empty trash).
- Limits: titles under `cardsSection` ≤ 20 (exact first), content ≤ 10, commands ≤ 10; `>` lists
  commands only (≤ 30).
- Binned cards (`selectInBin`) are excluded from search, targets, pickers, Recent and the tree; the
  trash card is listed.

## 8 Theme tokens

Decision 64: shadcn/ui's contract (Tailwind 3 form) as CSS custom properties; any shadcn theme
restyles everything.

- Colours are HSL channels without `hsl()`, used as `hsl(var(--card))` / `hsl(var(--card) / 0.5)`;
  `--radius` a length.
- shadcn names with shadcn meanings: `--background`, `--foreground`, `--card(-foreground)`,
  `--popover(-foreground)`, `--primary(-foreground)`, `--secondary(-foreground)`,
  `--muted(-foreground)`, `--accent(-foreground)`, `--destructive(-foreground)`, `--border`,
  `--input`, `--ring`, `--radius`.
- Framework tokens, optional, read with fallback (`hsl(var(--chlorofil-desktop,
  var(--background)))`): `--chlorofil-desktop` (stage body; `--background`),
  `--chlorofil-success`, `--chlorofil-warning`, `--chlorofil-info` (tones; `--muted-foreground`).
  `danger` uses `--destructive`, `neutral` `--muted-foreground`. Fonts (no shadcn token for font
  family): `--chlorofil-font-sans`, `--chlorofil-font-mono`, unset by default, each leading the
  preset's stack (`var(--chlorofil-font-sans, ui-sans-serif), system-ui, …`); the host loads the
  font.
- Not tokens: shadows, scrim `bg-black/50`, motion `ease-out-expo` (Tailwind config).
- Defaults: [design-system](../design-system.md) §1.2; radius `0.75rem`. Radii: `rounded-lg` = radius
  (tile, stage), `-md` −2px, `-sm` −4px (controls), `-xl` +4px (dialogs).
- Cards read tokens, never set them; non-CSS code reads `getComputedStyle(container)` and re-reads
  when `ctx.theme.mode` changes. Non-React types must not depend on Tailwind classes. A new
  `--chlorofil-*` token states why no shadcn token fits and its fallback.

## 9 Styling rules

Decision 64. Binds the shell, `components/` and built-in types (third-party types: 03-views).

- `src/index.css`: the `@tailwind` directives and `:root` / `.dark` blocks only (no other
  selectors, `@apply`, `@layer components`). `index.html`: `<html class="dark h-full
  [color-scheme:light] [&.dark]:[color-scheme:dark] accent-primary">` (last three =
  `controlScheme`, DS §2.10), `<body class="h-full bg-background font-sans text-foreground">`.
- Utilities in markup; shared sets in `shell-common/classes.ts`. Arbitrary properties where
  Tailwind 3 lacks one (`[content-visibility:auto] [contain-intrinsic-size:288px_320px]`,
  `[scrollbar-width:thin] [scrollbar-color:hsl(var(--input))_transparent]`). Inline `style` only
  for computed geometry; motion that follows measured geometry (card moves, §6.3) runs on the Web
  Animations API, no stylesheet.
- Colours only from tokens or `black`, `white`, `transparent`, `current`, `inherit`.
- `className` on `Card`, `NavPanel`, `Modal`, `Menu` appended last via `lib/cn.ts` (no conflict
  resolution; override set properties with `!`).
- Theming: paste a shadcn theme's variables; or the preset `chlorofil-os/tailwind.preset.js`
  (`darkMode`, colour mapping, radii, `borderColor.DEFAULT`, `fontFamily.sans` / `.mono`,
  `out-expo`, zoom and fade animations 220ms, `duration-state` / `duration-enter` and the default
  transition duration, each times `--chlorofil-motion-scale` (decision 207), `@tailwindcss/forms`
  `strategy: "class"` when installed (decision 113), `content` globs also exported as
  `chlorofilContent`); hosts use `presets: [chlorofilPreset]`. Any Tailwind kit works alongside;
  none is a dependency.

## 10 Rendering limits

Builds target `es2022` (decision 84).

| Limit | Value |
| --- | --- |
| Mounted views | focus `full` + children's `thumbnail` + the `icon`s that fit (below) each, + docked `full` and its children's thumbnails; nothing at depth ≥ 3; leaves render inside the parent's view |
| First render of a zoom | tiles that fit + one row (4–24); the rest deferred and interruptible |
| Icons per thumbnail | the cells that fit the tile's box (`ctx.tile`, decision 215); until it is known 6 (12 on a `wide` tile); more children: one fewer + `moreCards` |
| `summarize()` | cached per node object |
| Panel tree | expanded rows only; no virtualisation below 2,000 rows |
| Note typing | no dropped keys; `setData` per input, saves debounced |
| Size warning | local storage only (not for an adapter with `onStatus`: a backend's cache is in IndexedDB, decision 268); serialised `{tree, ui}` > 4MB (UTF-16 units), measured at start, save, import, external apply; store-only `oversize` (`setOversize`); `sizeWarning` `role="status"` banner, save failure and `cacheFailed` (06-persistence-sync §1.3) win |
| Framework runtimes | 0 bytes in the main chunk; dynamic `import()` on first need; ≤ 2 per stage view in first-party content (e2e demo exempt, decisions 88, 147) |
| `listTools` | memoised until registration or `listChanged` |
| Card motion (decision 190) | ≤ 600 tracked elements per scope (more: none animates), ≤ 150 moving at once (more: no move animates), only elements in the viewport |
| App iframes | ≤ 1 per stage, none in tiles; `ui/initialize` ≤ 5s else `appNotResponding` |
| Audit log | ≤ 200 entries, ≤ 1MB per workspace per device |
| Assistant | lazy chunks (full view and loop; thumbnail); context ≤ 16KB per turn, ≤ 25 tool calls per turn, conversation ≤ 64KB |

## 11 Shell strings

`ShellStrings` (`src/shell-common/strings.ts`, defaults there), overridden via `strings`;
placeholders `{title}`, `{n}`, `{m}`, `{type}`, `{parent}`, `{path}`, `{date}` (local, medium, in
the mount option `locale`). Any template may hold plural blocks, `{n, plural, =0 {…} one {# …}
other {# …}}`, chosen by the locale's `Intl.PluralRules` (decision 221). Every word the shells and
built-in views show is a key (decision 219), card type names included (`typeNames`). Derived labels
follow them.

| Area | Keys |
| --- | --- |
| Chrome | `addCard`, `addType`, `cardActions`, `cardToolbar`, `copyId`, `idCopied`, `dismissSuggestions`, `suggestedActions`, `open`, `zoomOut`, `share`, `linkCopied`, `moreCards`, `clickToRename`, `copyLinkTitle` |
| Workspaces | `workspacesGroup`, `newWorkspace`, `manageWorkspaces`, `manageWorkspacesTitle`, `openedWorkspace`, `workspaceNotFound`, `deleteWorkspace`, `deleteWorkspaceConfirm`, `switchToWorkspace`, `newWorkspacePlaceholder`, `addWorkspace`, `activeWorkspaceBadge`, `workspacePending`, `importIntoNew`, `importIntoCurrent`, `newWorkspaceRootType` |
| Tenants, members | `tenantsGroup`, `openedTenant`, `tenantPicker`, `workspacesTab`, `membersTab`, `membersScope`, `membersScopeWorkspace`, `membersScopeTenant`, `membersEmpty`, `membersLoading`, `membersYou`, `memberRoleOf`, `memberRemove`, `memberRemoveOf`, `memberInviteEmail`, `memberInviteRole`, `memberInvite`, `memberReadOnly`, `memberInherited`, `membersLastOwner`, `membersLastAdmin`, `membersNotAllowed`, `membersFailed`, `roleMember`, `roleAdmin`, `emptyTenantTitle`, `emptyTenantBody` |
| Menu, panel | `workspaceMenu`, `workspaceMenuOf`, `navigateGroup`, `themeGroup`, `layoutGroup`, `themeDark`, `themeLight`, `themeSystem`, `switchToDark`, `switchToLight`, `workspaceNav`, `showPanel`, `hidePanel`, `keepPanelOpen`, `resizePanel`, `jumpShort`, `pinnedSection`, `recentSection`, `hiddenPath`, `showHiddenPath`, `layoutCards`, `layoutClassic` |
| Dock | `dockToSide`, `undock`, `docked`, `showInDock`, `resizeDock` |
| Save, boot | `saved`, `notSaved`, `saveError` (the `chlorofil-save-error` event keeps core's English), `bootFailed`, `tryAgain`, `sizeWarning`, `cacheFailed` |
| View prompts, holds | `confirm` "Confirm", `pickLabel` "Choose" (03-views §1.7), `pageHeldMore` "{reason} (+{n} more)" (§1.5) |
| Switcher | `jumpPlaceholder`, `searchHint`, `noTitleMatches`, `cardsSection`, `cardsIn`, `cardPath` |
| Dialogs | `deleteTitle`, `deleteBody`, `deleteBodyOne`, `deleteBodyLeaf`, `deleteLinks`, `deleteLinksOne`, `titleLabel`, `resetDataTitle`, `cancel`, `close`, `deleteConfirm`, `undoHint`, `allow` |
| Confirmation | `allowSession` "Allow for this session", `allowAlways` "Always allow", `confirmDetails`, `confirmTitle`, `confirmCallers` (`ui`, `assistant`, `iframe`, `card`, `external`), `confirmRun`, `confirmRunOn`, `confirmOpenLink`, `showAll`, `showLess` |
| Fallbacks | `renderFailed`, `reload`, `notFound`, `unknownTypeTitle`, `unknownTypeBody`, `invalidDataTitle`, `invalidDataBody`, `storedData`, `resetData`, `resetDataBody`, `reset` |
| Note | `noteText`, `notePlaceholder`, `noteEmpty` |
| File | `fileDownload`, `fileReplace`, `fileUpload`, `fileNone`, `fileUnavailable`, `fileUploading`, `filePreview` `{name}` |
| Share, Settings | `linkLabel`, `linkNote`, `settingsChildren`, `settingsLinks` |
| Card menu | `cardMenuOf`, `rename`, `pinToPanel`, `unpinFromPanel`, `moveUp`, `moveDown`, `tileSize` "Size", `tileSizeOf` "Size of {title}", `tileSpanLine` "{cols}×{rows}", `tileSizeReset` "Reset to default", `tileSizeForWidth` "For this width", `tileShapeRect` "Rectangle", `tileShapeCircle` "Circle", `tileShapePill` "Pill", `tileShapeHexagon` "Hexagon",  `copyLink`, `moveTo`, `duplicate`, `settings`, `deleteCard`, `archive`, `history` "History"; empty state `addNote`, `importWorkspace`, `linkExisting` |
| Selection | `bulkMenuOf` "Actions for {n} cards", `selectedCount` "{n} selected", `trashedMany` "Moved {n} cards to the trash", `archivedMany` "Archived {n} cards", `movedMany` "Moved {n} cards to {parent}", `moveManyTitle` "Move {n} cards to…" |
| Picker | `moveTitle`, `copyTitle`, `linkPickerTitle`, `pickerMode`, `pickerMove`, `pickerCopy`, `pickerList`, `pickerRowIn`, `pickerFilter`, `linkExisting` |
| Link views | `linkBadge`, `linkBroken`, `linkBrokenBody`, `linkNoAccess`, `openTarget` |
| Query views | `queryIn`, `queryMatches`, `queryMatchesOne`, `queryNone`, `queryMore`, `queryTypes`, `queryAnyType`, `queryFilters`, `queryField`, `queryFact`, `queryOp`, `queryValue`, `queryAddFilter`, `queryRemoveFilter` |
| Live region | `moved`, `copied`, `copiedOne`, `opened`, `undid`, `cannotUndo`, `deleted`, `pinned`, `unpinned`, `archived` "Archived {title}" |
| Export, import | `dataGroup`, `exportLabel`, `importLabel`, `importLabelShort`, `importTitle`, `importBody`, `importConfirm`, `importFailed`, `importNotJson`; a picked file is checked with `checkCall("workspace.import", { file }, "ui")` |
| History | `historyTitle` "History of {title}", `historySubtree`, `historyEmpty`, `historyRestore` "Restore this version", `historyRestored` "Restored an earlier version of {title}", `historyFields` (field name → words) |
| Trash | `trashLabel`, `trashEmpty`, `trashEmptyBody(One)`, `trashItems(One)`, `trashNextPurge`, `trashedFrom`, `trashedAgo(One)`, `trashedToday`, `purgeIn`, `restore`, `deletePermanently`, `emptyTrash`, `trashLayoutItems` "Items", `binFromColumn` "From", `binDeletedColumn` "Deleted", `binArchivedColumn` "Archived", `binPurgeColumn` "Removed for good", `retentionLabel`, `retentionUnit`, `retentionRange`, `inTrash`, `inTrashBody`, `inArchive` "Archived", `archiveLabel` "Archive", `archiveEmpty`, `archivedAgo(One)`, `archivedToday`, `dropToTrash`, `deletePermanentlyTitle`, `deletePermanentlyBody(One/Leaf)`, `emptyTrashTitle`, `emptyTrashBody(One)`, `trashed`, `restored`, `deletedPermanently`, `emptied`, `purged(One)`, `onDeleteFailed` |
| App cards | `appAdd`, `appAddButton`, `appAddHint`, `appUrl`, `appHtml`, `appConnect`, `appResources`, `appApply`, `appApplied`; host words `ctx.app.words`: `appReload`, `appNotResponding`, `appNone`, `appOpenLink` |
| Notifications | `inbox*`, `channel*`, `workspaceChannels*`, `notificationKinds`, `push*`, `watch`, `unwatch`, `watchSubtree`, `watchSubtreeCommand`, `watching*` |
| Activity | `activityTitle`, `activityEmpty`, `activityCount(One)` "{n} recent changes", `activityActors`, `activityCardGone` |
| Shortcuts | `shortcutsTitle`, `shortcutGroups`, `shortcutLabels`, `shortcutOpenCard`, `shortcutCardMenu`, `shortcutReorderPins`, `shortcutSingleKeys`, `keyNames` (`escape`, `ctrl`, `alt`, `shift`, `enterSpace`) |
| Tool approvals | `approvalsTitle` "Tool approvals", `approvalsEmpty`, `approvalsGroupPolicy` "Host policy", `approvalsGroupSession` "This session", `approvalsGroupAlways` "Always", `approvalsGroupEmpty`, `approvalsRevoke` "Revoke" |
| Tool permissions | `permissionsHeading`, `permissionsIntro`, `permissionsShow`, `permissionsEveryone`, `permissionsChangesOnly`, `permissionsAction`, `permissionsEffect`, `permissionsCallers` / `permissionsCallerHints` (per `AgentCaller`), `permissionsKinds`, `permissionsStates` / `permissionsStateHints` (per state), `permissionsAllowSession`, `permissionsAllowAlways`, `permissionsAskAgain`, `permissionsGroups` (per named group), `permissionsSummary` / `permissionsSummaryNone` (`{total}`, `{asked}`) |
| Tools | `commandTitles` (by tool name; `"<tool>:<type>"` wins for a focused card of that type, decision 83); `refusals` (one function per `RefusalCode`, 07-commands) |
