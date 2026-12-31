# ChloroFilOS plugin API

The public contract a card type is written against. Entry: `src/core/pluginApi.ts`
(`@/core/pluginApi`); the normative text is [02-card-types](../specs/spec/02-card-types.md),
[03-views](../specs/spec/03-views.md) §1–§3, [04-facts-query](../specs/spec/04-facts-query.md),
[05-shell §8](../specs/spec/05-shell.md), [07-commands](../specs/spec/07-commands.md) §2, §6 and
[09-architecture §6](../specs/spec/09-architecture.md). Core is framework-free: a type is plain data
and pure functions plus DOM-level views, written in any framework through its adapter
([03-views §2](../specs/spec/03-views.md)) or in none.

## Trust model

Spec: [02-card-types §5.6](../specs/spec/02-card-types.md).

| Who | How it registers | Where its code runs |
| --- | --- | --- |
| First-party (built into the app) | `registerCardType(def)` before `mountChlorofil` | the shell's realm |
| Third-party | `registerCardType(iframeCardType(manifest))`; the manifest is data | only in a sandboxed iframe |

`registerCardType` checks every definition (key, label, icon, `acceptsChildren`, the placement
fields below, the pure functions, `views.thumbnail` and `views.full`, `defaultData()` valid JSON
for the type) and throws on a problem. It cannot tell first-party from third-party code: loading
third-party JavaScript into the shell's realm is the integrating app's decision and is not
supported. A card whose type is not registered (plugin removed, not loaded yet) renders as
**Unknown type** with its data kept, and renders normally again once the type is registered.

## In-realm type (`CardTypeDef`)

Everything above `views` is pure:

- `defaultData`, `isValid`, `summarize(data, children, env)` (cached per node, JSON; below),
  `describe`, `provideContext`, `fieldsFor`, `commands`, `blobs` and `fromFile` (files, below)
- `suggestTitle({ ancestors, siblings, data? })` (`data` the new card's, unchecked)
- `actions`: `cardAction({ title, description, inputSchema, annotations, run(data, args, loaded?) →
  { data, result } })`, or `batchAction` below, registered as `card.<type>.<name>` tools, schemas in
  the [07-commands §10](../specs/spec/07-commands.md) subset; an optional async
  `load(data, args, { cardId, signal })` fetches from the application's API before `run` (decision
  304)
- `rollupFacts`: fact names summed, or `{ fact, op: "min" | "max" }` (decision 302; core
  `rollUpFacts(children)` for an own `summarize`)

Views are `CardView<C>` objects: `mount(container, ctx) → { update(ctx), unmount() }`, with `ctx`
per size:

- Every size (`BaseContext`) — `id`, `workspaceId` (the card's workspace, decision 299), `meta`,
  `theme`, `signal`, `navigate`, `zoomOut`, `reportError`, `notify({ level, text, action?, sticky? })`
  (`ui.notify` about this card, a toast in the shell; the notice id or a `Refusal`), and
  `call(tool, args?)` (below).
- `IconContext` — nothing more (the reference shell draws icons itself from `icon`).
- `ThumbnailContext` — `summary`, `children`, `mountChildIcons`, `callAction`, `renderTile`,
  `mountIcon`, the reads `read` / `query` / `watch` / `resolve` and `evaluate` (below); never `data`.
- `FullContext<D>` — `data`, `setData`, `callAction`, `addChild` (`{ title, rename }`: `rename`
  puts the new child's title in edit mode, as Plus does), `beginRename`, `mountChildGrid`,
  `mountLayout`, `mountFields` (below), `renderTile`, `mountIcon` (the shell draws an `IconRef` at a
  px size), `path`, `summary`, `children`, `readOnly` (viewer role,
  [06-persistence-sync §9](../specs/spec/06-persistence-sync.md); always false without an L4
  backend), `app` (iframe types only), `bin` (bin cards only, below), `blobs` (with a backend,
  below), `confirm`, `pick`, `holdPage` (below), and the reads.

### Backend provisions: `ctx.call`

Spec: [03-views §1.4](../specs/spec/03-views.md).

`ctx.call(tool, args?)` reaches the backend's provisions, as caller `card:<id>`, and resolves to the
tool's `structuredContent` (null when none) or a `Refusal`:

- `workspace.notify { recipients: { principals?: id[], workspace?: true }, kind, level, text,
  cardId?, action?, deliverAt?, key? }` — now, or at `deliverAt` (RFC 3339) with no client open;
  the same `key` replaces a pending one. Result `{ status: "delivered" | "scheduled", id?, key?,
  deliverAt?, replaced?, recipients }`. To the whole workspace it asks the user first.
- `workspace.notify.batch { items }` — 1–500 such notifications in one request; result `{ results,
  failed }`, one `{ receipt }` or `{ problem }` per item in order.
- `workspace.notify.cancel { key }` — destructive, so the user confirms; only this card's pending
  notification; `notFound` when none is pending.
- `workspace.people.list { cardId? }` — `{ items: { id, name, avatarUrl? }[] }` of the people who
  can read the card (`id` is what `recipients.principals` takes); `{ items: [] }` without a
  backend.

`cardId` defaults to the card; another card is `outsideScope`, any other tool `notExposed`;
without a backend offering notifications the notify tools are `refused` (`params.problem`
`urn:chlorofil:problem:not-implemented`). Kinds are the app's (`reminder`, `assignment`, …:
dotted lower-case words). An iframe app gets the same four through `tools/list` / `tools/call`.

```ts
const due = await ctx.call("workspace.notify", {
  recipients: { principals: [assigneeId] },
  kind: "reminder",
  level: "info",
  text: `Due: ${ctx.meta.title}`,
  deliverAt: dueAt,
  key: `due:${ctx.id}`,
});
```

### Reads

Spec: [04-facts-query §3](../specs/spec/04-facts-query.md).

Other cards' `meta` (with the stamps `createdAt`, `createdBy`, `updatedAt`, `updatedBy`),
`summary` (with `facts`) and `location` (root..parent titles) inside the card's **read scope**,
never their `data`: its own subtree, its parent's with `readScope: "parent"` (a board or report
placed beside the cards it reads), or the nearest ancestor's of a type with
`readScope: { ancestor: "project" }` (none: its own). Synchronous selectors, not registry calls:

- `ctx.read(cardId)` — `{ meta, summary, location }`, or `notFound`, `outsideScope`,
  `alreadyInTrash` / `alreadyArchived` (a card in a bin). A card outside the scope that this card
  references (`{ ref }` in its data or facts) is read when the user holds a grant on it (always
  without an L4 backend), else `outsideScope`.
- `ctx.query({ types?, ids?, under?, refersTo?, where?, sort?, group?, limit?, offset? })` —
  `{ items, total, groups? }`, never the scope root or the card itself; the same object while
  nothing in it changed.
  - `where` (≤ 10, all must hold): `{ fact } | { meta }` with `op` `eq` / `ne` / `in` (deep JSON
    equality, `{ ref }` by id), `exists` (`value` false: missing), `lt` / `lte` / `gt` / `gte` (two
    numbers or two strings: ISO dates compare as strings); a missing field matches only `ne` and
    `exists: false`; a `value` may be `{ fn, args }`.
  - `sort`: ≤ 3 `{ fact } | { meta }` with `dir`; missing values last; ties, or no `sort`, in
    outline order.
  - `group`: `groups: { value, items }[]`, missing values the last, `null` group.
  - `refersTo`: backlinks, the cards whose data or facts reference that card.
  - `limit` 1–500, default 100; `offset` (default 0) skips that many matches, `total` stays uncut.
  - Meta fields: `id`, `type`, `title`, `number`, `parentId` and the four stamps.
- `ctx.watch(query, listener)` — calls `listener` with the new result after each change of it;
  returns the unsubscribe (also run at unmount). React: `useCardQuery(ctx, query)` from the React
  adapter.
- `ctx.resolve({ ref })` — a `RefRead`: `{ state: "ok", card }`, `{ state: "inBin", cardId, bin }`
  (the target or an ancestor is in the trash or an archive; `bin` the trash card or the archive
  owner), `{ state: "missing", cardId }` (purged or never in this workspace),
  `{ state: "noAccess", cardId }` (no grant, L4); grants apply, the read scope does not. References
  follow moves and re-link on restore; a copy re-points references into the copied subtree.
  `selectBacklinks(tree, id)` is the unscoped selector.
- `ctx.evaluate(value)` — `value` with its function references evaluated under the type's policy.

```ts
const OPEN = {
  types: ["task"],
  where: [{ fact: "task.status", op: "in", value: ["open", "blocked"] }],
  sort: [{ fact: "task.due" }, { meta: "updatedAt", dir: "desc" }],
} as const;
function OpenTasks({ ctx }: { ctx: ThumbnailContext }) {
  const result = useCardQuery(ctx, OPEN);
  return <p>{isRefusal(result) ? "" : `${result.total} open`}</p>;
}
```

### Facts and summaries

Spec: [04-facts-query §1, §7](../specs/spec/04-facts-query.md).

- `Summary.facts` holds any JSON per key, `{ ref: CardId }` included. The built-in `container` sums
  number facts and passes nothing else; a type aggregates other values itself.
- `summarize(data, children, env)` gets `env: { now, refs?, matches? }`: `now` (ISO) the evaluation
  time; with `reads: ["refs"]`, `refs` maps every card referenced from its data to its `RefRead`,
  and the summary is recomputed when one of them changes; with `reads: ["query"]` and
  `queryOf(data)`, `matches` holds that query's matches in the read scope. Same data, children, refs
  and `now` give the same summary.
- A summary may set `wakeAt` (ISO): every loaded client recomputes it at the first tick at or after
  that time, and a type with `onWake: "<action>"` has `card.<type>.<action>` called with
  `{ cardId, now }` (caller `ui`, audited) once per `wakeAt` value per client; the action must be
  idempotent for that value.

### Function references

Spec: [02-card-types §2.5](../specs/spec/02-card-types.md).

A value `{ fn: "<name>", args }` anywhere in data, facts or filters names a function the app
registered with `registerFunction({ name, description, argsSchema, run(args, { now }) })` (pure,
sync). It is evaluated where read (the data `summarize`, `describe` and `provideContext` get, facts
in rollups and queries, filter operands once per query run); stored data keeps the reference. A
type's `functions: { allow?, deny? }` and `setFunctionPolicy(workspaceId, { allow?, deny? })` (the
mounted workspace's; with more than one workspace, the shown one's) restrict names, deny winning.
An unregistered, denied, throwing or non-conforming call evaluates to `null`, logged once.

```ts
registerFunction({
  name: "daysUntil",
  description: "Whole days from now until `date`.",
  argsSchema: { type: "object", properties: { date: { type: "string" } }, required: ["date"] },
  run: (args, { now }) => {
    const { date } = args as { date: string };
    return Math.ceil((Date.parse(date) - Date.parse(now)) / 864e5);
  },
});
```

### Queries from other callers

The assistant and other registry callers use `workspace.card.query` (same fields, `cardId` for
`under`, scoped to the caller; `{ items, total, groups? }`). Iframe apps get no reads.

### Card meta

Every card carries `createdAt` / `createdBy` (set when it is created or copied) and `updatedAt` /
`updatedBy` (every change of its own record: title, data, capabilities, place, trash), stamped by
the tool from its clock and the session's principal (`"local"` without identity); a backend assigns
them on the wire.

### Icons

Icons are `IconRef`: `{ name }` is any lucide icon in kebab-case, `{ svg }` inline markup.

### Layouts

Spec: [03-views §3](../specs/spec/03-views.md).

`ctx.mountLayout(el, { source, layout, options? })` renders a set of cards into `el`, shell-owned.
React: `useLayoutMount(ctx, spec)`. `mountChildGrid(el)` is
`mountLayout(el, { source: "children", layout: "grid" })`.

- `source`: `"children"` or a `CardQuery` run in the card's read scope (without the card).
- `layout`: `grid` (thumbnail tiles), `icons` (every card as an icon cell, auto-fill columns),
  `list` (rows: icon, title, summary line), `table` (a row per card, a column per field; a header
  sorts), `tabs` (a tab per card, the active one's full view below), `board` (a lane per value of
  `options.by`, cards without one in "None"), `calendar` (a month, each card on the day of
  `options.date`), `timeline` (a bar from `options.start` to `options.end`) or `canvas` (tiles at
  cells of their own, below). Fields are `{ fact }`, `{ meta }` or `{ field }` (runtime fields,
  children only).
- `options`: `sort`, `group` (grid, icons, list, table), `columns: { ref, label?, edit? }[]` (`edit`
  names the item type's action a cell edit calls with `{ value }`), `lanes`, `dropAction` (board and
  calendar: the item type's action a drop calls with `{ value }`: the lane value or the ISO date; a
  refusal leaves the card and posts a notice).

The built-in `container` and `trash` keep their layout in `data.layout` / `data.layoutOptions`,
picked in their Settings view (trash unset: its own item list). The `query` type keeps `sort`,
`group`, `layout` and `columns` beside its filters, and its icon badge is the live match count.

### Tile spans

Spec: [02-card-types §1, §2.1](../specs/spec/02-card-types.md),
[03-views §3.1](../specs/spec/03-views.md), [05-shell §1.6](../specs/spec/05-shell.md).

A grid tile spans `cols` columns × `rows` row units (1–6 each):

- **Type:** `tileSpan: { cols, rows }` is the default span (default 1×2 = 288×320; the shorthand
  `thumbnailSize` maps `compact` 1×1, `regular` 1×2, `wide` 2×2),
  `tileSpans: { min?, max?, allowed? }` its bounds; `resizable: false` opts out of resizing.
- **Grid options:** `packing` (`ordered` | `dense`), `fit` (`row`, the default: tiles narrowed to
  their row's free columns at the row's height, so none wraps; `none`: plain row flow),
  `column` / `row` / `gap` px, `maxCols` / `maxRows`, `spans: "off"` (uniform 1×2 tiles) and
  `childSpans` (`{ [cardId]: { cols, rows } }`).
- **Card:** `workspace.card.setTile { cardId, cols?, rows? }` sets a card's span (both omitted:
  reset), on the card (`CardNode.tile`) or in the parent's `childSpans` per the mount option
  `tiles.storage`; audited, undoable, in the assistant's tools.
- **Resolved span:** the card's `tile` → the parent's `childSpans` entry → the type's `tileSpan` →
  1×2, clamped by `tileSpans`, the container's and the mount's maxima, then fitted to the grid's
  columns.

The mount option `tiles` with its defaults and two app configurations:
[Configure tile grids](getting-started.md#configure-tile-grids).

```ts
registerCardType({
  ...chartType,
  tileSpan: { cols: 2, rows: 2 },
  tileSpans: { min: { cols: 2, rows: 2 }, max: { cols: 3, rows: 3 } },
});
await mount.commands?.callTool("workspace.card.setTile", { cardId, cols: 3, rows: 2 }, "ui");
```

A container in the `canvas` layout (decisions 254–256, [05-shell §1.7](../specs/spec/05-shell.md))
places each child tile at a cell of its own: `layoutOptions.positions: { [cardId]: { x, y, z? } }`
(grid cells, 0–999), overlapping tiles stacked by `z`, children without an entry auto-placed.
`workspace.card.setPosition { cardId, x?, y? }` stores a cell (both omitted: auto-place) and brings
the tile to the front; the shells' move handle and its arrow keys call it.

```ts
await mount.commands?.callTool("workspace.card.setPosition", { cardId, x: 4, y: 1 }, "ui");
```

### Leaf types

Spec: [02-card-types §2.4](../specs/spec/02-card-types.md).

`leaf: true` (with `acceptsChildren: false`) holds no children and renders inside its parent's view
and layout rows (its thumbnail view embedded in the row), never as a grid tile, a navigation-tree
row, the stage card or the dock. It stays a card for tools, audit, search and references:
`workspace.nav.focus` on it focuses its parent and answers `{ id, reveal }`, and the shell scrolls
to its row and focuses it.

### Selection and batch

Spec: [03-views §3.3](../specs/spec/03-views.md), [07-commands §5.2, §6.2](../specs/spec/07-commands.md).

The shell keeps a selection of siblings (`ui.selection.set { cardIds, mode? }`,
`ui.selection.clear`; Ctrl/Cmd-click, Shift-click, Space, Shift+Arrow in the panel's Cards tree and
layout rows; Escape clears). `workspace.card.move`, `.copy`, `.delete`, `.trash` and `.restore` take
`cardId` or `cardIds` (1–500): all or none, the first refusal names its card, one audit entry, one
undo step. A batch action runs over many cards of its type:

```ts
bump: batchAction({
  title: "Bump points",
  description: "Adds one point to every card.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  annotations: MUTATING,
  batch: true,
  run: (items: readonly { id: string; data: Task }[]) => ({
    data: Object.fromEntries(items.map((i) => [i.id, { ...i.data, points: i.data.points + 1 }])),
    create: [], // { parentId, type, title?, data? } cards to add, each checked like a create
    result: items.length,
  }),
}),
```

registered as `card.<type>.bump` with `cardIds`; the bulk bar and the bulk menu (the card menu on
a card of a multi-selection) offer it when every selected card is of the type.

### Type commands and badges

Spec: [02-card-types §2.7](../specs/spec/02-card-types.md), [05-shell §4.11](../specs/spec/05-shell.md).

A type declares `commands: { menu?, toolbar?, palette? }`; `registerCommands({ types?, menu?,
toolbar?, palette? })` adds the app's. Each entry is one of:

- `{ label?, icon?, when?(data, summary, { id, type }), action, args? }`: one of the type's actions,
  `cardId` filled; the label defaults to its title.
- `{ …, tool: { name, args } }`: `args` is an object or `(cardId) => object` to bind the card the
  entry is shown for, e.g.
  `{ tool: { name: "ui.file.download", args: (cardId) => ({ cardId }) } }`.

`icon` and `label` may be functions of `(data, summary, { id, type })` like `when`; `from: "<type>"`
makes the three read the first live card of that type instead (the entry hidden while there is
none), e.g. a container toolbar entry
`{ from: "player", icon: (d) => ({ name: d.playing ? "pause" : "play" }), tool: … }`
(decision 293). `commandEntryCall(card, entry)` gives the `ui` call an entry makes.

The card menu shows entries as group 5, the toolbar the first 3 on the stage and the first on a tile
(the rest in the menu), the palette for the focused card. Each is disabled with its `canCall`
reason, and hidden while its tool is not registered.

`Summary.badge: { value, tone? }` shows icon-size on the icon tile, the thumbnail header, panel rows
and switcher options.

### Runtime fields

Spec: [02-card-types §2.6](../specs/spec/02-card-types.md), [03-views §3.4](../specs/spec/03-views.md).

A parent type's `fieldsFor(data)` returns an object schema per child type (primitive properties of
the subset; the built-in `container` reads them from `data.fieldsFor`); a child type with
`fields: true` keeps the values in `data.fields`, which its `isValid` never sees. Create and
`setData` refuse a value outside the schema (`invalidData`). The shell offers a form in the Settings
dialog and `ctx.mountFields(el)` (only on a card a schema applies to), and table columns
`{ field: name }` (by default every field).

### Embeds and mentions

Spec: [03-views §1.6](../specs/spec/03-views.md).

Rich text holds reference tokens `{ ref }`; `ctx.renderTile(el, cardId)` renders the target's live
icon and title inline (activating it navigates there), or its state (`inBin`, `missing`,
`noAccess`). The built-in `note` keeps `text` as a string or a list of strings and tokens, edited as
`[[<card id>]]`.

### Shell prompts, page holds and tooltips

Spec: [03-views §1.7](../specs/spec/03-views.md), [05-shell §1.5, §6.4](../specs/spec/05-shell.md).

- **Confirm** (full views), instead of `confirm()`:
  `await ctx.confirm({ title, message?, confirmLabel?, cancelLabel?, destructive? })`, the shell's
  themed dialog; `true` only on confirm, `false` without a shell and at unmount.
- **Pick** (full views), instead of `<select>`: `await ctx.pick(anchorEl, { items: [{ value, label,
  description?, disabled? }], selected?, label? })`, the shell's menu under `anchorEl`; `null` on
  Escape, without a shell and at unmount.
- **Page hold:** `ctx.holdPage(reason)` while the view's work runs (the shell shows the reason, the
  browser asks before leaving; released at unmount); work that outlives the view holds through the
  mount (`ChlorofilMount.hold(reason)`).
- **Tooltip:** any element with `data-chlorofil-tip="text"` (`TIP_ATTR`) gets the shell's themed
  tooltip, in any framework.

### Placement

Spec: [01-model §6](../specs/spec/01-model.md), [02-card-types §2.1](../specs/spec/02-card-types.md).

Core enforces each rule once for every caller (`ui`, the assistant, `external`, drag, the Move
picker, Plus, Duplicate, restore); a shell only reflects `checkCall`.

| Type field | Meaning | Refusal |
| --- | --- | --- |
| `allowedParents?: string[]` | parent types a card of this type may live under (absent = any); the parent's `acceptsChildren` is checked first | `parentNotAllowed { parent, child }`, worded by `messages.cannotLiveIn(parent)` |
| `maxChildren?: number` | on the parent type: at most N direct children (integer ≥ 1) | `parentFull { parent, max }` |
| `maxPerParent?: number` | on the child type: at most N cards of this type under one parent (integer ≥ 1) | `parentFull { parent, child, max }` |
| `singleton?: true` | at most one card of this type outside the bins | `singletonExists { child }` |
| `defaultCapabilities?` | `Partial<CardCapabilities>` stamped on a new card by `addChild` | — |
| `controls.move` / `controls.copy: "never"` | a core rule for every caller | `notMovable` / `notCopyable` |
| `controls.rename: "never"` | no Rename in the card menu and a plain-text title (no click-to-rename) | — |
| `controls.history: "never"` | no History in the card menu or the palette (decision 326) | — |

### Card flags

`CardNode.capabilities`: persisted, synced, in the contract; missing = true; set by a seed, the
backend, an import or `defaultCapabilities`, no end-user editor.

| Flag | Governs | Refusal |
| --- | --- | --- |
| `canMove` | any change of place | `notMovable` |
| `canMoveOut` | may leave its parent | `cannotLeave` |
| `canCopy` | checked on every card of a copied subtree | `notCopyable { cardId }` |
| `canAddChildren` | create, move in, copy in, restore into | `childrenClosed` |
| `canMoveChildren` | on the parent: false = no reorder or leave | `childrenLocked` |
| `canMoveChildrenOut` | on the parent: false = reorder, never leave | `childrenKept` |

Placement rules and flags:

- Counts exclude cards in a bin.
- They apply to operations only: load, import, sync merge and undo keep a state that breaks them, and
  only later operations are refused.
- Shells leave out a control refused with `notMovable`, `cannotLeave`, `childrenLocked`,
  `childrenKept`, `notCopyable`, `childrenClosed` or `acceptsNone`, and disable one refused
  `parentFull` or `singletonExists`.
- With a backend, `publishSchemas` sends `allowedParents`, `maxChildren`, `maxPerParent`,
  `singleton` and `privatePaths` (`PUT …/schemas`) so the server enforces them too
  ([06-persistence-sync §5.2](../specs/spec/06-persistence-sync.md)).

### Lifecycle

- **Locks** ([01-model §5](../specs/spec/01-model.md)): `locked?(data, summary): boolean` makes the
  card read-only to every caller while it returns true (`data` without private paths, function
  references evaluated); `lockSubtree: true` locks every descendant with it. Refused `locked {
  cardId }` (the locked card or the locking ancestor): rename, `setData`, actions (but those
  declared `whileLocked: true`, the way to unlock), trash, delete, arrivals, reorders and leaves.
  Copying it, archiving it into an unlocked owner and restoring it stay allowed; locks never apply
  to load, import, sync merge or undo. `meta.locked` and `selectLocked(tree, id)` report it.
- **Archive bins** ([01-model §4](../specs/spec/01-model.md)): a type with `archive: true` keeps an
  archive for its descendants. `workspace.card.archive { cardId | cardIds }` (undoable) moves a card
  into the nearest such ancestor (none: `noArchive`) as a child with `binned { bin: "archive",
  from, index, at }`: read-only, out of query, search, rollups, child lists and numbering, never
  purged, no `onDelete`; it moves with its owner, a copy of the owner starts empty, trashing the
  owner trashes it too. `workspace.card.restore` puts it back at its origin (else the end of the
  owner); `workspace.card.delete` on it is permanent and runs `onDelete`. The trash's items carry
  `binned { bin: "trash", … }`. The owner's full view gets `ctx.bin` (also on the trash):
  `{ items: BinItem[] (newest first: id, title, type, at, location, purgeAt ("" in archives),
  count, refs), highlight?, restore(id), remove(id), empty?() }`; a type in any framework can
  mount the archive section with `mountArchiveList(el, ctx, strings)` (`builtins/trash.ts`,
  framework-free; `update(ctx)` / `unmount()`). A focus on an archived card focuses its owner with
  `ui.binItem` set (`highlight`).
- **History** ([07-commands §7.3](../specs/spec/07-commands.md)): `workspace.card.history { cardId,
  subtree?, limit? }` → `{ entries: { id, at, by?, caller, tool, cards, changes: { cardId, fields
  }[] }[] }`, newest first, from the backend's feature `history` when it serves one, else this
  device's audit log; `workspace.card.history.restore { cardId, entryId }` writes the title,
  `autoTitle`, data and capabilities the entry left as a new, undoable version (place kept).
  Every shell's card menu has "History".
- **Private paths** ([01-model §8](../specs/spec/01-model.md)): `privatePaths: { path: JSON
  Pointer, level: "editor" | "owner" }[]`; an L4 backend removes the value for callers below
  `level` and keeps it on their writes; a write of it from below is refused `privatePath`.
  `summarize`, `locked` and facts never see the paths, at any grant, so summaries are the same for
  everyone.

### View rules

Spec: [03-views §1.2](../specs/spec/03-views.md).

- Touch only the container; no store reference; listeners with `{ signal: ctx.signal }`.
- Every `ctx` function returns `true`/a value or a `Refusal`, never throws.
- A view that renders after `mount` or `update` returned (its framework's own schedule) reports a
  failure there with `ctx.reportError(error)` (stable for the mount): the shell shows "This card
  failed to render" with Reload, as for a throw ([03-views §1.2](../specs/spec/03-views.md) rule 5).
  `fromLit`, `fromSvelte` and `fromVue` wire it (a rejected Lit `updateComplete`, a Svelte update,
  Vue's `errorHandler`), so their `C` extends `BaseContext`; `fromReact` and `fromSolid` render
  synchronously and need nothing.
- Cross-card signals are the `chlorofil-*` DOM events (`NAVIGATE_EVENT`, `SET_DATA_EVENT`, …,
  [09-architecture §6](../specs/spec/09-architecture.md)), dispatched with
  `{ bubbles: true, composed: true }` inside the container.

### Styling

Read the theme tokens (`THEME_TOKENS`, `CHLOROFIL_TOKENS`) as CSS custom properties,
`hsl(var(--card))`; do not rely on Tailwind classes. `ctx.theme.mode` is for canvas-like code.

### Sample

`test/e2e/fixtures/host/tally.ts` (vanilla, no framework, outside `src/`; an e2e fixture).

## Mounting with an app's own storage keys

`@chlorofil-os/react` exports ([09-architecture §5.1](../specs/spec/09-architecture.md)):

- `mountChlorofil`, which returns a `ChlorofilMount` handle (`unmount()`, `focusCard(id)`,
  `hold(reason)`, `store`, `commands`): [Mount the React shell](getting-started.md#mount-the-react-shell).
  - The mount option `tiles` ([05-shell §1.6](../specs/spec/05-shell.md)) configures tile spans:
    `column` / `row` / `gap` px (set on the mount as `--chlorofil-tile-column`, `-row`, `-gap`; page
    CSS can set them instead), `maxCols` / `maxRows`, `packing`, `fit`, `resize`, `presets`,
    `scope`, `clamp` and `storage`, e.g.
    `mountChlorofil(el, { tiles: { packing: "dense", maxCols: 4 } })`; on `<chlorofil-workspace>` it
    is `options.tiles`.
  - The mount option `onError` is told of every view failure (`ctx.reportError`, a throw, a failed
    load) and a failed boot.
- The storage factories: `createLocalStorageAdapter(key)` for the workspace and
  `createLocalAuditStorage(key)` for the audit log, passed as
  `directory: createFixedWorkspaceDirectory({ workspace, audit })`, a directory of that one
  workspace (decision 250).
- The built-in type definitions an app with `builtInTypes: false` registers selectively
  (`containerType`, `noteType`, `linkType`, `trashType`, `templatesType`, `queryType`, `fileType`,
  `assistantType`, `appType`, `activityType`, and `dockType`, which a mount with a dock needs
  registered).
- The type ids: `NOTE_TYPE`, `QUERY_TYPE`, `FILE_TYPE`, and core's `DEFAULT_CARD_TYPE`, `LINK_TYPE`,
  `TRASH_TYPE`, `TEMPLATES_TYPE`, `ASSISTANT_TYPE`, re-exported.

`@chlorofil-os/elements` exports every built-in type with framework-free views (vanilla DOM) and
`registerBuiltInCardTypes()` for `<chlorofil-workspace>`.

## Third-party type (`iframeCardType`)

```ts
registerCardType(
  iframeCardType({
    type: "counter-app",
    label: "Counter",
    icon: { name: "app-window" },
    source: { html: "<!doctype html>…", connectDomains: [], resourceDomains: [] }, // or { src: "https://…" }
    tools: { reset: { title: "Reset", description: "Sets the count to 0.", inputSchema: { type: "object", properties: {} } } },
  }),
);
```

- Data is `{ state?, summary? }`, written by the app with `card.<type>.setState { state, summary? }`
  (state ≤ 64KB, summary within the [02-card-types §2.1](../specs/spec/02-card-types.md) limits);
  the thumbnail and rollups use the last persisted summary, never live content.
- The app is an MCP Apps view (SEP-1865, 2026-01-26): `ui/initialize` → `hostContext` (theme, the
  [05-shell §8](../specs/spec/05-shell.md) tokens as MCP Apps style variables, `readOnly`),
  `tools/list` / `tools/call` (its own card's `card.<type>.*` only; `cardId` defaults to its card),
  `resources/read` (its own card's resources), `ui/open-link` (the user confirms),
  `host-context-changed` on theme, read-only, size and locale changes, `tool-input` / `tool-result`
  when another caller runs its tools.
- `chlorofil/notify` `{ level, text }` posts a toast about the card (`ui.notify`, no action).
- `ui/message` and `ui/update-model-context` are forwarded to the assistant card docked beside
  the stage whose scope holds the app card, as untrusted data for its next turn (a message is read
  by one turn, a model context by every turn until the view unmounts; `core/assistant/appInbox.ts`,
  [02-card-types §5.2](../specs/spec/02-card-types.md), [08-assistant §3](../specs/spec/08-assistant.md));
  dropped when there is no such assistant. They never start a turn.
- Declared `tools` become `card.<type>.<name>` only while the card's full view is mounted; the host
  calls the app with `tools/call { name, arguments }`. Their annotations are untrusted (assistant
  calls always confirm).
- Keys: post `chlorofil/notifications/key` (`KEY_NOTIFICATION`) with `{ key, code, ctrlKey,
  metaKey, altKey, shiftKey }` for Escape, Ctrl/Cmd+K, Ctrl/Cmd+\ and Ctrl/Cmd+Z the app did not
  handle; the shell treats it as an unclaimed key from the card.
- Sandbox: with the mount option `sandboxOrigin`, the app runs in the sandbox proxy
  (`@chlorofil-os/core/sandbox-proxy.html`, the repo's `public/sandbox-proxy.html`, served at
  `/sandbox-proxy.html` from that origin); otherwise in an opaque-origin
  `sandbox="allow-scripts"` frame. Inline documents get a CSP from the declared domains.

## Files and file results

Blobs ([06-persistence-sync §10](../specs/spec/06-persistence-sync.md)) are immutable bytes a
backend stores at contract level L5 (`POST /workspaces/{ws}/blobs`, `GET` / `DELETE
…/blobs/{blobId}`, `limits.maxBlobBytes`); a card's data holds a `BlobInfo { id, mime, size }`.

- `ctx.blobs` (full views, while the mount stores its workspace on a backend): `available()` (L5
  advertised now), `maxBytes()`, `upload(file: Blob) → BlobInfo | Refusal` (refused
  `blobsUnavailable`, or `fileTooLarge { max, limit }` before anything is sent) and `read(id) →
  Blob | Refusal`. Neither changes the workspace: write the `BlobInfo` with `setData`.
- `CardTypeDef.blobs(data) → BlobInfo[]`: the blobs a card holds. A blob is removed once no card
  in the store and no undo entry on the device holds it: by a purge (a permanent
  delete while the workspace has a trash, Empty trash, the expiry purge), or when the undo entries
  holding it leave the history; a copy shares it; an undoable delete or a Replace keeps it until
  then.
- `CardTypeDef.childPreview(data) → "icons" | "list" | "table"`: how the type's tile previews its
  children; without it, icons. The built-in container reads it from its data's
  `preview`, set in its Settings.
- `CardTypeDef.fromFile(blob, name) → data`: the type is made from an uploaded file. Plus offers
  it only while the backend advertises L5 and runs `ui.file.add { parentId, type? }` (pick,
  upload, then `workspace.card.create` with that data); `workspace.card.create` refuses it
  `blobsUnavailable` without L5 and `invalidData` without `data`.
- The built-in leaf `file` (`fileType`): `{ blob, name }`, named after the file, summary "name ·
  size" with facts `{ mime, size }`; its full view (also its Settings view, as a leaf never reaches
  the stage) previews an image and offers Download and Replace; its card menu offers Download
  (`ui.file.download { cardId }`) while the mount has a backend. `services.blobs` (`upload`,
  `read`, `url`, `remove`) is the adapter's side.

A tool handler may return a file instead of JSON: `{ file: { name, mime, blob | text } }`
(`ToolFile`, [07-commands §2](../specs/spec/07-commands.md)). The result then carries `file` and
`structuredContent` `{ file: { name, mime, size, text? } }`; every shell downloads the file of a
`ui` call. `workspace.export` (the `chlorofil.workspace` JSON) and `workspace.export.markdown`
return such files; `workspace.card.query { format: "csv" | "json", columns? }` returns its matches
as one (CSV: a header row, one row per match; `columns` `{ fact } | { meta } | { location: true }`
with an optional `label`; without `limit` the maximum, 500).

## Assistant composer options

Both `{ provider }` and `{ endpoint }` accept `maxCardParts` (10), `maxFileParts` (4) and `dictation`
(false) inside the mount option `assistant`. Attachment capabilities also apply.

A custom provider receives `string | readonly UserPart[]` for user content; assistant and tool
messages carry strings. Read each file through the workspace blob adapter if needed. Card parts
refer to the newest message; their in-scope context is in `context.pinned`, their display
labels in `cardTitles`. See the [assistant guide](assistant-guide.md).
