# 04 Facts, rollups and query

Machine-readable card output (facts), how it rolls up, what a card knows of its ancestors, how
views read other cards, references, saved views, link cards and time. Pure selectors in `core`
(`query.ts`, `pathContext.ts`, `links.ts`); no framework, no DOM.

## 1 Facts and rollups

### 1.1 Facts

`Summary.facts` (02-card-types) is the machine-readable channel of a card (decision 148):

```ts
type Facts = Readonly<Record<string, JsonValue>>;   // any JSON per key
type CardRef = { ref: CardId };                     // a reference value (01-model §1.1, §7)
```

- The framework defines no keys. Types name them `<domain>.<name>`.
- A fact value may be a `CardRef`, or a function reference `{ fn, args }` evaluated where the value
  is read (decision 160, 02-card-types).
- Facts never derive from private data paths (decision 165, 01-model).

### 1.2 Rollups

- A parent reads its children only as `ChildSummary[]` (`{ meta, summary }`): passed to
  `summarize` and to thumbnail and full views as `ctx.children`. Selector
  `selectChildSummaries(tree, id)`.
- A changed descendant summary gives each mounted ancestor view whose `children` or `summary`
  reference changed a new `ctx` through `update` (03-views §1.2 rule 3). No framework
  context.
- Rollups reach any depth: each summary already holds its children's rolled-up facts.
- `container` rolls up facts by key with `rollUpFacts(children)` (`core/rollup.ts`, exported for
  types with their own `summarize`) and passes nothing else (decision 148). A child type's
  `rollupFacts` (02-card-types §2.1) names the facts a container may roll up, so a rank or a
  percentage stays out; absent, every number fact is summed. A container child's facts are already
  its own rollup and pass through (decision 277).
- An entry is a fact name (summed) or `{ fact, op }` with `op` `sum`, `min` or `max` (decision
  302): `sum` adds numbers; `min` and `max` keep the least or greatest number or string (ISO dates
  compare as strings, decision 149; any number ranks below any string); other values are left
  out. A fact has one op across the registry (`rollupOpOf(fact)`: the op a registered type gives
  it, else `sum`), so a nested container rolls up a container child's `min` with `min` again, at
  any depth: "cheapest premium", "next renewal" and "earliest expiry" reach the root.
- Children publish only through their summary. No card dispatches `setData` on another card; a
  parent may create (`addChild`) and open children, never edit, move or delete them.
- Bin contents (trash, archives, decision 159) are not in their owner's rollup.

### 1.3 Rollups across references

A type declares `reads: ["refs"]` (decision 152); `summarize` then receives the resolved
references found in its own `data` and facts (`SummaryEnv`, 02-card-types §2.1):

```ts
type SummaryEnv = {
  now: string;                                     // ISO date-time (§7)
  refs?: ReadonlyMap<CardId, RefRead>;             // only with reads ["refs"]
  matches?: readonly ChildSummary[];               // only with reads ["query"] (§5)
};
summarize(data: D, children: readonly ChildSummary[], env: SummaryEnv): Summary;
```

The summary is recomputed when a referenced card's meta, summary or ref state changes. Refs are
resolved within the user's grants (§3.1); a summary never reads a reference's `data`.

## 2 Path context

```ts
interface PathEntry {
  id: CardId; title: string; type: string; number: string;
  context?: JsonValue;                             // def.provideContext(data)
}
// core/pathContext.ts
selectPathEntries(state: WorkspaceState, id: CardId): PathEntry[]; // root..parent; memoised
nearestAncestor(path: PathEntry[], type: string): PathEntry | undefined;
```

- Delivered as `ctx.path` to the focused card's full view, refreshed through `update(ctx)` when
  an ancestor's title, number or `provideContext` output changes. Thumbnails and icons do not get
  it.
- `provideContext` output ≤ 2KB serialised; non-JSON or larger output is left out of `path` and
  logged as an error.
- Same array feeds auto-naming (02-card-types), the assistant's per-turn context (08-assistant)
  and resource `chlorofil://card/{id}/path` (07-commands §8).

## 3 Read provision

(decisions 112, 137–140, 142) A card view reads other cards' metas and summaries, never their
`data`. Reads are selectors, not registry calls: synchronous, never logged, nothing to confirm.

### 3.1 Read scope

`CardTypeDef.readScope` (decision 153):

| Value | Scope root |
| --- | --- |
| `"subtree"` (default) | the card itself |
| `"parent"` | the parent (the root for the root); assistant types always |
| `{ ancestor: type }` | the nearest ancestor of `type`; none: the card itself |

- Results never include the scope root or the reading card.
- Through a reference (§4) a read reaches a card outside the scope when the user holds a grant on
  it (decision 153).
- App frames do not read: no `AppBridge` read, `workspace.card.query` not exposed to `iframe` or
  `card:` callers (decision 142).

### 3.2 API

```ts
// core/query.ts
type MetaField = "id" | "type" | "title" | "number" | "parentId"
  | "createdAt" | "createdBy" | "updatedAt" | "updatedBy";   // decision 150
type FieldRef = { fact: string } | { meta: MetaField };

type Filter = FieldRef & (
  | { op: "eq" | "ne"; value: JsonValue }
  | { op: "in"; value: JsonValue[] }
  | { op: "exists"; value?: boolean }                       // default true
  | { op: "lt" | "lte" | "gt" | "gte"; value: number | string }
);
type SortKey = FieldRef & { dir?: "asc" | "desc" };          // default asc

interface CardQuery {
  types?: string[];          // absent = any
  ids?: CardId[];            // only these, in this order
  under?: CardId;            // narrow to this subtree; must lie in the scope
  refersTo?: CardId;         // backlinks (§4)
  where?: Filter[];          // all must hold; ≤ 10
  sort?: SortKey[];          // ≤ 3; absent = outline order (`ids`: given order)
  group?: FieldRef;
  limit?: number;            // 1–500, default 100 (QUERY_LIMIT, MAX_QUERY_LIMIT)
  offset?: number;           // integer ≥ 0, default 0: matches skipped before the page (decision 269)
}
interface CardRead { meta: CardMeta; summary: Summary; location: string } // root..parent, " › "
interface CardQueryResult {
  items: CardRead[];                                         // [offset, offset + limit)
  total: number;                                             // before offset and limit
  groups?: { value: JsonValue | null; items: CardRead[] }[]; // partition of items
}

interface ReadContext {        // on ThumbnailContext and FullContext, not on icons
  read(id: CardId): CardRead | Refusal;
  query(q: CardQuery): CardQueryResult | Refusal;
  watch(q: CardQuery, listener: (r: CardQueryResult | Refusal) => void): () => void;
  resolve(ref: CardRef): RefRead;                            // §4
  evaluate(value: JsonValue): JsonValue;                     // function references, decision 160
  renderTile(el: HTMLElement, id: CardId): Disposable;       // 03-views §1.6
}
```

- `read(id)`: refusals `notFound`, `outsideScope` `{ cardId }`, `alreadyInTrash` /
  `alreadyArchived` `{ cardId }`.
- `query(q)`: cards inside the scope root (or `under`) matching every given field. Bin contents
  (trash, archives), the templates card's descendants and the dock cards with their tabs are
  skipped, also when `ids` names them. `invalidArguments` for a query outside the schema;
  `outsideScope` / `notFound` for `under`.
- Paging (decision 269): `items` are the ordered matches from `offset` up to `offset + limit`;
  `total` counts every match; `groups` partition the page's items. `workspace.card.query`
  (07-commands §5) takes the same `offset`.
- After unmount `read` and `query` return `unmounted`, `watch` a no-op unsubscribe.
- `watch` calls back after a workspace change that changes the result, not at once; it ends at
  unmount. Unchanged cards keep their `CardRead` object and an unchanged result its object.
  Matches are cached per node object and query. React adapter: `useCardQuery(ctx, q)`.

### 3.3 Filter, sort and group semantics

(decision 149)

- `eq` / `ne` / `in`: deep JSON equality (`{ ref }` values compare by id). A missing field
  matches only `ne` and `exists: false`.
- `lt` / `lte` / `gt` / `gte`: both sides numbers or both strings (ISO dates compare as strings);
  any other pair does not match.
- A filter `value` may be a function reference `{ fn, args }`, evaluated once per query run with
  the run's `now` (decision 160).
- Sort: per key, values of one JSON type compare naturally; mixed types order
  `boolean < number < string < other`; missing values last in both directions; ties keep outline
  order.
- Group: by the field's value (deep equality), groups ordered by the first `sort` key when it is
  the group field, else by first appearance; missing values form the `null` group, last.

## 4 References: reads and backlinks

(decision 151) A `CardRef` (`{ ref: CardId }`) in data or facts names another card; integrity is
the model's (01-model). Reads resolve it:

```ts
type RefRead =
  | { state: "ok"; card: CardRead }
  | { state: "inBin"; cardId: CardId; bin: CardId }   // the target or an ancestor is in a bin
  | { state: "missing"; cardId: CardId }              // purged or never existed
  | { state: "noAccess"; cardId: CardId };            // no grant on the target
// core/refs.ts
resolveRef(state: WorkspaceState, ref: CardRef): RefRead;
selectRefs(node: CardNode): CardId[];                 // refs in data, document order, unique
```

- `ctx.resolve(ref)` returns `RefRead` (part of `ReadContext`); it ignores the read scope and
  checks grants only.
- Backlinks: `query({ refersTo: id })` matches cards whose `data` or `facts` hold a ref to `id`,
  within the read scope. `selectBacklinks(tree, id)` (01-model §2) is the unscoped selector the
  shell uses (delete dialog, Settings "References to this card").
- Copy (01-model §7): a ref inside a copied subtree whose target is also copied is re-pointed to the
  copy; other refs keep their target.

## 5 Saved views and queues

(decisions 141, 155) The built-in `query` type ("Filtered view") is the generic saved view:

```ts
interface QueryData {
  types: string[];  where: Filter[];
  sort?: SortKey[];  group?: FieldRef;
  layout?: LayoutName;                  // 03-views; default "list"
  columns?: FieldRef[];                 // table and CSV columns
}
```

- `readScope: "parent"`, `reads: ["query"]` with `queryOf(data)` (its matches arrive as
  `env.matches`), accepts no children, summary without facts; its icon `badge` is the live match
  count (decision 161).
- Full view: "Cards in {parent}", the editor (a checkbox per registered type but the
  shell's own: trash, templates, activity, shortcuts, approvals, debug and dock; filters as
  removable chips plus an add form; sort, group, layout, columns; one `setData` each; hidden for a
  viewer) and the live result in its layout. "N matching cards" in a polite live line; "N more not
  shown" past 100.
- Tile: no `data`; shows its filters in words from its summary.
- A queue is a saved view whose `sort` orders the work; no other primitive.
- Domain views ("My tasks", reports) are application types with fixed queries.
- Export of the result: `workspace.card.query` with `format` (07-commands §5.1, decision 167).

## 6 Link cards

A `link` is a placed shortcut built on a reference (decision 151): reuse without multi-parent; the
tree keeps one parent per card.

- `data: { target: CardRef }`; own id, number, title and position; `acceptsChildren: false`.
- Created from the recommended action or Plus entry "Link to existing card…", which opens the Move
  picker in pick-target mode (`ui.linkPicker.open`). Root and the link's ancestors may be targeted;
  cards in a bin are not offered.
- Every write of `target` (`addChild`, `card.link.retarget`, `setData`) resolves a link target to
  that link's target; a link to itself is refused `linkToSelf`; a new link to a missing card
  `linkTargetMissing`. No stored link points at a link.
- Title: the target's while `autoTitle` is true (live); a rename sets `autoTitle = false`.
- Summary: status "Link" and one fact, `link.target` (`LINK_TARGET_FACT`), the target as a
  `CardRef` (decision 295), so a parent's view reads the target (`ctx.read`) without the link's
  data; containers sum only numbers, so it never rolls up.
- Thumbnail: `Link2` badge, target type icon, target title, target home path as plain text, target
  summary. Full view: the same plus "Open target".
- Open (Maximize2, Enter, "Open target") focuses the target at its home location; breadcrumb shows
  the target's path; one history entry.
- By `RefRead` state:
  - `inBin`: "In trash" (`strings.inTrash`, `warning`, `inTrashBody`; in an archive
    `strings.inArchive`); Open focuses the bin with the target highlighted.
  - `missing`: "Target deleted" (`danger`); the full view offers Delete, never cleaned up
    automatically.
  - `noAccess`: the "No access" wording.
- Link views take the shell's strings by type definition object: an app that registers the exported
  `linkType` gets them; a different type named `link` keeps its own.

## 7 Time

(decision 163)

- `summarize` receives `env.now` (ISO date-time); with the same `data`, children, refs and `now`
  it returns the same summary.
- `Summary.wakeAt?: string` (ISO): that card's summary (and the rollups above it) is recomputed at
  the first tick at or after `wakeAt`, on every loaded client. Overdue and SLA states are computed
  this way, never stored.
- A type that declares `onWake: "<action>"` (02-card-types §2.1) has that action called at wake
  (07-commands §6.2).
- Queries evaluate `now` once per run; `watch` re-runs at the earliest `wakeAt` among matched or
  filtered cards.
