# 03 Views

Card views, the `ctx` they receive, framework adapters, layouts, selection and drag and drop.

## 1 View contract (DOM-level)

A card type renders through DOM-level mount functions; one container element and one plain `ctx`
object is the whole interface, so any framework or vanilla JS can implement a view.

### 1.1 Interfaces

`src/core/view.ts`: no framework imports, DOM types only. Every field is `readonly`.

```ts
export type CardSize = "icon" | "thumbnail" | "full";
export interface CardView<C> { mount(container: HTMLElement, ctx: C): CardViewHandle<C> }
export interface CardViewHandle<C> { update(ctx: C): void; unmount(): void }
export interface Disposable { unmount(): void }
export interface ThemeContext { mode: "dark" | "light" }   // the theme in effect (ui.theme, system resolved); <html class="dark">

export interface BaseContext {
  id: CardId;
  workspaceId: WorkspaceId;            // the card's workspace (decision 299)
  meta: CardMeta;                       // incl. createdAt/By, updatedAt/By (decision 150)
  theme: ThemeContext;
  signal: AbortSignal;                  // one object per mount; aborted after unmount
  navigate(id: CardId): true | Refusal; // workspace.nav.focus
  zoomOut(): true | Refusal;            // workspace.nav.zoomOut; `atTop` at root
  reportError(error: unknown): void;    // late render failure (rule 5, decision 99)
  notify(n: NoticeInput): string | Refusal;            // ui.notify about this card: notice id
  call(tool: string, args?: JsonObject): Promise<JsonValue | Refusal>; // §1.4
}
export interface NoticeInput {
  level: NoticeLevel; text: string; sticky?: boolean;
  action?: { label: string; tool: string; args?: JsonObject };
}
export interface IconContext extends BaseContext { size: "icon" }

export interface ReadContext {          // §1.5; thumbnails and full views
  read(id: CardId): CardRead | Refusal;
  query(q: CardQuery): CardQueryResult | Refusal;
  watch(q: CardQuery, listener: (r: CardQueryResult | Refusal) => void): () => void;
  resolve(ref: CardRef): RefRead;       // references, 04-facts-query §4 (decision 151)
  evaluate(value: JsonValue): JsonValue; // function references resolved (02-card-types §2.5)
  renderTile(el: HTMLElement, id: CardId): Disposable;  // §1.6 (decision 168)
  mountIcon(el: HTMLElement, icon: IconRef, px?: number): Disposable; // the shell draws an icon (decision 220)
}

export interface ThumbnailContext extends BaseContext, ReadContext {
  size: "thumbnail";
  summary: Summary;
  children: readonly ChildSummary[];
  tile?: TileBox;                                        // in a tile frame (decision 215), read-only
  mountChildIcons(el: HTMLElement): Disposable;          // the child icons that fit the tile (05-shell limits)
  callAction(name: string, args: JsonValue): JsonValue | Refusal;
  link?: RefRead;                                        // link cards: the target (04-facts-query §6)
  bin?: BinItems;                                        // bin cards (01-model, decision 159)
  activity?: ActivityFeed;                               // activity cards (decision 187)
}

export interface TileBox {              // decision 215: a new object (and ctx) when a value changes
  cols: number; rows: number;           // the resolved span (02-card-types §1)
  width: number; height: number;        // the view box in whole px (the shell's estimate until measured)
  shape: TileShape;                     // decision 258: the resolved shape (02-card-types §1)
  safe: { top: number; right: number; bottom: number; left: number }; // the shape's safe box, px in from the frame's edges
  breakpoint: string;                   // decision 260: the grid's active breakpoint, `base` without any
}

export interface FullContext<D = unknown> extends BaseContext, ReadContext {
  size: "full";
  readOnly: boolean;                    // viewer grant: no edits offered; setData → `readOnly`
  summary: Summary;
  children: readonly ChildSummary[];
  path: readonly PathEntry[];           // root..parent, excludes self
  data: D;
  setData(next: D | ((prev: D) => D)): true | Refusal;   // this card only; not JSON → `invalidArguments`
  callAction(name: string, args: JsonValue): JsonValue | Refusal; // unknown → `noAction`
  addChild(type?: string, data?: unknown, o?: AddChildOptions): CardId | Refusal;
  beginRename(): true | Refusal;        // ui.card.beginRename on this card
  mountChildGrid(el: HTMLElement): Disposable;           // = mountLayout(el, { source: "children", layout: "grid" })
  mountLayout(el: HTMLElement, spec: LayoutSpec): Disposable;   // §3 (decision 154)
  mountFields?(el: HTMLElement): Disposable;             // §3.4; when the parent's fieldsFor covers this type
  link?: RefRead;
  bin?: BinContext;
  app?: AppBridge;                      // iframe types (02-card-types iframe app card)
  assistant?: AssistantBridge;          // assistant types (08-assistant)
  blobs?: BlobAccess;                   // with a backend (decision 164)
  activity?: ActivityFeed;              // activity cards (decision 187)
  singleKeys?: SingleKeysSwitch;        // shortcuts cards (decision 204): { on, set(on) → ui.singleKeys.set }
  debug?: DebugSwitch;                  // debug cards (decision 216): { modes, set(mode, on) → ui.debug.set, tools() (caller ui), run(tool, args) as ui }
  approvals?: ApprovalsSwitch;          // approvals cards (decisions 265, 273): { list(), revoke(key, scope), grant(key, scope) → ui.toolApprovals.*, permissions() → ui.toolPermissions.list }
  confirm(request: ConfirmOptions): Promise<boolean>;             // §1.7 (decision 195)
  pick<V extends PickValue>(anchor: HTMLElement, o: PickOptions<V>): Promise<V | null>; // §1.7
  holdPage(reason: string): PageHold;   // 05-shell §1.5; released at unmount
}
export interface BlobAccess {           // 06-persistence-sync §10
  available(): boolean;                 // L5 advertised now
  maxBytes(): number | undefined;       // limits.maxBlobBytes
  upload(file: Blob): Promise<BlobInfo | Refusal>;  // blobsUnavailable, fileTooLarge before sending
  read(id: string): Promise<Blob | Refusal>;        // notFound, failed
}
export interface AddChildOptions { title?: string; rename?: boolean }
export type CardContext = IconContext | ThumbnailContext | FullContext;
export const CARD_ATTR = "data-chlorofil-card", SIZE_ATTR = "data-size", DOCK_ATTR = "data-docked-card";
export const TIP_ATTR = "data-chlorofil-tip";  // themed tooltip on any element (05-shell §6.4)
```

`addChild`: `title` sets `autoTitle: false`; `rename` then calls `ui.card.beginRename` on the new
card once its tile renders (a child of the stage card only); a refused rename leaves the card
added (decision 83).

Bins (decision 159): `bin` is set on the trash and on every `archive: true` card.

Activity (decision 187): `activity` is set on the thumbnail and full contexts of a card of type
`activity` (`ACTIVITY_TYPE`) while the shell hands core a feed (`ContextHost.activity`; every
shell does). The entries are 05-shell §5.2's.

```ts
export interface ActivityFeed {
  list(limit: number): Promise<readonly ActivityEntry[]>;  // newest first
  subscribe(listener: () => void): () => void;             // the list may have changed
  undo(entry: ActivityEntry): Promise<true | Refusal>;     // workspace.undo { entryId: auditId }; none → nothingToUndo
}
```

Blobs (decision 164): `blobs` is on every full context while the mount stores its workspace on a
backend; neither function changes the workspace (the view writes the `BlobInfo` with `setData`);
after unmount both resolve `unmounted`.

```ts
export interface BinItems { items: readonly BinItem[] }   // newest first
export interface BinItem {              // one direct entry of the bin
  id: CardId; title: string; type: string;
  at: string;                           // ISO, time it entered the bin
  location: string;                     // origin path Restore uses; "" = not restorable
  purgeAt: string;                      // ISO; "" in archives (no purge countdown)
  count: number;                        // cards inside it
  refs: number;                         // references from outside the bin (they resolve `inBin`)
}
export interface BinContext extends BinItems {
  highlight?: CardId;                   // item a redirected focus named (ui.binItem)
  restore(id: CardId): true | Refusal;  // workspace.card.restore
  remove(id: CardId): true | Refusal;   // workspace.card.delete (permanent); the view confirms first
  empty?(): true | Refusal;             // trash only: workspace.trash.empty; view confirms first
}
```

`AppBridge` (iframe channel, every call as caller `iframe:<id>`, ends with the mount):
`sandboxOrigin?`, `words` (`reload`, `notResponding`, `noApp`, `openLink`), `listTools()`,
`callTool(name, args)` (`cardId` defaults to the card), `readResource(uri)` (own card only),
`confirmLink(url)`, `notify(level, text): boolean`, `forward("ui/message" |
"ui/update-model-context", content): boolean`, `onToolCall(listener)`, `onToolPending(listener)`
(`cancelled` resolves to the reason, or null when it runs), `exposeTools(tools, run)`. Semantics:
02-card-types iframe app card.

### 1.2 Lifecycle rules

The shell guarantees 1–5; a view obeys 6–10.

1. Per mounted view the shell creates one empty `<div data-chlorofil-card="<id>"
   data-size="icon|thumbnail|full">` and owns its box. The view owns its descendants only. Shell
   card frames (stage `main`, thumbnail `article`, icon tile, layout row) carry
   `data-chlorofil-card` without `data-size`; owner lookup takes the nearest one (09 §6).
2. `mount` is called once per container, after the shell attached it and finished its own render
   (the React shell calls `mount`/`update`/`unmount` in a microtask after commit). A container is
   never reused: a size change is `unmount` on the old one and `mount` on a new one.
3. `update(ctx)` gets a new frozen `ctx` whenever a field the view sees changes, and only then
   (by reference; selectors are memoised). Function fields keep identity for the mount.
4. `unmount()` is called exactly once, before or right after detach. When it returns,
   `ctx.signal` aborts and every `ctx` function returns `unmounted` without a call (dev builds
   warn; `mount*` and `renderTile` return a no-op disposable; `watch` a no-op unsubscribe). Calls
   made during `unmount` still apply.
5. A throw from `mount`/`update`, a `ctx.reportError` (stable for the mount), or a lazy view that
   fails to load shows "This card failed to render" with the message and Reload card; the shell
   stops updating that view; reports after unmount or after the first failure are ignored. Every
   such failure goes to the mount's `onError` (09 §5.1, decision 100).
6. `mount` returns synchronously; rendering may finish later. `update`/`unmount` arriving before
   that are honoured (latest `ctx` wins; `unmount` cancels).
7. On `unmount` the view removes its nodes, listeners, timers and subscriptions; listeners
   registered with `{ signal: ctx.signal }` go automatically.
8. A view touches no DOM outside its container. Dialogs are `<dialog>` + `showModal()` inside it;
   the shell's own confirmation and picker are `ctx.confirm` / `ctx.pick` (§1.7).
9. A view gets no store. It reads only `ctx` and changes state only through `ctx` functions or
   the inbound DOM events (09 §6).
10. Every `ctx` function except the reads (§1.5), `evaluate` and `mount*`/`renderTile` is a
    registry call with caller `ui` through `callToolSync` (07-commands): `navigate` →
    `workspace.nav.focus`, `zoomOut` → `workspace.nav.zoomOut`, `setData` →
    `workspace.card.setData` (UI-only), `addChild` → `workspace.card.create`, `callAction` →
    `card.<type>.<name>`, `beginRename` → `ui.card.beginRename`. None throws: each returns `true`
    or what it made, else the `Refusal`.

### 1.3 Lazy views

Any `views.*` entry may be `() => import("./x")`. The shell shows the DS skeleton in the box (not in
the container) until the module loads, then mounts. Pure fields (`summarize`, `isValid`, …) are
never lazy.

### 1.4 `ctx.call`

Registry call as caller `card:<id>` limited to `PROVISION_TOOLS` (`core/callerPolicy.ts`:
`workspace.notify`, `workspace.notify.batch`, `workspace.notify.cancel`, `workspace.people.list`);
`cardId` defaults to the card, any other card → `outsideScope`, any other tool → `notExposed`;
confirmation as for `iframe` callers. Resolves to `structuredContent` (null when none) or the
refusal; `unmounted` after unmount. The list grows only by decision (111, 306).

### 1.5 Reads

`read`, `query`, `watch`, `resolve` are the read provision (04-facts-query): selectors over state,
not calls; synchronous, never logged or confirmed. They return other cards' `CardRead = { meta,
summary, location }` within the read scope and through references within grants (decision 153),
never `data` (decisions 112, 137). Reads never change the `ctx` object; live results come from
`watch` (called after a result change, not at once; ends with the mount; decision 140).

### 1.6 Embeds and mentions

A rich-text value may hold reference tokens `{ ref: CardId }` (04-facts-query references). A view
renders one with `ctx.renderTile(el, id)`: the shell mounts the target's icon tile with its title
into `el` (a shell frame, rule 1); a target outside reach or in a bin shows the reference state
(`inBin`, `missing`) instead; activating it calls `navigate` (decision 168).

### 1.7 Shell prompts and page holds (decision 195)

Full views only; framework-neutral, so a card view needs no native `confirm()`, `<select>` or
`title` tooltip.

```ts
export interface ConfirmOptions {
  title: string; message?: string;
  confirmLabel?: string;                // default strings.confirm ("Confirm")
  cancelLabel?: string;                 // default strings.cancel
  destructive?: boolean;                // confirm button in the destructive token
}
export type PickValue = string | number;
export interface PickItem<V extends PickValue = PickValue> {
  value: V; label: string; description?: string; disabled?: boolean;
}
export interface PickOptions<V extends PickValue = PickValue> {
  items: readonly PickItem<V>[];        // non-empty, values unique
  selected?: V;                         // checked and focused on open
  label?: string;                       // accessible name; default strings.pickLabel ("Choose")
}
export interface PageHold { release(): void }  // idempotent
```

- `confirm(request)`: the shell's themed confirmation (its `ConfirmDialog` / elements
  `confirmDialog`): Cancel is the default, focused button; Escape, the backdrop and Cancel cancel.
  Resolves `true` only on confirm.
- `pick(anchor, options)`: the shell's menu (05-shell §3.2) under `anchor`, one `menuitemradio` per
  item (description as a second line, disabled items dimmed and focusable, choosing one does
  nothing); Up/Down, Home/End, type-ahead, Enter/Space choose. Resolves the chosen item's
  `value`; `null` on Escape (focus back on `anchor`), a press outside or Tab. A picker anchored
  inside an open modal dialog (a `views.settings` view) joins that dialog.
- One open prompt per kind and mount: asking again first resolves the open one (`false` /
  `null`). An invalid request (`confirmProblem`, `pickProblem`: dev warning), a shell without the
  hook (`ContextHost.confirm` / `.pick` absent: headless, tests) and an unmount resolve `false` /
  `null`; an open prompt closes at unmount. Neither is a registry call, logged or audited.
- `holdPage(reason)`: a page hold for this view's work (05-shell §1.5), released by the view or at
  unmount; a no-op hold without `ContextHost.hold` and after unmount. Work that outlives the view
  holds through the mount (`ChlorofilMount.hold`, `<chlorofil-workspace>.hold`, 09-architecture §5).
- Thumbnails and icons get none of the three: they render summaries and never block on the user.

## 2 Framework adapters

`src/adapters/<fw>.ts(x)`: one framework component → `CardView`. The component receives the whole
`ctx` as one prop/input `ctx`. Adapters import only core and their framework (09 §2).

| Adapter | Component shape | Mount / update / unmount | Errors (rule 5) |
| --- | --- | --- | --- |
| `fromReact(C)` | `ComponentType<{ ctx: C }>` | `createRoot(container)`; `flushSync(() => root.render(…))` on mount and update (synchronous); `root.unmount()` | thrown from `flushSync` |
| `fromVue(C)` | `DefineSetupFnComponent<{ ctx: C }>` (setup-function, `h()`, no SFC) | `ctx` in a `shallowRef` the root render reads; `createApp` mounts into a child `div.contents` the adapter creates and removes; update asynchronous (Vue scheduler) | `app.config.errorHandler = ctx.reportError` |
| `fromSvelte(C)` | `Component<{ ctx: Readable<C> }>`, reads `$ctx` | `mount(C, { target, props: { ctx: store } })`; update `store.set` + `flushSync()`; `unmount(instance)` | update throw → `ctx.reportError` |
| `fromSolid(C)` | `(props: { ctx: () => C }) => JSX.Element`, no JSX (`createComponent`, `insert`) | `render(() => createComponent(C, { ctx: get }), container)`; update via signal setter; dispose | — |
| `fromLit(tag)` | any custom element with a `ctx` property | `createElement(tag)`, `el.ctx = ctx`, append; update sets `el.ctx`; unmount removes | `updateComplete` rejection → `ctx.reportError` |

- React: `useCardQuery(ctx, query)` — `ctx.query` through `useSyncExternalStore` with `ctx.watch`
  as subscription, query compared by JSON (decision 140). Other frameworks call `ctx.watch` from
  their own effect.
- Vue builds define `__VUE_OPTIONS_API__`, `__VUE_PROD_DEVTOOLS__`,
  `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` as `false`.
- Svelte: `.svelte` compiled by `@sveltejs/vite-plugin-svelte` for `*.svelte` only; a `.svelte`
  module's props are untyped to tsc (decision 88).
- Lit without decorators: `static override properties = { ctx: { attribute: false } }`,
  `declare ctx: C`; first-party elements render in light DOM (`createRenderRoot() { return this }`).
  The lazy `views.*` module defines the tag.
- Angular: no adapter; an Angular Elements custom element mounted with `fromLit` (decision 88).
- Vanilla: implement `CardView` directly. Preact: `fromReact`'s shape with `render`.

Vue, Svelte, Solid and Lit are dev dependencies used by the adapters, bindings and the e2e fixture
counters (`test/e2e/fixtures/host/demo/`, decisions 88, 147).

### 2.1 Mixing frameworks

A type's framework is opaque to the shell; one workspace mixes types of any frameworks. Costs:

- Each framework runtime used by a visible card loads once per page; shared only when it resolves
  to one module instance (externalised runtimes, 09 §7).
- Every mounted view is its own root; no framework context crosses cards.
- Angular Elements with zone.js patches the whole page; zoneless is recommended.
- React and Solid JSX transforms conflict in one project: first-party Solid code uses no JSX; Vue
  components use `h()`.
- A card injects no global CSS: it scopes to its container or uses shadow DOM and reads tokens
  (`hsl(var(--card))`). The Tailwind-only rule binds ChloroFilOS code, not third-party types.

Non-React `views` are lazy so a runtime chunk loads on first mount.

## 3 Layouts

A layout renders a set of cards inside a full view (decision 154). Shell-owned: the view passes an
element, the shell renders and updates it, items are shell frames (rule 1).

```ts
export type LayoutName = "grid" | "icons" | "list" | "table" | "board" | "calendar" | "timeline"
  | "tabs"                                // decision 245
  | "canvas";                             // decision 254
export interface LayoutSpec {
  source: "children" | CardQuery;       // own children, or a query in the read scope
  layout: LayoutName;
  options?: CardLayoutOptions;
}
export interface CardLayoutOptions {    // `LayoutOptions` is the shell layout option (05-shell §1.2)
  sort?: CardQuery["sort"]; group?: CardQuery["group"];  // 04-facts-query
  columns?: readonly LayoutColumn[];    // table
  by?: LayoutField;                     // board: column value
  lanes?: readonly JsonValue[];         // board: column order; default values found, sorted
  date?: LayoutField;                   // calendar
  start?: LayoutField; end?: LayoutField; // timeline
  dropAction?: string;                  // board / calendar: type action called on drop
  packing?: "ordered" | "dense";        // grid (decision 211): over tiles.packing
  fit?: "row" | "none";                 // grid (decision 217): over tiles.fit (default row)
  column?: number; row?: number; gap?: number; // grid: px, over the mount's --chlorofil-tile-*
  maxCols?: number; maxRows?: number;   // grid: largest span here, 1–6, within the mount's
  spans?: "on" | "off";                 // grid: off = every tile 1×2; default on
  childSpans?: Record<CardId, { cols: number; rows: number; bp?: Record<string, TileSpan> }>; // grid: tiles.storage "parent"
  childShapes?: Record<CardId, TileShape>; // grid (decision 257): tiles.storage "parent"
  active?: CardId;                      // tabs: the active child; unset or gone = the first
  positions?: Record<CardId, { x: number; y: number; z?: number }>; // canvas (decision 254): cells
}
export type LayoutField = FieldRef      // { fact } | { meta: MetaField }, 04-facts-query §3.2
  | { field: string };                  // runtime field (§3.4); children sources only
export interface LayoutColumn { ref: LayoutField; label?: string; edit?: string } // edit: action name
```

### 3.1 Layout kinds

| Layout | Item | Rule |
| --- | --- | --- |
| `grid` | thumbnail tile | the child grid; each tile spans its resolved `cols` × `rows` (decision 211, 02-card-types §1) |
| `icons` | icon cell | every item (leaves too) as the child icon cell of a thumbnail, auto-fill columns across the width, no "+N more" (decision 209); Open zooms from the cell; menu, drag and drop and selection as a tile |
| `list` | row: icon, title, summary line | one row per card, outline or `sort` order |
| `table` | row of cells per column | header sorts; a cell with `edit` edits inline; the title cell is the row's mouse Open, so `columns` naming no `{ meta: "title" }` get it first, the rest in the author's order (decision 276); the Settings columns editor lists it there and offers no Remove for it |
| `board` | thumbnail tile in a lane | lane = value of `by`; cards without it in a trailing "None" lane |
| `calendar` | icon tile on a day | month grid by the ISO date `date` under a `columnheader` row of locale short weekday names, Monday first; today's date filled `primary`; 3 items a day, then "+N more"; no date → not shown (decision 185) |
| `timeline` | bar from `start` to `end` | missing `end` → one-day bar; no `start` → not shown |
| `tabs` | tab tile in a `tablist` strip | decision 245: the active child's full view in the `tabpanel` below the strip; keys and overflow below |
| `canvas` | thumbnail tile at a cell | decision 254: each child at its `positions` cell, overlapping by `z`; unplaced children auto-placed; rules below |

- `group` adds group headers in `grid`, `icons`, `list`, `table`.
- `tabs`: any container, on the stage or in the dock (the dock card, 02-card-types §4).
  - Strip: one tab tile per child in `orderKey` order (DS §3.12); no stack limit, tabs past the
    strip's width go to a trailing "+N" menu button; `sort` and `group` are ignored. A dock card
    holding one link shows no strip, only the panel (decision 262).
  - Active: `layoutOptions.active`; unset or not a child → the first. Activating writes it through
    `workspace.card.setData` (the dock card: `ui.dock.activate`, 07-commands §5.3). Only the active
    child's `full` view is mounted; the others mount `icon` only.
  - Keys in the strip (roving tabindex): ←/→ previous / next, Home/End first / last, Enter/Space
    activate, Delete removes the child (the dock: undocks; the stage: Delete, 05-shell §4.6).
  - Reorder by drag and drop of tabs (§4, `orderKey`); a drop on the strip adds a child.
  - Closing a stage tab (× or Delete) follows `layoutOptions.close` (decision 261): `trash`
    (default, `workspace.card.trash`) or `delete` (deleted for good: `workspace.card.trash`, then
    `workspace.card.delete`, which takes the bin item); the container's Settings offers it as
    "Closing a tab". In a workspace without a trash both are `workspace.card.delete`: `trash` asks
    first as Delete does (05-shell §4.6), `delete` does not. A dock tab's close always undocks.
  - New card button (decision 263): Plus (05-shell §4.2) as an `xs` `IconButton` after the tabs,
    before "+N"; the card it adds becomes the active tab. `layoutOptions.newTab: false` hides it
    ("New card button" in Settings); never in a dock card, left out where Plus is.
  - Removing the active child activates the right neighbour, else the left; none left → the
    parent type's empty state (the dock card: the slot closes).
  - A leaf child is shown by its `thumbnail` view in the panel (leaves have no full view).
- `canvas` (decisions 254–256): any container, not a query card (positions are its children's).
  - Positions: `layoutOptions.positions[childId] = { x, y, z? }`, integers, `x` / `y` 0–999 grid
    cells from the top-left (one cell = a column track and a row unit of the grid geometry, with
    the gap between cells), `z` ≥ 0 (default 0). Not per breakpoint. Written only by
    `workspace.card.setPosition` (07-commands §5.1), which prunes entries of cards that are no
    longer children; others are ignored when drawn.
  - Size: the tile's resolved span (decision 211, the `base` span with breakpoints); a canvas
    honours spans whatever `tiles.scope.layouts` lists, `spans: "off"` draws 1×2; no row fit
    (`fit`), no column clamp, no `packing`.
  - Auto-place (drawn only, not stored): in tree order, a child without an entry goes to the first
    free cell, row by row, 4 columns wide (its own width when wider), where its span covers no
    stored tile and no earlier auto-placed one. `canvasPlacements` (core/canvas.ts) is the one
    resolution of every shell and the tool.
  - Overlap: allowed; tiles stack by `z`, ties in tree order. Reading, Tab, selection and
    keyboard order stay tree order (the DOM order).
  - `sort` and `group` are ignored; leaf children render as rows under the canvas (decision 156).
- Grid tile options (decisions 211, 214, 217), saved in the container's data (`layoutOptions`), so
  they travel with export, import and sync:
  - `packing`: `ordered` (`grid-auto-flow: row`, tree order, gaps kept) or `dense` (`row dense`:
    gaps filled, so the visual order may differ from the tree and reading order, an app's
    trade-off).
  - `fit`: `none` (spans as resolved) or `row` (default): row bands, each as tall as its first tile,
    every further tile narrowed to the band's free columns and drawn at its height, so nothing
    wraps; drawn only, stored spans unchanged. In both the columns stretch to the grid's width
    (decision 218).
  - `column`, `row`, `gap` set the grid's `--chlorofil-tile-column`, `-row`, `-gap`; `maxCols` /
    `maxRows` bound the spans in this container; `spans: "off"` draws uniform 1×2 tiles and refuses
    `setTile` (`layoutFixed`).
  - `childSpans` holds per-child spans written by `workspace.card.setTile` with
    `tiles.storage: "parent"` (a card can be sized differently in two containers), per-breakpoint
    entries in `bp` (decision 260); `childShapes` the per-child shapes (decision 257) the
    same way.
  - A bin's grid draws its items 1×2. For `setTile` core reads a parent's grid off its data's
    `layout` (default `grid`) / `layoutOptions`, the container's and the bins' shape.
- Query sources exclude bin contents and the reading card (04-facts-query) and read `meta` and
  `summary` only; tiles mount each item's own views with its own `ctx`. The trash's `"children"`
  source is its items, newest first, read-only, neither sorted nor grouped (decision 188).
- Leaf cards (decision 156) render in layouts with their `thumbnail` view (rows embed it in the
  row frame); a leaf is never the stage card: `navigate(leafId)` (`workspace.nav.focus`) focuses
  its parent, answers `{ id, reveal }` and the shell scrolls to and focuses the item (05-shell
  §2.10).
- Empty source: the layout shows the parent type's empty state.
- `query` cards persist their query, `layout` and `columns` (04-facts-query §5, decision 155) and
  mount them as a layout with a query source in their full view.

### 3.2 Edits from layouts

Every edit is a registry call with caller `ui` on the item card:

- Table cell with `edit`: `card.<itemType>.<edit>` with `{ value }`. Field cells: the shell's field
  editor, `workspace.card.setData` on the item writing `data.fields.<name>` (§3.4; 01-model §3).
- Board drop between lanes, calendar drop on a day: `card.<itemType>.<dropAction>` with
  `{ value }` (lane value or ISO date). No `dropAction`, or `checkCall` refuses: `dropEffect =
  "none"`. Reorder within a lane or day is not offered.
- `readOnly`: no edit affordances.

### 3.3 Selection and bulk (decision 157)

- Selection is shell UI state per workspace (`ui.selection`, action `select`, 01-model): an
  ordered set of card ids, all siblings of one layout (or one panel parent). Not persisted; set by
  `ui.selection.set`, cleared by `ui.selection.clear` on focus change and Escape, or by a source
  change that removes all members (removed members drop out).
- Pointer: Ctrl/Cmd-click toggles, Shift-click extends the range in display order, on every
  layout's items (decision 201): list and table rows, a grid's tiles and leaf rows, `icons` cells
  (decision 209), board tiles, calendar items and timeline bars. The layout takes the click before
  the item, so a modified click never opens, renames or runs a tile's control; a plain click is the
  item's (open). Long-press on touch starts selection mode.
- Display order is the drawn order: per group a grid's tiles then its leaf rows, icon cells, list
  and table rows group by group, a board lane by lane, a calendar by date (a day's "+N more" cards
  included), a timeline's bars as listed.
- Keyboard: Space toggles the focused item, Shift+Arrow extends (rows).
- A selected item is marked `data-selected="true"` (rows also `aria-selected`); a selected card's
  tile shows so wherever it is drawn.
- With ≥ 1 selected the layout shows a bulk bar: count, Move to…, Duplicate, Archive (under an
  archive owner), Delete, Clear, and the `batch` actions every selected card's type declares
  (07-commands); the same items as the bulk menu (05-shell §4.10). Each runs as one tool call with
  `cardIds`, one audit unit and one undo step; a refusal names its card.
- Drag of a selected tile drags the selection (§4); its drop is one batched move/copy/trash. List
  and table rows are not drag sources; a drop on a board lane or calendar day (§3.2) calls the
  `dropAction` for the dragged card only (decision 201).

### 3.4 Runtime fields (decision 166)

A card's `fieldsFor(data)` (02-card-types §2.6) gives a schema per child type; it applies to its
children of that type. Values live in the child's `data.fields`. `ctx.mountFields(el)` on such a
child renders a generic form (one control per field by JSON Schema type; `readOnly` honoured);
`table` columns may name `{ field }`. Writes validate against the schema; invalid → `invalidData`.

## 4 Drag and drop

Data type `application/x-chlorofil-card` carrying the id(s); drags from other windows or unknown
ids are rejected. HTML5 DnD only; touch and keyboard use the Move picker and Delete.

Sources: thumbnail tiles, icon tiles in thumbnails, layout items, docked children. Never the root,
the docked card itself, or bin entries. A tile is a source when `checkCall` allows a move or a copy
(`shell-common/controls.ts` `dragSource`): `canMove: false` → Alt-copy only; `canCopy: false` →
move only (decision 95).

| Target | Zone | Result |
| --- | --- | --- |
| Sibling tile (thumbnail, icon, list/table preview row) | left/right 25% (rows: top/bottom) | reorder before/after, reorder line in the gap; cross-parent moves into that sibling's parent |
| Any tile | centre 50% | nest as last child |
| Breadcrumb crumb (incl. current) | whole | append to that crumb's card (root = top level); resting on a crumb other than the current one zooms there (spring-loaded, below) |
| Empty stage grid area | — | append to the focused card |
| Board lane, calendar day | whole | `dropAction` (§3.2) |
| Trash tile or trash full-view body (stage or docked) | whole | `workspace.card.trash` |
| Docked card body; empty part of a docked container's column | whole | nest into the docked card |
| Child tiles in a docked container | edges / centre | as stage tiles |
| Docked card's placeholder tile | edges / centre | reorder relative to its slot / nest |
| Navigation panel rows | — | not a target |

Rules:

- A drop is valid only when `checkCall` accepts its call: `workspace.card.move`, or with Alt held
  `workspace.card.copy`, at the zone's parent and index (decision 95). Invalid →
  `dropEffect = "none"`, nothing changes. Self/descendant are invalid for moves, valid for copies;
  link-card centre is always invalid.
- Copy: sources set `effectAllowed = "copyMove"`; Alt/Option during drag-over → `dropEffect =
  "copy"`.
- Trash drop: valid for any source `workspace.card.trash` accepts (trash is not a move); Alt →
  no-drop. Shows the destructive highlight, not the ring.
- Nest target: `accent` 2px ring.
- Reorder line (decision 210): while a valid drop (`checkCall` accepts its move, or its copy with
  Alt) is over a sibling's edge zone, a 2px `primary` bar with rounded caps marks where the card
  lands, as long as the sibling across. It is centred in the gap between that sibling and its
  neighbour on that side (half the layout's gap outside it when it has none there): vertical between
  items in a row (thumbnail tiles, docked container tiles, the docked placeholder, icon cells),
  horizontal between stacked items (preview rows; a one-column grid such as the dock's, from where
  its neighbours sit).
  - It is an overlay (shell-common `reorderLine.ts`: a top-layer manual popover,
    `pointer-events: none`), so layout never shifts and no tile's clipping cuts it; one per shell,
    so one line at a time. Side and box come from shell-common (`dropLine`, `reorderLineBox`,
    `measureLine`), the same in all shells.
  - Invalid drops, the centre (ring instead), crumbs, bodies, lanes, days and the trash show none;
    leave, drop, Escape and the drag's end remove it.
- Dragged tile (decisions 120, 191): drag-preview classes (shell-common `dragPreview`: the
  `drag-preview` shadow, and `--chlorofil-drag-opacity`, default 0.7, on the tile's children, border
  and `bg-card` fill) during `dragstart`, for the browser snapshot; one frame later they come off
  and the source fades to `--chlorofil-drag-source-opacity`, default 0.3. Not the tile's own
  `opacity`: Chromium paints the drag image in the element's own effect state, so its own opacity
  never reaches the image. The shell root sets both properties from
  `chrome.dragOpacity` / `chrome.dragSourceOpacity` (05-shell §4.1) when given; unset, page CSS on
  an ancestor or the default applies.
- Spring-loaded crumbs (decision 192): a card drag (this window's `application/x-chlorofil-card`
  only) resting 700ms (`SPRING_MS`) on an ancestor or forward-trail crumb zooms to that crumb's
  card exactly as a click does (`workspace.nav.focus`, the zoom transition, one history
  entry), whether or not a drop there would be valid. The drag goes on with the new stage's tiles,
  empty grid area and crumbs as targets.
  - The current crumb, separators and `…` never spring. Leaving the crumb, a drop, Escape or the
    drag's end cancels the wait; a drop before it appends as above. The nest ring is the only cue
    while it waits.
  - The source tile may leave the page with the zoom: the drag still drops, and the dragged card's
    tile or icon is faded wherever the new stage shows it. Card move motion does not play on the
    zoom (decision 190).
- Cancel (decision 193): a drag that ends without a drop (`dragend` with `dropEffect` "none":
  Escape, or released where no target accepts it; also a drop no call accepts) changes nothing and
  snaps back (shell-common `dragReturn.ts`, from `dragController.ts`).
  - A non-interactive, `aria-hidden` copy of the source tile in its drag-preview look
    (`--chlorofil-drag-opacity`) glides from where the drag image was (the pointer's last `drag` /
    `dragover` position less the grab offset) onto the tile's current box over `transition-state`.
    The tile stays faded until the copy lands, then fades in from the drag opacity over
    `transition-enter`.
  - The copy is a manual popover (top layer) in the tile's own tree (the body, or the shadow root
    holding the tile), without card ids, roles or drag attributes, so no target, query or card
    motion sees a tile.
  - No copy, the fade ending at once: after a drop, under `prefers-reduced-motion`, or when the
    source tile is hidden or outside the viewport.
  - After a spring zoom (decision 194) a cancel first returns to the origin stage, as the zoom view
    transition: when the browser history is still at the entries its spring zooms pushed, back that
    many entries (Back afterwards goes where it went before the drag), else a zoom to the origin
    card (`workspace.nav.focus`, one new entry). Once the transition has finished and the source
    card's tile shows on the origin stage (waited for briefly), the copy snaps onto it; no tile, no
    copy. A drop after a spring zoom keeps the new stage.
- Tiles accept `dragenter` and `dragover` on themselves and descendants; a `dragleave` without
  `relatedTarget` does not clear the target.
- After a drop: display numbers and auto-titles recompute; focus, history and the dock stay as
  they are.
- Zones, calls, highlights and validity live in `shell-common/drop.ts`; drag state and DOM
  handlers in the drag controller, `shell-common/dragController.ts` (`cardDrag.ts`: the drag
  data type and `listenDrag`), attached by each shell (decision 94).
