# 01 Model

The workspace data model: tree, card node and meta, selectors, reducer actions, placement rules,
bins, locks, references (data side), private data paths and workspaces. Everything here lives in
`src/core/` and imports no framework (09-architecture).

## 1 Types

### 1.1 Values

```ts
export type JsonValue = null | boolean | number | string | JsonValue[] | { [k: string]: JsonValue };
export type JsonObject = { [k: string]: JsonValue };
export type CardId = string;                    // crypto.randomUUID(); the root is the literal "root"

export interface CardRef { ref: CardId }                     // a reference (§7; decision 151)
export interface FnRef { fn: string; args: JsonValue }       // a function reference (02-card-types; decision 160)
```

`data`, facts, filters and tool arguments hold any `JsonValue` (decision 148). An object whose only
key is `ref` (a string) is a `CardRef`; one whose keys are exactly `fn` (a string) and `args` is an
`FnRef`. Both stay plain JSON: synced, exported, audited and diffed like any value.

### 1.2 Card node

```ts
export interface CardCapabilities {     // missing keys default to true (decision 95)
  canRename: boolean;
  canDelete: boolean;
  canResize: boolean;                   // zoom in / out controls for this card
  canMove: boolean;                     // any change of place: reorder or leave
  canDock: boolean;                     // Dock to side (decision 93)
  canMoveOut: boolean;                  // may leave its parent (needs canMove too)
  canCopy: boolean;                     // checked on every card of a copied subtree
  canAddChildren: boolean;              // arrivals: create, move in, copy in, restore into
  canMoveChildren: boolean;             // parent side: no child reorders or leaves while false
  canMoveChildrenOut: boolean;          // parent side: children may reorder, not leave
}

export interface CardNode {
  id: CardId;
  title: string;
  autoTitle: boolean;                   // true until the user renames; enables auto-naming
  type: string;                         // registry key, fixed at creation; default "container"
  data: JsonValue;                      // owned by the type; validated by def.isValid
  capabilities: Partial<CardCapabilities>;
  createdAt: string; createdBy: string; // ISO time, principal id (decision 150)
  updatedAt: string; updatedBy: string;
  children: CardNode[];
  tile?: { cols: number; rows: number }; // own span 1–6 (decision 214)
  binned?: { bin: "trash" | "archive"; from: CardId; index: number; at: string }; // §4
}
```

- `tile` (decision 214): the card's own span in its parent's grid.
  - Set by `workspace.card.setTile` with `tiles.storage: "card"` (the same in every parent; with
    `"parent"` the span goes in the parent's grid option `childSpans`, 03-views §3.1).
  - Absent = the parent's `childSpans` entry, else the type's `tileSpan` (02-card-types §2.1).
  - May carry `shape` (decision 257) and `bp: { [breakpoint]: { cols, rows } }` (decision 260); a
    shape or breakpoint edit on a card without `tile` stores the base span it had.
  - Validated on load (integers 1–6), in snapshots, undo and history (field `tile`), exports, sync
    records and the contract (`TileSpan`), merged like `title`; a copy keeps it.
- Capabilities are the developer's policy (seed, backend records, import, a type's
  `defaultCapabilities`), with no end-user editor. Persisted, synced, in the contract (decision 95).
- Meta stamps (decision 150):
  - `addChild` and `copy` (the copy is new) set `createdAt` / `createdBy`; every action
    that changes the card's own record (title, data, capabilities, `tile`, parent, index,
    `binned`; not its children) sets `updatedAt` / `updatedBy`.
  - The principal is the session's user id, `"local"` on a mount without identity; assistant and
    iframe calls stamp the user they act for.
  - Stamps arrive in the action (§3); the reducer reads no clock.
  - A record without stamps (hand-written seed, fixture, import) loads with `createdAt` /
    `updatedAt` = epoch and `*By` = `"local"`.

```ts
export interface CardMeta {             // what a non-focused card exposes with its summary
  id: CardId; title: string; type: string; number: string; childCount: number;
  capabilities: CardCapabilities; locked: boolean;            // §5
  createdAt: string; createdBy: string; updatedAt: string; updatedBy: string;
}

export type CardSnapshot =              // one card without children: undo, history, sync
  Omit<CardNode, "children"> & { parentId: CardId; index: number };
```

Meta fields are queryable and sortable like facts (04-facts-query; decision 150).

### 1.3 UI and workspace state

```ts
export type PanelSection = "pinned" | "recent" | "cards";

export interface UiState {
  focusId: CardId;                      // the global pointer; currentPath is derived (decision 2)
  panelVisible?: boolean;               // unset = layout default
  shellLayout?: "cards" | "classic";    // unset = the developer's default
  expandedRows: CardId[];               // Cards tree rows expanded
  recent: CardId[];                     // ≤ 10, most recent first, never the focus
  pinned: CardId[];                     // user order
  collapsedSections?: PanelSection[];   // unset = all expanded
  dismissedActions?: CardId[];          // recommended-actions strip dismissed
  selection?: CardId[];                 // multi-select (03-views; decision 157); not persisted
  theme: "dark" | "light" | "system";   // default "dark"; system follows prefers-color-scheme
  singleKeys?: false;                   // device pref; unset = on (decision 118)
  debugModes?: DebugMode[];             // device pref; "grid" | "spacing"; unset = none (decision 216)
  toolApprovals?: string[];             // device pref; <CallerKind>:<tool>; unset = none (decision 265)
  dockedCardId?: CardId;                // the side slot's shown card (decision 246); never root, the
                                        // focus, a binned or canDock:false card
  bottomDockedCardId?: CardId;          // the bottom slot's, same rules (decision 239)
  dockWidth?: number;                   // px, 280–640, unset = 360 (decision 123)
  dockHeight?: number;                  // px, 200–480, unset = 280 (decision 239)
  panelWidth?: number;                  // px, 240–480, unset = 288 (decision 206)
  binItem?: CardId;                     // the bin item highlighted while its bin is focused (§4)
}

export interface WorkspaceState {
  tree: CardNode;
  ui: UiState;
  sync?: SyncStatus;                    // store-only (06-persistence-sync)
  oversize?: boolean;                   // store-only: persisted size warning (05-shell)
  systemTheme?: "light";                // store-only: the device's colour scheme; unset = dark (05-shell §6.3)
  notices?: Notice[];                   // store-only toast queue (05-shell)
}
```

Store-only fields are never persisted, exported or logged. `ui` is the device's: the local adapter
stores it with the tree, a backend never gets it (06-persistence-sync §1.1, decision 327).

## 2 Selectors

Pure, memoised: the same inputs return the same reference (array- and object-returning selectors
are memoised on the input node or `(tree, focusId)` identity; bindings rely on `===`). Updates are
immutable: an edit replaces only the edited node and its ancestors, so a `WeakMap<CardNode, …>`
cache stays valid.

```ts
selectNode(tree, id): CardNode | undefined
selectPath(tree, id): CardNode[]              // root..id; [] if not found
selectCurrentPath(state): CardNode[]
selectDisplayNumber(tree, id): string         // "" for root, else "1.2.3"; binned children skipped
selectParent(tree, id): CardNode | undefined
selectChildren(tree, id): CardNode[]          // live children: binned ones excluded
selectSummary(tree, id): Summary              // 02-card-types; over live children only
selectChildSummaries(tree, id): ChildSummary[]
selectDescendantCount(tree, id): number       // live descendants
selectTrash(tree): CardNode | undefined       // the one `trash` card
selectArchiveOwner(tree, id): CardNode | undefined // nearest proper ancestor whose type has archive: true
selectBinItems(tree, binId): CardNode[]       // trash: its children; archive owner: its binned children
selectInBin(tree, id): "trash" | "archive" | undefined // id or an ancestor is binned
selectLocked(tree, id): boolean               // §5
selectBacklinks(tree, id): CardId[]           // cards whose data or facts hold { ref: id }, link cards included
```

## 3 Actions and reducer

```ts
type Stamp = { at: string; by: string };      // set by the tool (07-commands)

export type WorkspaceAction =
  | { type: "focus"; id: CardId }                                  // updates ui.recent
  | { type: "rename"; id: CardId; title: string; stamp: Stamp }   // sets autoTitle = false
  | { type: "addChild"; id: CardId; parentId: CardId; cardType?: string; title?: string;
      data?: JsonValue; index?: number; stamp: Stamp }             // index default: append
  | { type: "delete"; id: CardId }                                 // removes the subtree
  | { type: "move"; id: CardId; newParentId: CardId; index: number; stamp: Stamp }
  | { type: "copy"; id: CardId; newParentId: CardId; index: number;
      ids: Record<CardId, CardId>; stamp: Stamp }                  // source id → copy id, whole subtree
  | { type: "setData"; id: CardId; data: JsonValue; stamp: Stamp }
  | { type: "setTile"; id: CardId; tile?: CardNode["tile"]; stamp: Stamp } // absent = remove; the whole value
  | { type: "runCardAction"; ids: CardId[]; name: string; args: JsonObject;
      loaded?: JsonValue; stamp: Stamp }                           // loaded: what the action's `load` read
  | { type: "trash"; id: CardId; stamp: Stamp }                    // §4
  | { type: "archive"; id: CardId; stamp: Stamp }                  // §4
  | { type: "restore"; id: CardId; stamp: Stamp }                  // §4
  | { type: "applyRecords"; upserts: CardSnapshot[]; deletes: CardId[]; stamp?: Stamp }
  | { type: "replaceWorkspace"; state: WorkspaceState }            // import, storage subscribe
  | { type: "select"; ids: CardId[] }                              // ui.selection (decision 157)
  | { type: "togglePanel"; open: boolean }
  | { type: "dock"; id: CardId; position?: DockPosition;           // default "side" (decision 247)
      linkId?: CardId; stamp?: Stamp }                             // the new tab's, from the tool
  | { type: "undock"; id?: CardId; position?: DockPosition }       // no id: the slot's active tab
  | { type: "activateDockTab"; id: CardId; position?: DockPosition }
  | { type: "setDockWidth"; width: number }                        // rounded, clamped 280–640
  | { type: "setDockHeight"; height: number }                      // rounded, clamped 200–480
  | { type: "setPanelWidth"; width: number }                       // rounded, clamped 240–480
  | { type: "setShellLayout"; layout: "cards" | "classic" }        // clears panelVisible
  | { type: "setRowExpanded"; id: CardId; expanded: boolean }
  | { type: "pin"; id: CardId; index?: number } | { type: "unpin"; id: CardId }
  | { type: "movePin"; id: CardId; index: number }
  | { type: "setSectionCollapsed"; section: PanelSection; collapsed: boolean }
  | { type: "dismissActions"; id: CardId }
  | { type: "setTheme"; theme: "dark" | "light" | "system" }
  | { type: "setSystemTheme"; mode: "dark" | "light" }             // store-only
  | { type: "setSingleKeys"; on: boolean }
  | { type: "setDebugMode"; mode: DebugMode; on: boolean }         // decision 216
  | { type: "setToolApproval"; key: string; allowed: boolean }     // decision 265
  | { type: "tick"; at: string }                                   // store-only: a wakeAt passed
  | { type: "setSyncStatus"; status: SyncStatus }                  // store-only
  | { type: "setOversize"; oversize: boolean }                     // store-only
  | { type: "notify"; notice: Notice } | { type: "dismissNotice"; id: string };
// every action also takes workspaceId? with more than one workspace (§9)
```

The reducer is the only state transition and is pure: no ids, no clock. New ids (`addChild.id`,
`copy.ids`, `dock.linkId`) come from the tool via the registry's `newId`, stamps from the tool's
clock and session; a `dock` without them derives the tab's id from the card's and slot's and stamps
it with the epoch. The command registry validates, checks scope and confirmation, then dispatches
exactly these actions (07-commands); only it dispatches `runCardAction` and `applyRecords`. A
rejected action returns the same state object.

Invariants:

- Exactly one root, id `"root"`; ids unique in the tree. No generic `update(Partial<CardNode>)`.
- `focusId` always resolves; when the focus or an ancestor is removed, focus moves to the nearest
  surviving ancestor.
- `addChild`, `move`, `copy`, `restore` obey the placement rules (§6); `addChild` stamps
  `def.defaultCapabilities` on the new card and rejects an id already in the tree. A non-blank
  `title` is the card's first title (`autoTitle` false), also when its data is locked (§5); without
  one, or for a type with `canRename` false, the card gets its suggested title.
- `copy` deep-copies the subtree at `index`, each card under the id `ids` maps it to. Rejects an
  id missing from `ids`, already in the tree or used twice, and copying root. Copying into the
  card's own subtree is allowed (the source is snapshotted first). All-or-nothing. References to
  cards inside the copied subtree are re-pointed to the copies, others kept (§7).
- `delete` rejects root, `canDelete: false`, a type with `controls.delete: "never"` and a locked
  card (§5): one `deletable` rule (`rules.ts`, code `notDeletable` / `locked`) shared by `trash`
  and the delete tools; `archive` asks none of these of the card, only an unlocked parent and an
  archive (§4). A bin item (trash or archive) is always deletable (Delete permanently, Empty trash,
  purge).
- A `move` to the card's own place (same parent, same clamped index) is one `samePlace` rule for
  the reducer, `canCall` and the tool: idempotent success.
- A view writes only its own card's data, through its bound `ctx.setData` (full view); no card
  writes another card's data. The shell and core tools dispatch `setData` on a card too: the
  runtime-field editors (03-views §3.4), the layout settings and a `tabs` layout's active tab, and
  on a parent `workspace.card.setTile` with `tiles.storage: "parent"`,
  `workspace.card.setPosition` and `workspace.template.setScope`.
- `runCardAction` changes only the `data` of the cards it names, through their type's pure action
  (02-card-types); more than one id needs a `batch` action and applies all-or-nothing as one step
  (decision 157). An `iframe:<cardId>` caller names only its own card. Rejects: unknown card or
  action, `run` throwing, a result failing `def.isValid`, a locked card unless the action is
  `whileLocked` (§5), a binned card. A read-only action returns the same `data` reference: state
  unchanged, nothing persisted or logged.
- `rename`, `setData`, `setTile` and `runCardAction` reject a card in a bin; `setTile` also a
  span that is not integers 1–6 (its limits are the tool's, 07-commands §5.1).
- `applyRecords` writes snapshots and removes `deletes` with their subtrees, all-or-nothing under
  the structural invariants of `move` / `addChild` / `delete`; placement rules and locks are
  exempt (it re-creates a recorded state). Used by undo, history restore and sync.
- `ui.recent` and `ui.pinned` hold existing ids at most once; `pin` of a pinned card and `unpin`
  / `movePin` of an unpinned one are rejected; `recent` keeps ≤ 10.
- `togglePanel` carries `open` only; the tool resolves a toggle against the effective layout.
- `focus` on a binned card (or one inside a bin item) focuses the bin (the trash card or the
  archive owner) and sets `ui.binItem` to the bin item; every other focus clears it. `focusId`
  is never in a bin. The hash sync rewrites such a URL to the bin's (`replaceState`).
- `focusId` is never a leaf (02-card-types, decision 156): the `workspace.nav.focus` tool focuses
  a leaf's parent and answers `{ id, reveal }` (05-shell §2.10).
- Load repairs `ui` as an action would (`repairUi`, run by `parseWorkspace` on every stored,
  cached or merged state): unknown ids pruned; binned cards leave Recent, expanded rows and the
  selection; a docked card that is the focus or not dockable is undocked; a focus that is gone
  or binned falls back to its bin (as `focus`), a leaf to its parent, else the nearest surviving
  ancestor, else root.

## 4 Bins

A bin holds removed cards with their origin, so restore puts them back (decision 159). Two kinds:

| | Trash | Archive |
| --- | --- | --- |
| Owner | root (one per workspace) | each card whose type declares `archive: true` |
| Holder | the `trash` card (singleton, placed by the user; 02-card-types); its children are the items | the owner card; items are its children with `binned.bin = "archive"` |
| Enter | `trash` (`workspace.card.trash`, Delete with a trash) | `archive` (`workspace.card.archive`): into the nearest proper ancestor that owns an archive; none → `noArchive` |
| Contents | read-only, excluded from query, search, rollups, child lists, numbering | same |
| Purge | after the trash's `retentionDays` (05-shell) | never; retention is the developer's |
| Leave | `restore`; permanent delete (Delete permanently, Empty trash, purge) | `restore`; Delete permanently (`workspace.card.delete`) |
| `onDelete` | runs on permanent delete | not on archive (cards stay intact); runs on permanent delete |
| Access | the workspace's grants | follows the owner's subtree grants |
| Moves | the trash card moves as a card | items move with their owner |

- `binned = { bin, from, index, at }` is set on the bin item only (former parent, index there,
  `at` from the stamp). Its descendants are in the bin by ancestry (`selectInBin`).
- `trash` rejects: no trash card, root, the trash itself, a card already binned
  (`alreadyInTrash` / `alreadyArchived`), not deletable (§3), a card holding the trash
  (`intoItself`), a locked parent (§5). Appends to the trash.
- `archive` rejects: root, an archive owner's own archive items, a card already binned, no
  archive owner (`noArchive`), a locked parent. Appends to the owner's children as a binned item.
  Archive is a bin operation, not a delete: `canDelete` and `controls.delete` do not apply; a
  locked card may be archived.
- Both prune the subtree from `ui.recent`, `ui.expandedRows` and `ui.selection` (pins kept) and
  move a focus inside it to the former parent.
- `restore` rejects a card without `binned`. Inserts at `from`, index clamped; if `from` is gone,
  binned, locked or refuses the arrival (§6), appends to the bin owner (root for the trash); the
  owner refusing too rejects with its refusal (`notAccepted` / `acceptsNone` worded by
  `cannotHold`, or `unknownParentType`; decision 83). A singleton in the subtree while one exists
  outside bins rejects `singletonExists`, without fallback. Clears `binned`.
- `addChild`, `move` and `copy` reject a target that is or lies in a bin (`intoTrash`,
  `intoArchive`) and a binned source (`alreadyInTrash`, `alreadyArchived`); a card leaves a bin
  only by `restore` or permanent delete.
- At most one `trash` card: an `addChild`, `copy` or `applyRecords` making a second is rejected
  (`trashExists`).
- Moving an archive owner carries its binned children. Copying it skips them (the copy starts with
  an empty archive). Trashing it trashes them with it.

## 5 Locks

A type's `locked?(data, summary): boolean` makes a card read-only to every caller while it returns
true; with `lockSubtree: true` every descendant is locked too (decision 158). `selectLocked` and
`CardMeta.locked` report the result. Summaries see data with private paths removed (§8), so a lock
is the same for every grant.

A locked card refuses, code `locked { cardId }` (the locked card or the locking ancestor):

- `rename`, `setData`, `setTile`, `runCardAction` (except actions declared `whileLocked: true`,
  the way to unlock), `trash`, `delete`;
- arrivals (create, move in, copy in, restore into) and child reorders and leaves, including
  `trash` / `archive` of a child: its child list is part of it;
- moving the card itself (reorder or leave).

Allowed: focus, read, query, copy of it (the copy is locked when its data says so), `archive` of
the card itself into an unlocked owner, `restore` of it. Shells hide permanently refused controls
and disable the rest with the reason (decision 67). Locks apply to operations only: not on load,
import, sync merge or `applyRecords`.

## 6 Placement rules

Core `rules.ts` enforces each rule once, as a refusal (code + reason, 07-commands) every caller
obeys: `ui`, `assistant`, `external`, iframe, drag, Move picker, Plus, Duplicate, restore, copy of
subtrees. Shells only reflect `checkCall`. Checks: `placeProblem(tree, id, newParentId, copy,
index?)` (reorder and leave) and `arrivalProblem(tree, parentId, type)` (create, move, copy,
restore; copy checks the whole subtree). Type fields: 02-card-types (decision 95).

C = the card, P = its parent, D = the destination, T = a type.

**arrival(D, T)**, first failure wins (wording message in brackets); a leave skips steps 10 and 11:

1. D missing → `notFound`
2. D is or lies in a bin → `intoTrash` / `intoArchive`
3. D locked → `locked`
4. D's type unregistered → `unknownParentType`
5. D `canAddChildren: false` → `childrenClosed { parentId }`
6. D's type `leaf` or `acceptsChildren` refuses T → `acceptsNone` / `notAccepted` [`cannotHold`]
7. T's `allowedParents` excludes D's type → `parentNotAllowed { parent, child }` [`cannotLiveIn`]
8. D's live children ≥ `maxChildren` → `parentFull { parent, max }`
9. D's live children of T ≥ T's `maxPerParent` → `parentFull { parent, child, max }`
10. T `singleton` and one exists outside bins → `singletonExists { child }`
11. T is `trash` and one exists → `trashExists`

| Operation | Checks, in order | Not checked |
| --- | --- | --- |
| Same parent and index | none: success | all below |
| Reorder (D = P) | C `canMove` and type `move` ≠ `never` → `notMovable`; C and P not locked → `locked`; P `canMoveChildren` → `childrenLocked { parentId }` | `canMoveOut`, P `canMoveChildrenOut`, arrival |
| Leave (D ≠ P) | reorder checks; C `canMoveOut` → `cannotLeave { cardId }`; P `canMoveChildrenOut` → `childrenKept { parentId }`; not into itself → `intoItself`; arrival(D, C.type) as a leave | — |
| Copy C to D | each card S: S `canCopy` and S type `copy` ≠ `never` → `notCopyable { cardId: S }`; no singleton type in the subtree → `singletonExists`; no trash → `trashExists`; arrival(D, C.type) | C move flags, P's locks |
| Create T in D | arrival(D, T) | D `canMoveChildren` |
| Restore | §4 | `canMoveOut`, move flags on `from` |
| Trash, archive, delete | §3, §4 | move flags |
| Batch over a selection | each card as its single operation; one refusal refuses the batch | — |

| Situation | Result |
| --- | --- |
| Child `canMove` true, parent `canMoveChildren` false | `childrenLocked` (flags AND) |
| Child `canMoveOut` false | reorder ok; leave `cannotLeave`; Move to… hidden; trash ok |
| Child `canMove` false, `canMoveOut` true | reorder and leave `notMovable` |
| Parent `canMoveChildrenOut` false | reorder ok; leave `childrenKept` |
| Parent `canMoveChildren` false; create at index 0, move in, trash and restore a child | ok |
| Rule tightened, stored state violates it | loads unchanged; reorder and leave ok; arrivals refused until below the limit |
| Import or sync merge violating rules | accepted; later operations refused |
| Sync push (L2+) | the server enforces record flags and published type rules; a rejected mutation is dropped with a notice (06-persistence-sync) |
| Read-only share (L4) | `readOnly` first |
| Card of an unknown type | parent-side rules only |

Rules apply to operations, never to state: not checked on load, import, sync merge or
`applyRecords`, nothing repaired. Trash, archive, delete and restore are not moves.

Shell presentation (decisions 67, 95): permanent codes hide the control: `notMovable`,
`cannotLeave`, `childrenLocked`, `childrenKept`, `notCopyable`, `childrenClosed`, `acceptsNone`;
recommended actions refused with one are left out. Plus lists only types `checkCall` accepts now
(a type at `maxPerParent` or an existing singleton drops out); a card at `maxChildren` disables
Plus with the `parentFull` reason. Other controls refused with `parentFull`, `singletonExists` or
`locked` are disabled with the reason. A type's `controls` may override hide / disable
(02-card-types §2.8).

## 7 References (data side)

A `CardRef` (`{ ref: CardId }`) anywhere in a card's `data` or summary facts names another card
of the same workspace (decision 151). Reads through references, backlinks
(`ctx.query({ refersTo })`) and rollups across them: 04-facts-query. The `link` type is a placed
shortcut holding one reference (02-card-types).

A reference resolves to a `RefRead` (04-facts-query §4):

| Event on the target | `RefRead.state` |
| --- | --- |
| live | `ok` (with the target's `CardRead`) |
| moved | `ok`: ids are stable, the reference follows |
| trashed or archived | `inBin` (with the bin's id) |
| restored | `ok` again: same id |
| permanently deleted, purged, or never in this workspace | `missing` |
| no grant on the target (L4) | `noAccess` (06-persistence-sync §9.5) |

- `selectBacklinks(tree, id)` finds every card holding a reference to `id` (scan of data and
  facts, memoised per tree); delete dialogs count them (05-shell).
- Copy re-points references to cards inside the copied subtree to their copies; references out of
  it are kept. Import keeps references as written; ids are per workspace, so a reference to
  another workspace resolves `missing`.
- A reference never blocks a delete and is never rewritten by one: `missing` is the state.
- A reference to the holding card itself is valid data; the `link` type refuses it (`linkToSelf`).

## 8 Private data paths

A type declares `privatePaths?: { path: string; level: "editor" | "owner" }[]` (`path` a JSON
Pointer into `data`). The value at a path is visible only to callers holding at least `level` on
the card (decision 165):

- The backend strips the paths from every record it sends to a lower grant and keeps the stored
  value when such a caller writes the card (an absent private path in a write is not a delete);
  enforcement and grants are 06-persistence-sync.
- A type's functions of its data (`summarize`, `locked`, `describe`, `provideContext`,
  `childPreview`, `fieldsFor`, `queryOf`; 02-card-types §2.1) receive `data` with every private path
  removed, at every grant, so summaries, facts, rollups, locks, search, path context and query
  results are the same for all callers.
- A mount without a backend holds one user with every grant: nothing is stripped.
- A full view reads a missing private path as absent; writing it from a lower grant is refused
  `privatePath`.

## 9 Workspaces and tenants

Always on (decisions 105–108, 143, 248–250, 298): one store holds the active tenant's loaded
workspaces. A tenant is the account boundary: it owns workspaces and has members. A user is the
`/me` principal and belongs to tenants. A workspace is one tree and belongs to exactly one tenant,
fixed at creation (moving it is an export and an import). Without a backend there is one implicit
tenant `local` (name "Local") and one user `local` holding every role.

```ts
export interface WorkspacesState {
  me: WorkspaceUser;                    // GET /me { id, name, email?, avatarUrl? }; locally { id: "local", name: "You" }
  tenants: TenantEntry[];               // { id, name, role: "member" | "admin" }; locally [local]
  activeTenant: TenantId;
  active: WorkspaceId;
  spaces: Record<WorkspaceId, WorkspaceSlot>;
  directory: WorkspaceEntry[];          // the active tenant's workspaces
  device: DevicePrefs;                  // decision 106
  emptied?: "deleted" | "lost";         // why the active tenant has no workspace open (decision 319)
}
interface WorkspaceEntry {
  id: WorkspaceId; tenantId: TenantId; title: string; createdAt: string; openedAt: string;
  rootType?: string;                    // decision 298; absent = the mount's rootType
  role?: Role;                          // the caller's role on the root (decision 249); absent locally
  pending?: true;
}
type WorkspaceSlot =
  | { status: "loading" } | { status: "loaded"; state: WorkspaceState }
  | { status: "failed"; reason: string };
interface DevicePrefs {                 // chlorofil:device; folded into every slice's ui
  theme?: "dark" | "light" | "system"; shellLayout?: "cards" | "classic"; panelVisible?: boolean;
  collapsedSections?: PanelSection[]; dockWidth?: number; dockHeight?: number;
  panelWidth?: number; singleKeys?: false; debugModes?: DebugMode[]; toolApprovals?: string[];
  systemTheme?: "light";                // store-only, never saved; every slice's systemTheme
}
```

- Every `WorkspaceAction` takes `workspaceId?` (absent = `active`); `workspacesReducer`
  (`core/workspaces.ts`) runs the §3 reducer on that slice. Root actions:
  - `workspaceLoading`, `workspaceLoaded`, `workspaceFailed`, `workspaceRemoved`,
    `workspaceUnloaded` (never the active slot)
  - `activate { workspaceId, at }`: loaded slots only; stamps this device's `openedAt`
  - `directorySet` (keeps this page's `pending` markers), `deviceSet` (another tab's prefs),
    `principalSet { me, tenants }` (from `/me`)
  - `tenantActivate { tenantId, directory, workspaceId, at }`: the new tenant's directory and its
    loaded workspace active; every other slot dropped
  - `tenantEmptied { tenantId }` (decision 319): the tenant active with no workspace, `active` `""`,
    no slot, an empty directory
  - `emptiedBecause { reason }`: sets `emptied`, only while no workspace is active; the next
    `tenantEmptied` clears it
  - `membershipSet { workspaceId, role }`: `role: null` = access lost, entry and slot dropped
    (06-persistence-sync §9.6)
- Roles (decision 249): workspace membership is a grant on the root (`viewer | editor | owner`,
  06-persistence-sync §9.1), no second role system. A tenant `admin` creates and deletes the
  tenant's workspaces, manages its members and holds an implicit `owner` on every root in it; a
  `member` creates workspaces (owner of each) and sees those it holds a grant in. A tenant keeps at
  least one admin, a root at least one owner.
- `setTheme`, `setShellLayout`, `togglePanel`, `setSectionCollapsed`, `setDockWidth`,
  `setDockHeight`, `setPanelWidth`, `setSingleKeys`, `setDebugMode`, `setToolApproval` change
  `device` only (one set for every tenant); a field unset there is the default.
- A workspace's name is its root's title; a loaded slice and a root rename set the entry's
  `title`, the sync status its `pending` marker.
- The `WorkspaceStore` everything reads is a projection of the active slice with device prefs
  folded into `ui` (memoised on the slice's `ui` and `device`); it notifies only when the
  projection changes.
- Lazy loading: a workspace loads on first open (the stage keeps the previous one until active),
  then stays; at most `workspaces.maxLoaded` (default 5). Beyond that the least recently active
  clean slice is unloaded (state and audit log dropped from memory), never the active one, the one
  opening, nor one with unsaved changes, a save in flight or a non-empty outbox. Seed (first
  workspace of an empty directory only), the root-type check and the trash purge run per slice.
- Root type (decision 298): a slice loads with its entry's `rootType` (absent = the mount's
  `rootType`); a stored root outside the mount's `rootTypes` is invalid stored data (one warning,
  a fresh root of the entry's type, its audit log cleared).
- One persistence loop per loaded slice; only the active workspace keeps a live connection
  (`setLive`); an inactive slice pushes its outbox then idles, and pulls from its checkpoint on
  `activate` (06-persistence-sync).
- Card ids are unique per workspace. Move, copy, references and search across workspaces are out of
  scope (00-overview).
