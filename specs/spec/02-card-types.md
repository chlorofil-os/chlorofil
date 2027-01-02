# 02 Card types

Anatomy, the registry, summaries, built-in types, the iframe app card, auto-naming. View contract:
[03-views](03-views.md); facts, rollups, queries, references: [04-facts-query](04-facts-query.md);
placement, locks, bins, private paths: [01-model](01-model.md).

## 1 Anatomy and the three sizes

Size follows depth relative to the focused card; it is not stored.

| Depth | Size | Where | Frame |
| --- | --- | --- | --- |
| 0 | `full` | stage | title bar (type icon, `NumberBadge`, H1 title, toolbar) + body |
| 1 | `thumbnail` | grid of `auto-fill` tracks (DS §2.4.2), spanning `cols` × `rows` (decision 211) | one bar (icon 20, subtle `NumberBadge`, badge, editable title, rollup count, toolbar), body; no footer (decision 181) |
| 2 | `icon` | parent thumbnail body, 3 columns (6 in a tile ≥ 36rem wide, container query) | 80px tile, badge, caption: name only, word-boundary wrap (no hyphenation), ≤ 2 lines then an ellipsis; the number in the accessible name and tooltip (decision 181) |
| ≥ 3 | — | — | — |

- **Icon** (DS §2.4.1): the tile is one Open button that focuses the card (corner `Maximize2` glyph
  only with `chrome.openGlyph`, decision 208). `views.icon` mounts inside it (`data-size="icon"`),
  nothing interactive; the default (type icon, title) shows while it loads, for unknown type or
  invalid data, and when it fails (still reported to `onError`) (decision 120).
- **Thumbnail** (DS §2.4.2): a tile spans `cols` columns × `rows` row units of its grid
  (decisions 211–213; default 1×2 = 288×320; the shorthand `thumbnailSize` `compact` 1×1 = 288×148,
  `wide` 2×2 = 600×320).
  - Span: the card's own `tile` → the parent's grid option `childSpans` entry → the type's
    `tileSpan` (or `thumbnailSize`) → 1×2, clamped by the type's `tileSpans`, the container's
    `maxCols` / `maxRows` and the mount's `tiles.maxCols` / `maxRows`, then fitted to the grid's
    columns by `tiles.clamp` (`shrink`: at most the columns that fit, `keep`: the grid scrolls).
    Layouts outside `tiles.scope.layouts` (default `grid`), a docked container's grid with
    `scope.docked: false` and a container with `spans: "off"` draw every tile 1×2.
  - Responsive spans (decisions 259–260): with `tiles.breakpoints` (05-shell §1.6.2) each span layer
    (`tile`, the `childSpans` entry, `tileSpan`) may carry `bp: { [breakpoint]: { cols, rows } }`
    over its `cols` / `rows` (the `base`). At a grid's active breakpoint the first layer present
    wins as above; within it the entry for that breakpoint, else the next smaller breakpoint's,
    else its base; then the clamps above, with the breakpoint's `maxCols`. A `canvas` grid uses
    `base` spans.
  - Shape (decision 257): `rect` (default), `circle`, `pill` or `hexagon`, a closed set. Resolves:
    the card's `tile.shape` → the parent's grid option `childShapes` entry → the type's `tileShape`
    → `rect`; a shape outside the type's `tileShapes` is skipped, and a grid that draws every tile
    1×2 draws it `rect`. The framework keeps the span's aspect: a type that wants a round circle
    limits its `tileSpans` (for example `allowed: [{ cols: 1, rows: 2 }]`).
  - Bar (decision 181): the title is edited in it. The rollup count is the card's live children
    ("3", "3 cards" as tooltip and accessible text, none without children), at the bar's right end
    under the toolbar's room, shown at rest. The toolbar shows on hover, keyboard focus inside the
    tile or an open menu, always without hover (touch), and stays in the tab order. UUID only in the
    number's tooltip and Settings.
  - Body: never scrolls; overflow is clipped with "+N more". A one-row tile has room for one summary
    line and no child icons.
  - Child icons (decision 189): the shell's `ctx.mountChildIcons`. A type's `childPreview(data)`
    makes them `list` rows (type icon 16, title, one line, 28px, 2px apart) or a `table` (header
    Title, Type, Changed: the child's `updatedAt`, local time today, else short date), as many as
    fit (7 rows, 6 under the header, the last "+N more" on overflow). Each row opens its child as
    its icon would (same accessible name, refusal, menu entry points, drag source and drop target).
- **Full**: one frame for every card, root included; the title bar is the shell's, `views.full`
  mounts in the body. Layout `cards` adds panel toggle and breadcrumb before the icon and the
  workspace menu after the toolbar; `classic` puts them in the top bar. The UUID line under the
  title (monospace, truncated, with Copy) shows only with `chrome.cardIdLine` (default off,
  decision 182); Copy card ID is in the card menu, the UUID in Settings.
- **Docked** (decisions 90, 93): the full frame beside the stage; one-row title bar (H2), toolbar
  Add, Share, card menu, Undock; no Zoom out; container children in the dock's grid (the stage's
  tracks, centred: one column at the default width; spans clamped to it, decision 211). The only
  full view mounted besides the focus.
- **Leaf** children (§2.4) render in the parent's full view and layout rows, not as tiles.
- `display.number: false` or `chrome.numbers: false` drops both `NumberBadge`s.
- Empty state (DS §3.8, §3.9): root "Welcome to ChloroFilOS. This workspace is empty." + Add card,
  Add note, Import workspace…; other containers "This nested card is empty." + Add card, Add note,
  Link to existing card… (while `link` is registered).
- Motion (decisions 120, 184, 205, 224, 225, 226, 292):
  - View transition: Open on a tile or icon, Zoom out (button, Escape, Alt+Up), a breadcrumb crumb,
    a navigation tree row, a quick-switcher pick and a hash change within the workspace (Back,
    Forward, a pasted URL), where `document.startViewTransition` exists and motion is allowed
    (`zoomTransition`, ends by `zoomEnds`). The element zoomed from (the tile or icon, else the
    stage frame; the stage frame on a zoom out) and the one zoomed to (the stage frame; on a zoom
    out the tile of the card left) share `view-transition-name: chlorofil-zoom`. Focus, history and
    announcements are as without it.
  - Time: a zoom in from a tile, at any depth, 320ms `cubic-bezier(0.2, 0, 0, 1)`; every other zoom
    220ms `cubic-bezier(0.16, 1, 0.3, 1)`; both times the motion scale (decision 292).
  - Shared element: one solid card morphing from one end's box, fill, edge and corners to the
    other's. The start is read from what paints the element zoomed from (the element, or while it
    paints nothing the child filling its box, as the Web Components shell's `<chlorofil-card>` host
    and its `<article>`): its background, `card` when it has none; its border as an inset ring; its
    corner radii. The end is the stage body: its background, no ring, the stage frame's corners
    where it sits flush in them. `--chlorofil-zoom-surface` (a fill) or `--chlorofil-zoom-edge` (a
    `box-shadow`) on an ancestor of an end overrides it.
  - Zoom in: ends on the whole stage body. The tile's image fills the growing card and fades out by
    20%; the stage's image, drawn unscaled from the card's top-left corner, fades in from 12% to 50%,
    so the card uncovers the new content as it grows.
  - Zoom out: the old image is gone in the first 5% of the time; the new one fades in from 50% to
    80%, so neither shows stretched to the other's box.
  - Title bar: the stage's (and in the React shell the `classic` top bar and navigation panel) is
    its own layer that swaps in one frame, at 30% on a zoom in, at once otherwise.
  - Same box at both ends (a card with no tile on the stage: a sibling or a card under another
    parent from the tree, the quick switcher, Back / Forward): slides instead, clipped to the box,
    in tree order (depth first, as the Cards tree lists them, `slideStep`). To a later
    card the old image leaves to the left and the new one enters from the right, to an earlier one
    the reverse, both at full opacity throughout.
  - Otherwise (and for every other focus change: `ctx.navigate`): a fresh stage body per focus, none
    on first render; zoom out from 104%, zoom in and jumps from 96%, opacity from 0, 220ms, no fill
    mode (`zoomMotion`, `zoomDirection`, `animate-zoom-in` / `-zoom-out` / `-fade-in`). Under
    `motion-reduce:` no view transition, a cross-fade.

### 1.1 Three-size contract

| Size | View | `ctx` (03-views) | Must show | Must not |
| --- | --- | --- | --- | --- |
| icon | `views.icon`? | `IconContext`: `meta` | icon, number, title | read data or summary |
| thumbnail | `views.thumbnail` | `ThumbnailContext`: `meta`, `summary`, `children`, `mountChildIcons`, `read` / `query` / `watch` | status, ≤ 3 metrics or text, child icons | read `data`, mount full, scroll |
| full | `views.full` | `FullContext<D>` | the app | — |

`IconContext` and `ThumbnailContext` have no `data` / `setData`.

## 2 Registry

### 2.1 Definition

`src/core/registry.ts`, framework-free; everything above `views` is pure.

```ts
type CardRef = { ref: CardId };                          // 01-model §1.1
type FnRef = { fn: string; args: JsonValue };            // §2.5
type Summary = Readonly<{
  text?: string;                                         // ≤ 140 chars
  status?: { label: string; tone: SummaryTone };         // neutral|info|success|warning|danger
  metrics?: { label: string; value: string | number; unit?: string }[]; // ≤ 3 shown
  progress?: number;                                     // 0..1
  facts?: Record<string, JsonValue>;                     // decision 148
  badge?: { value: string | number; tone?: SummaryTone }; // decision 161
  wakeAt?: string;                                       // ISO, decision 163
}>;
type CardMeta = { id: CardId; title: string; type: string; number: string; childCount: number;
  capabilities: CardCapabilities; locked: boolean; createdAt: string; createdBy: string;
  updatedAt: string; updatedBy: string };                // 01-model §1.2, decision 150
type ChildSummary = { meta: CardMeta; summary: Summary };
type SummaryEnv = {                                      // §3
  now: string;                                           // ISO date-time, decision 163
  refs?: ReadonlyMap<CardId, RefRead>;                   // reads "refs"; RefRead: 04-facts-query §4
  matches?: readonly ChildSummary[];                     // reads "query"
};
type IconRef = { name: string } | { svg: string };       // lucide kebab name | 24×24 SVG
type Lazy<T> = T | (() => Promise<T | { default: T }>);

interface CardTypeDef<D = unknown> {
  type: string;                                          // /^[a-z][a-z0-9-]{0,39}$/
  label: string;
  icon: IconRef;
  defaultData(): D;
  isValid(data: unknown): data is D;
  copyData?(data: D): D;                                 // default structural clone
  acceptsChildren: false | "any" | string[];
  defaultChildType?: string;                             // default "container"
  allowedParents?: string[];                             // placement: 01-model, decision 95
  maxChildren?: number;                                  // integer ≥ 1
  maxPerParent?: number;                                 // integer ≥ 1
  singleton?: true;
  defaultCapabilities?: Partial<CardCapabilities>;
  leaf?: true;                                           // §2.4
  archive?: true;                                        // decision 159
  locked?(data: D, summary: Summary): boolean;           // decision 158
  lockSubtree?: true;
  privatePaths?: { path: string; level: "editor" | "owner" }[]; // decision 165
  blobs?(data: D): BlobInfo[];                           // decision 164: blobs the card holds
  fromFile?(blob: BlobInfo, name: string): D;            // decision 164: made from an upload
  reads?: ("refs" | "query")[];                          // §3
  queryOf?(data: D): CardQuery;                          // with reads "query"; 04-facts-query §3.2
  summarize(data: D, children: readonly ChildSummary[], env: SummaryEnv): Summary;
  rollupFacts?: (string | { fact: string; op: "sum" | "min" | "max" })[]; // facts a container rolls up; default every number summed (decisions 277, 302)
  onWake?: string;                                       // action run when wakeAt passes, 07-commands §6.2
  provideContext?(data: D): JsonValue;
  readScope?: "subtree" | "parent" | { ancestor: string }; // decision 153
  fieldsFor?(data: D): Record<string, ObjectSchema>;     // §2.6
  childPreview?(data: D): "icons" | "list" | "table";    // §1, decision 189; default "icons"
  fields?: true;                                         // §2.6
  functions?: { allow?: string[]; deny?: string[] };     // §2.5
  suggestTitle?(ctx: { ancestors: PathEntry[]; siblings: CardMeta[]; data?: unknown }): string; // §6
  recommendedActions?(ctx: FullContext<D>): RecommendedAction[];
  actions?: Record<string, CardActionDef<D>>;            // 07-commands
  commands?: CommandEntries;                             // §2.7
  describe?(data: D): string;                            // ≤ 2KB UTF-8, 08-assistant
  controls?: Partial<Record<ControlAction, "hide" | "disable" | "never">>;
  display?: { number?: false; cardId?: false; recommendedActions?: false };
  thumbnailSize?: "compact" | "regular" | "wide";        // shorthand: 1×1, 1×2, 2×2 (decision 213)
  tileSpan?: { cols: number; rows: number;               // default tile span, 1–6 each; default 1×2
    bp?: Record<string, TileSpan> };                     // per breakpoint (decision 260)
  tileSpans?: { min?: TileSpan; max?: TileSpan; allowed?: TileSpan[] }; // what it can be sized to
  tileShape?: TileShape;                                 // default the first tileShapes, else rect (decision 257)
  tileShapes?: TileShape[];                              // the shapes it can take; default [tileShape]
  resizable?: boolean;                                   // default true: setTile may size it
  settingsRows?: SettingsRow[];                          // default all; [] = views.settings only
  messages?: { cannotHold?(child: CardTypeDef): string; invalidData?: string;
    cannotLiveIn?(parent: CardTypeDef): string };
  onDelete?(data: D, info: { id: CardId; type: string; title: string; path: PathEntry[] })
    : void | Promise<void>;
  iframe?: true;                                         // full ctx gets `app` (§5)
  assistant?: true;                                      // full ctx gets `assistant`
  views: { icon?: Lazy<CardView<IconContext>>; thumbnail: Lazy<CardView<ThumbnailContext>>;
    full: Lazy<CardView<FullContext<D>>>; settings?: Lazy<CardView<FullContext<D>>> };
}
type ControlAction = "add" | "rename" | "move" | "copy" | "settings" | "share" | "pin" | "delete"
  | "open" | "zoomOut" | "history" | "resize";
type SettingsRow = "uuid" | "type" | "number" | "homePath" | "childCount" | "links";
type RecommendedAction = { label: string; icon: IconRef; intent?: "primary" | "secondary" }
  & ({ onClick(ctx: FullContext): Refusal | undefined }
    | { tool: { name: string; args: JsonObject } });
```

Tile fields (decision 213): `tileSpan` is the tile's default span and wins over the shorthand
`thumbnailSize`, which maps `compact` 1×1, `regular` 1×2, `wide` 2×2. `tileSpans` bounds what the
tile resolves to and what `workspace.card.setTile` accepts (an `allowed` list snaps to its nearest
entry); `resizable: false` refuses `setTile` (`notResizable`). `TileShape` (decision 257) is
`"rect" | "circle" | "pill" | "hexagon"`. `tileShape` is the tile's default shape (default the
first of `tileShapes`, else `rect`); `tileShapes` are the shapes `setTile { shape }` accepts and
the Size submenu offers (it must hold `tileShape`; one shape = no Shape choice). `tileSpan.bp` keys
are breakpoint names (decision 260); an entry for a breakpoint the mount does not configure is
ignored. Invalid values fail registration.

`CardActionDef` and `cardAction()`: 07-commands. Core calls type functions only with valid data,
`privatePaths` removed and function references resolved.

### 2.2 Registration

- `registerCardType(def)` (`src/core/pluginApi.ts`) validates the fields above (`leaf` requires
  `acceptsChildren: false`; `reads: ["query"]` requires `queryOf`; a `rollupFacts` op differing
  from the op another registered type gives the same fact, decision 302; `load` only on a
  single-card action, decision 304), the two required views and `defaultData()`; a problem
  throws. It registers `actions` as tools; a schema outside the subset
  throws and removes the type. Returns an unregister function.
- `mountChlorofil` calls `registerTypesFor` → `registerBuiltInCardTypes` unless
  `builtInTypes: false`; unmount releases (mounts share one). `<chlorofil-workspace>` hosts
  register their own.
- In-realm definitions are first-party build-time modules only; third-party types use
  `iframeCardType` (§5.6). A type registered after mount renders at once; a removed one falls back
  to Unknown type.

### 2.3 Data lifecycle

- `!isValid(data)` → Invalid data: raw JSON read-only + Reset to default (confirm).
- Unregistered type → Unknown type `<type>`: data kept; rename, move, copy, delete allowed; Add
  disabled with the reason; parent-side placement rules only.
- Copying either keeps `data` untouched (`copyData` not called).
- `onDelete` (not pure): once per card of a permanently deleted subtree, children first, after the
  commit, every caller; never on trash, archive or restore; `path` root..parent. A throw is logged
  and announced (`strings.onDeleteFailed`); the delete stands. Undo restores data, not the entity.

### 2.4 Leaf types (decision 156)

A `leaf: true` type holds no children and renders inside its parent's full view and layout rows
(03-views), not as a grid tile or navigation-tree row. It stays a card for tools, audit, search,
references, deep links and focus. Comments, entries and line items are leaf types.

### 2.5 Function references (decision 160)

- `{ fn, args }` may appear anywhere in data, facts and filters.
- `registerFunction({ name, description, argsSchema, run(args, env: { now }): JsonValue })`: app
  registered, pure, sync.
- Resolved where read: data for `summarize`, `describe`, `locked`, `provideContext`,
  `childPreview`, `fieldsFor`, `queryOf`; fact values in rollups and queries; filter operands.
  Stored data keeps the reference; views evaluate through `ctx.evaluate(value)` (03-views §1.1).
- Policy: the type's `functions` and `setFunctionPolicy(workspaceId, { allow?, deny? })`; deny
  wins. Unregistered, denied, throwing or non-conforming → `null`, logged once.
- The workspace policy that applies is the mounted workspace's (`backend.workspaceId`); with more
  than one workspace (01-model §9), the one the shell shows: a switch re-evaluates summaries under
  its policy (decision 203).

### 2.6 Runtime fields (decision 166)

`fieldsFor(data)` gives a card a schema per child type (07-commands subset). A child type with
`fields: true` keeps values in `data.fields`, which `isValid` ignores; `workspace.card.create` and
`.setData` validate them against the parent's schema (`invalidData`), as do the shell's field
editors; a move does not. The shell renders a generic form and table columns from the schema
(03-views).

### 2.7 Type-defined commands and badges (decision 161)

```ts
type Read<T> = (data: unknown, s: Summary, card: { id: CardId; type: string }) => T;
type CommandEntry = {
  label?: string | Read<string>; icon?: IconRef | Read<IconRef>; from?: string;
  when?: Read<boolean>;
} & ({ action: string; args?: JsonObject }
    | { tool: { name: string; args: JsonObject | ((cardId: CardId) => JsonObject) } });
type CommandEntries = { menu?: CommandEntry[]; toolbar?: CommandEntry[]; palette?: CommandEntry[] };
```

- `action` is one of the type's actions (`cardId` filled; label defaults to its `title`). A `tool`
  entry's `args` may be a function of the id of the card the entry is shown for (decision 199).
  `commandEntryCall(card, entry)` resolves either form to the `ui` call.
- `when` hides the entry while it returns false (or throws). `icon` and `label` may be functions of
  the same arguments; the third is the shown card's id and type, so an entry can single out the
  root by comparing with `ROOT_ID` (decision 270). A `when`, `icon` or `label` that throws hides
  the entry.
- `from` names a card type: `when`, `icon` and `label` then read the data and summary of the first
  live card of that type in tree order (outside the bins, not a dock; `selectFirstOfType`), the
  third argument still the shown card. The entry is hidden while there is no such card and redrawn
  when that card changes, so an entry can show another card's state (a play button that turns to
  pause, decision 293).
- Entries run as caller `ui` with normal confirmation; one whose tool is not registered is hidden.
  The app adds entries with `registerCommands({ types?, ...CommandEntries })`. Placement: 05-shell.
- `Summary.badge` shows on the icon tile, thumbnail header and navigation-tree row.

### 2.8 Controls and messages

- No `controls` entry → decision 67: never usable is hidden, rejected for now is disabled with the
  reason. `"hide"` hides while `canCall` fails, `"disable"` disables, `"never"` always hides and
  also blocks drag, Alt-drop, Ctrl/Cmd+D (still `preventDefault`ed) and Alt+Shift+←/→. `controls`
  never enables what `canCall` rejects.
- `move` / `copy: "never"` refuse every caller `notMovable` / `notCopyable` (decision 95).
- `resize` (decision 331) acts on the card menu's Size; `never` also removes the tile's resize
  handle. A locked card's Size is disabled by default; `resize: "hide"` leaves it out while refused.
- `history` (decision 326) acts on the card menu's History and its palette entry. The
  click-to-rename title follows `rename` and Rename's refusals (05-shell §4.1).
- Permanent refusals (`notMovable`, `cannotLeave`, `childrenLocked`, `childrenKept`, `notCopyable`,
  `childrenClosed`, `acceptsNone`) hide the control. In Plus, `parentFull` by `maxPerParent` and
  `singletonExists` drop the type, a full `maxChildren` disables Plus; Duplicate, Restore and Move
  rows with those codes are disabled.
- `messages.cannotHold`: the parent's refusal text for add, move, copy, restore, params
  `{ parent, child }`; a restore to root uses root's type (decision 83). `invalidData`: create and
  setData. `cannotLiveIn`: `parentNotAllowed`.

### 2.9 Recommended actions

Shell-rendered for every type unless `display.recommendedActions: false`; full view, at most 3.
Empty card that accepts children: centred under the empty-state copy. Otherwise a strip at the top
with dismiss (`strings.dismissSuggestions`, `ui.actions.dismiss`, per card in
`ui.dismissedActions`). A refusal or failed tool shows in a polite live line under the buttons.

## 3 Summaries

- `summarize` is pure, sync, JSON; `selectSummary` caches it per node object. A parent sees child
  summaries, never child data. Never derived from `privatePaths`.
- `summarize(data, children, env: SummaryEnv)`; `env.now`: evaluation time; a summary with
  `wakeAt` is recomputed then, and a type's `onWake` action runs (decision 163).
- `reads: ["refs"]`: `env.refs` maps every card referenced from data and facts to its `RefRead`;
  invalidated when one changes (decision 152). Without it `env.refs` is absent.
- `reads: ["query"]`: `env.matches` holds `queryOf(data)`'s matches within `readScope`;
  invalidated when they change (decision 155).

## 4 Built-in types

Domain-free (decision 110), framework-free DOM views (decision 220), opt-out with
`builtInTypes: false` (then registered by the app from the exports `containerType` … `fileType`;
`dockType` too where the app docks: without it docking is refused `unknownType`, decision 323).
Views take shell wording per definition object.

| Type | data | Children | Summary | Full view |
| --- | --- | --- | --- | --- |
| `container` | `{ fieldsFor?, layout?, layoutOptions?, preview? }` | `"any"` | `text` "N cards"; number facts summed | child layout (`grid` unless `layout`, one of 03-views §3.1 with `icons` the stage of icon cells, decision 209; picker in its Settings view) + recommended actions; thumbnail: child icons, or `preview` `list` / `table` (decision 189; "Tile preview" in its Settings view) |
| `note` | `{ text }`: a string, or rich text `(string \| { ref })[]` (decision 168), ≤ 100 000 chars | none | `text` first 140 chars (a token as `@card`) | `textarea` (tokens as `[[<card id>]]`), `setData` per input (decision 71), the rich text with inline tiles under it; Escape focuses the note container |
| `link` | `{ target: CardRef }` | none | status "Link"; one fact, `link.target` (04-facts-query §6, decision 295) | target summary + Open (04-facts-query §6) |
| `app` | `AppCardData` | none | app `summary`, else host / "Inline app" / "No app yet" | MCP Apps host (§5) |
| `assistant` | `{ messages, transcript }` ≤ 64KB, file parts via `blobs(data)` | none | last text; metric "Questions" | conversation (08-assistant) |
| `templates` | `{ scopes? }` (decision 303), plus the `container` fields | `"any"` | "N templates", no facts | as `container` |
| `query` | `{ types, where, sort, group, layout, columns }` | none | filters in words; `badge` live count; no facts | filter editor + matches in the layout |
| `trash` | `{ retentionDays, layout?, layoutOptions? }` retention 1–365, default 30 | bin | "N items", no facts; tile adds `trashNextPurge` | items (or the shell layout of them, picker in its Settings view), Restore, Delete permanently, Empty, retention |
| `activity` | `{}` | none | "Recent changes", no facts; tile: count and newest change from `ctx.activity` | newest 50 changes from `ctx.activity`: what, when, who, card links, Undo |
| `shortcuts` | `{}` | none | "N shortcuts", no facts; tile: count, rows with distinct chords, "+N more" | single-key shortcuts checkbox from `ctx.singleKeys`, then every group of the shortcut rows (05-shell §5.4) |
| `approvals` | `{}` | none | none; tile: "Tool approvals" | grouped list (Host policy, This session, Always) from `ctx.approvals`, with Revoke on session and always rows (decision 265), then the permission table (decision 273, 05-shell §5.6) |
| `debug` | `{}` | none | "N debug modes", no facts; tile: count, each mode's label | a checkbox per debug mode from `ctx.debug` with what it draws, then the command runner (05-shell §5.5) |
| `dock` | `{ position: "side" \| "bottom", layoutOptions? }` | `link` only | none (hidden) | its link children in the `tabs` layout (03-views §3.1) |
| `file` | `{ blob: BlobInfo; name }` | leaf | "name · size"; facts `{ mime, size }` | image preview, Download, Replace |

- `trash` (decisions 75, 159): at most one per workspace (`trashExists`), the root's bin (01-model
  §4); an ordinary card the user places (suggested under the root), renamable and movable; Plus
  offers it only while none exists. Never trashed or archived, Add `"never"`.
  Delete refused while non-empty (`trashNotEmpty`); once empty it confirms and is not logged.
  Action `card.trash.setRetention`. Focusing a card in it focuses the trash with the item
  highlighted. Its Settings view picks the full view's layout (decision 188): "Items" (its own
  list, default) or a shell layout of the items (03-views §3); then Restore and Delete permanently
  are on each item's card menu, and each item's origin, deletion and removal dates show in the
  layout (decision 198: List line, Grid caption, Table columns; 05-shell §4.6).
- `dock` (decision 246): system-managed, one per slot (`position`), a child of the root;
  core creates it on the first dock into its slot and deletes it once empty. Hidden: never in the
  tree, panel, layouts, search, queries, pickers, Plus, export or the root's "N cards"; never
  the stage, docked itself, renamed, moved, copied, trashed or archived; layout fixed to `tabs`
  (`layoutFixed`). Children are `link` cards only, at most one per target; `layoutOptions.active`
  names the active link. Dropped by import (no dock after import). Docking rules: 05-shell §1.4.
- `activity`, `shortcuts`, `approvals`, `debug`: singletons, no children,
  `{ canMoveOut: false, canCopy: false }`. A workspace menu item focuses each, creating it under
  the root first when none is live. Their views read the shell, not their data (`ctx` fields:
  03-views §1):
  - `activity` (decision 187): never in Plus nor the query type picker; menu "Activity"
    (`ui.activity.open`); its views read the feed `ctx.activity` (05-shell §5.2).
  - `shortcuts` (decision 204): never in Plus nor the query type picker; menu "Keyboard shortcuts",
    also `?` and Ctrl/Cmd+/ (`ui.shortcuts.open`); its views read the shell's shortcut rows
    (`shortcutSections`, the single source) and its full view the device switch `ctx.singleKeys`
    (05-shell §5.4).
  - `approvals` (decision 265): never in Plus nor the query type picker; menu "Tool approvals"
    (`ui.approvals.open`); the full view reads, grants and revokes pre-approvals and reads the
    permission matrix through `ctx.approvals` (`ui.toolApprovals.list` / `.set`,
    `ui.toolPermissions.list`).
  - `debug` (decision 216): never in Plus nor the query type picker; menu "Debug"
    (`ui.debug.open`); the full view reads the device's debug modes `ctx.debug` (05-shell §5.5).
- `templates` (decision 100): singleton directly under the root,
  `{ canMoveOut: false, canCopy: false }`, never in Plus; workspace menu "Templates"
  focuses or creates it. Its children are offered as "New from template ▸ `<title>`"
  (`workspace.template.use`, copy rules apply). Search, switcher and Markdown export skip its subtree.
  - Scope (decision 303): `data.scopes[<template id>]` =
    `TemplateScope { under?: CardId[]; parentTypes?: string[] }`, set by
    `workspace.template.setScope`. `under` offers it only inside those cards (the card itself or any
    descendant), `parentTypes` only into a parent of those types; with both, both hold.
  - Out of scope, `workspace.template.use` refuses `templateOutOfScope`, so Plus and the palette do
    not offer it there; `workspace.template.list { parentId }` lists only the templates usable
    there. A scope whose `under` cards are all gone offers the template nowhere until it is changed.
    A copy carries no scope.
- `assistant` (decision 89): any number, scoped to its parent's subtree; `copyData` drops
  `auditId`s; `card.assistant.record` (caller `ui`, `audited: false`); lazy chunks.
- `query` ("Filtered view", decisions 141, 155): `readScope: "parent"`, `reads: ["query"]`;
  wording `strings.query*`.
- `file` (decision 164): `leaf: true`; offered (Plus, `workspace.card.create`) only while the
  backend advertises L5 Blobs, never with the local adapter; `BlobInfo` `{ id, mime, size }` and
  `limits.maxBlobBytes`: 06-persistence-sync §10. `blobs` its blob, `fromFile` `{ blob, name }`:
  Plus runs `ui.file.add` (pick, upload, create; 07-commands §5.3); `workspace.card.create`
  refuses it `blobsUnavailable` without L5 and without `data`. Its full view is also its Settings
  view (a leaf never reaches the stage); Replace uploads through `ctx.blobs` and `setData`
  (the old blob is deleted once orphaned, 06-persistence-sync §10, decision 200); without a blob
  store it shows the file unavailable. Its card menu has Download, a `menu` entry bound to
  `ui.file.download { cardId }` (decision 199), shown while the card holds a file and the tool
  is registered (a backend).

## 5 Iframe app card

The full view is an MCP Apps host (SEP-1865, spec 2026-01-26,
<https://github.com/modelcontextprotocol/ext-apps>; payload shapes follow it).
Used by the built-in `app` and by every third-party type (§5.6).

### 5.1 Data

```ts
interface AppSource { src?: string; html?: string;      // https URL | inline ≤ 256KB; at most one
  connectDomains: string[]; resourceDomains: string[] }
interface AppStateData { state?: JsonValue; summary?: Summary } // state ≤ 64KB
type AppCardData = AppSource & AppStateData;
```

A new `app` is "not set up" and shows an "Add app…" URL field; Settings sets URL or pasted
document and domains (`card.app.setSource`). `html` from `assistant` / `external` callers needs
flag `assistant.htmlApps`, else `notExposed` (create, actions, import).

### 5.2 Protocol

JSON-RPC 2.0 over `postMessage`.

| Method | Meaning |
| --- | --- |
| `ui/initialize` → | reply `hostContext`; 5s timeout → "App not responding" + Reload |
| `ui/notifications/initialized` → | ready; queued tool calls are sent |
| ← `tool-input` / `tool-result` | another caller ran this card's tool (`{ arguments }`, no `cardId`) |
| ← `tool-input-partial` / `tool-cancelled` | confirmation opened; declined or refused (`{ reason }`) |
| ← `host-context-changed` | theme, size (held 150ms), locale, `readOnly` |
| ← `ui/resource-teardown` | at unmount, unawaited |
| `size-changed` → | ignored |
| `tools/call` → | own card's tools (§5.4) |
| ← `tools/list`, `tools/call` | the app's own tools, flag `iframe.appTools` (§5.4); also a §5.6 type's declared tools |
| `notifications/tools/list_changed` → | the host lists the app's tools again (§5.4) |
| `resources/read` → | `chlorofil://card/{ownId}`, `/summary`, `/path` |
| `ui/open-link` → | new tab after a URL confirmation |
| `ui/message`, `ui/update-model-context` → | untrusted input to the docked assistant whose scope holds the card, else `{ isError: true }`; `content` / `structuredContent` ≤ 2 000 chars each; messages queue (newest 5), context replaces; no turn starts |
| `ui/request-display-mode` → | `inline` only |
| `chlorofil/notify` `{ level, text }` → | toast about the card (`ui.notify`) |
| `chlorofil/notifications/key` → | key relay (§5.5) |

`hostContext`: `theme`; `styles.variables` (theme tokens resolved to MCP Apps names);
`displayMode: "inline"`; `containerDimensions`; `locale`; `timeZone`; `readOnly`. Calls before
`initialized` queue; a reload drops them.

### 5.3 Sandbox and CSP

- `sandboxOrigin` set: proxy frame there (`allow-scripts allow-same-origin`), app in an inner
  frame. The proxy page is `<sandboxOrigin>/sandbox-proxy.html`, the app serving
  `@chlorofil-os/core/sandbox-proxy.html` (decision 175). Unset: one opaque-origin frame
  (`allow-scripts`), `srcdoc` or `src`. No `allow-popups`, `-top-navigation`, `-modals`, `-forms`;
  never `allow-same-origin` on shell-origin content.
- Inline CSP: `default-src 'none'`; `script-src` / `style-src 'unsafe-inline'` + resource domains;
  `img-src data:` + resource; `font-src`, `media-src` resource; `connect-src` connect domains;
  `frame-src 'none'`; `base-uri 'none'`. Exact `https://` origins, no wildcards.
- A message counts only if `event.source` is a mounted app frame, which selects the card;
  `event.origin` must be `sandboxOrigin` when set. `_meta.ui.permissions` refused.

### 5.4 Tools and scope

- Iframe types: `getState`, `setState { state, summary? }`; `app` adds `setSource` (destructive,
  not callable by the frame).
- Caller `iframe:<cardId>`: only `card.<type>.*` on its own card, own resources, and
  `workspace.notify`, `.notify.batch`, `.notify.cancel`, `workspace.people.list` (decisions 111,
  306). No reads of other cards (decision 142).
- App-exposed tools (flag `iframe.appTools`, decision 179): an app that declares
  `appCapabilities.tools` in `ui/initialize` is asked `tools/list` once it is initialized and again
  on its `notifications/tools/list_changed`; the first 20 tools (names `[A-Za-z0-9_-]`, ≤ 40) are
  registered as `card.<type>.<tool>` while mounted (`listChanged`), run as `tools/call` in the app,
  collisions dropped, `destructiveHint: true`, the app's annotations ignored, each description
  wrapped as untrusted data of the card (08-assistant §6).

### 5.5 Sizes, keys, limits

- Thumbnail: `summary` + source host, no iframe. Icon: default.
- Key relay `{ key, code, ctrlKey, metaKey, altKey, shiftKey }` for Escape, Ctrl/Cmd+K,
  Ctrl/Cmd+\\, Ctrl/Cmd+Z (not `defaultPrevented`, not editable) is dispatched on the frame element
  as an untrusted `keydown`.
- 2px `--ring` around the frame while it has focus (window blur with the frame active, cleared on
  `focusin` / window `focus`).
- One app iframe per stage, focused full view only; torn down on zoom-out.

### 5.6 Third-party card types

```ts
interface IframeCardManifest { type: string; label: string; icon: IconRef; source: AppSource;
  tools?: Record<string, { title: string; description: string; inputSchema: ObjectSchema }> }
function iframeCardType(manifest: IframeCardManifest): CardTypeDef<AppStateData>;
```

No third-party code runs in the shell's realm. Summaries are the app's last `setState` summary.
`tools` register as `card.<type>.<name>` while mounted (`destructiveHint: true`), run as
`tools/call`; an app error is `actionFailed`.

## 6 Auto-naming

- On add: `suggestTitle({ ancestors, siblings, data? })` (`data` the new card's, not yet checked),
  `autoTitle = true`; `ctx.addChild`'s `title` overrides; default `"New <label>"`.
- Built-ins: `container` `"<parent title> <k>"` (`"Card <k>"` under root); `note` `"Note <k>"`;
  `app` `"App <k>"`; `assistant` `"<parent title> assistant <k>"` (`"Assistant <k>"` under root);
  `link` target title; `file` file name; `trash` "Trash"; `templates` "Templates"; `activity`
  "Activity"; `shortcuts` "Keyboard shortcuts".
- k = same-type siblings + 1, raised past numbers siblings' titles use; never renumbered.
- Move and copy (top card) recompute while `autoTitle`; a rename clears it.

## 7 Domain types are app-defined

Domain types are the application's (decisions 74, 110, 147): requirements in
[app-requirements.md](../app-requirements.md).
