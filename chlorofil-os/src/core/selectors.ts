/**
 * Selectors (spec 01-model §2): pure, and memoised so equal inputs return the same reference.
 * Bindings rely on this (React's useSyncExternalStore needs a cached snapshot; other frameworks
 * skip work on `===`). Updates are immutable and path-copying, so caches keyed on node objects stay
 * valid.
 */
import { jsonEqual } from "./jsonSchema";
import {
  DOCK_BOTTOM_ID,
  DOCK_SIDE_ID,
  type BinKind,
  type CardId,
  type CardNode,
  capabilitiesOf,
  LINK_TYPE,
  liveChildren,
  liveIndexOf,
  type LayoutOptions,
  ROOT_ID,
  TRASH_TYPE,
  SAVED_STATUS,
  type ShellLayout,
  type SyncStatus,
  type ThemeMode,
  type DockPosition,
  type UiState,
  type WorkspaceState,
} from "./model";
import { forgetCards, keepCards, lastValueMap } from "./lastValues";
import { linkTargetId } from "./links";
import { queryMatches } from "./query";
import { type RefRead, refsIn, resolveRefIn } from "./refs";
import {
  dataValid,
  type CardMeta,
  cardMetaOf,
  isArchiveType,
  lockOf,
  cardTypesRevision,
  type ChildSummary,
  getCardType,
  isLeafType,
  type Summary,
  summarizeCard,
  summaryNow,
} from "./registry";

export { lastValueMap } from "./lastValues";

interface IndexEntry {
  readonly node: CardNode;
  readonly parentId: CardId | undefined;
}

/**
 * Card id → entry, as layers: `own` (null: removed) over `base`. An edit's index merges into or
 * stacks on the previous one; the tree is walked in full again only when the layers get deep.
 */
interface Layers {
  readonly own: Map<CardId, IndexEntry | null>;
  readonly base: Layers | undefined;
  readonly depth: number;
}

interface TreeIndex {
  readonly entries: Layers;
  /** Trash cards (spec 01-model §3: at most one). */
  readonly trashIds: ReadonlySet<CardId>;
  /** Link cards (spec 04-facts-query §6) in tree order, built on first use after an edit. */
  links: readonly CardNode[] | undefined;
  readonly paths: Map<CardId, readonly CardNode[]>;
  /**
   * Display numbers ("" for root, else "1.2.3"), bin of each card ("" = none) and home paths, on
   * first use.
   */
  readonly numbers: Map<CardId, string>;
  readonly inBin: Map<CardId, BinKind | "">;
  readonly homes: Map<CardId, string>;
}

/** Display number of the child at `index` under a parent numbered `parent` ("" for root). */
export function childNumber(parent: string, index: number): string {
  return parent ? `${parent}.${index + 1}` : `${index + 1}`;
}

/**
 * One index per tree object: O(1) lookups; patched from the previous tree's index after an edit.
 */
const indexCache = new WeakMap<CardNode, TreeIndex>();
/** For a tree an edit made, the indexed tree it was path-copied from. */
const bases = new WeakMap<CardNode, CardNode>();

/**
 * Records that `next` was path-copied from `prev` (core/tree.ts): `next`'s index is then patched
 * from the index of `prev`, or of the tree `prev` came from, instead of rebuilt.
 */
export function noteEdit(next: CardNode, prev: CardNode): void {
  const base = indexCache.has(prev) ? prev : bases.get(prev);
  if (base) bases.set(next, base);
}

/** `map`'s value for `id`, made and stored on first use. */
function cached<T>(map: Map<CardId, T>, id: CardId, make: () => T): T {
  let value = map.get(id);
  if (value === undefined) map.set(id, (value = make()));
  return value;
}

function entryOf(layers: Layers | undefined, id: CardId): IndexEntry | undefined {
  for (let at = layers; at; at = at.base) {
    const entry = at.own.get(id);
    if (entry !== undefined) return entry ?? undefined;
  }
  return undefined;
}

/** An index over `entries` with `links` and `numbers` kept, the other caches empty. */
function indexFrom(
  entries: Layers,
  trashIds: ReadonlySet<CardId>,
  links?: readonly CardNode[],
  numbers = new Map<CardId, string>(),
): TreeIndex {
  return {
    entries,
    trashIds,
    links,
    paths: new Map(),
    numbers,
    inBin: new Map(),
    homes: new Map(),
  };
}

function buildIndex(tree: CardNode): TreeIndex {
  const own = new Map<CardId, IndexEntry>();
  const links: CardNode[] = [];
  const trashIds = new Set<CardId>();
  const walk = (node: CardNode, parentId?: CardId) => {
    own.set(node.id, { node, parentId });
    if (node.type === LINK_TYPE) links.push(node);
    if (node.type === TRASH_TYPE) trashIds.add(node.id);
    for (const child of node.children) walk(child, node.id);
  };
  walk(tree);
  keepCards(own);
  return indexFrom({ own, base: undefined, depth: 0 }, trashIds, links);
}

/**
 * The index of `tree` from the index of a tree it was path-copied from: walks only the nodes that
 * are new objects (an unchanged node object means an unchanged subtree) and the removed subtrees.
 * The new layer is merged into the previous one while that holds under 256 entries, else stacked
 * on it; past 8 stacked layers the tree is indexed in full again.
 * When no card was added, removed, reordered, binned or restored, the numbers are shared with the
 * previous index, and so are the link cards when no link card was touched.
 */
function patchIndex(from: TreeIndex, tree: CardNode): TreeIndex {
  const base = from.entries;
  const merge = base.own.size < 256;
  if (!merge && base.depth >= 8) return buildIndex(tree);
  const own = new Map(merge ? base.own : undefined);
  const seen = new Set<CardId>();
  const changed: CardNode[] = [];
  const removed: CardId[] = [];
  let reshaped = false as boolean;
  let links = false as boolean;
  const trashIds = new Set(from.trashIds);
  const mark = (id: CardId, type: string | undefined, was: string | undefined) => {
    links ||= type === LINK_TYPE || was === LINK_TYPE;
    if (type === TRASH_TYPE) trashIds.add(id);
    else trashIds.delete(id);
  };
  const visit = (node: CardNode, parentId: CardId | undefined) => {
    seen.add(node.id);
    const old = entryOf(base, node.id);
    if (old?.node !== node || old.parentId !== parentId) own.set(node.id, { node, parentId });
    if (old?.node === node) return;
    mark(node.id, node.type, old?.node.type);
    const was = old?.node.children;
    if (was && was !== node.children) {
      changed.push(old.node);
      reshaped ||=
        was.length !== node.children.length ||
        was.some((c, i) => {
          const now = node.children[i];
          return c.id !== now?.id || Boolean(c.binned) !== Boolean(now.binned);
        });
    }
    for (const child of node.children) visit(child, node.id);
  };
  const drop = (node: CardNode) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    own.set(node.id, null);
    removed.push(node.id);
    mark(node.id, undefined, node.type);
    node.children.forEach(drop);
  };
  visit(tree, undefined);
  for (const old of changed) old.children.forEach(drop);
  forgetCards(removed);
  const depth = merge ? base.depth : base.depth + 1;
  const layers = { own, base: merge ? base.base : base, depth };
  if (reshaped) return indexFrom(layers, trashIds);
  return indexFrom(layers, trashIds, links ? undefined : from.links, from.numbers);
}

function indexOf(tree: CardNode): TreeIndex {
  let index = indexCache.get(tree);
  if (!index) {
    const from = bases.get(tree);
    const base = from && indexCache.get(from);
    index = base ? patchIndex(base, tree) : buildIndex(tree);
    bases.delete(tree);
    indexCache.set(tree, index);
  }
  return index;
}

export function selectNode(tree: CardNode, id: CardId): CardNode | undefined {
  return entryOf(indexOf(tree).entries, id)?.node;
}

function parentEntry(index: TreeIndex, entry: IndexEntry): IndexEntry | undefined {
  return entry.parentId === undefined ? undefined : entryOf(index.entries, entry.parentId);
}

function parentOf(index: TreeIndex, id: CardId): CardNode | undefined {
  const entry = entryOf(index.entries, id);
  return entry && parentEntry(index, entry)?.node;
}

/** root..id; [] if id is not found. Same array for the same (tree, id). */
export function selectPath(tree: CardNode, id: CardId): readonly CardNode[] {
  const index = indexOf(tree);
  return cached(index.paths, id, () => {
    const nodes: CardNode[] = [];
    for (let at = entryOf(index.entries, id); at; at = parentEntry(index, at)) nodes.push(at.node);
    return nodes.reverse();
  });
}

export function selectCurrentPath(state: WorkspaceState): readonly CardNode[] {
  return selectPath(state.tree, state.ui.focusId);
}

/**
 * Every card of the link type (spec 04-facts-query §6), in tree order; the same array while no link
 * card changed and no card was added, removed or reordered, so it can key caches of link-derived
 * values.
 */
export function selectLinkCards(tree: CardNode): readonly CardNode[] {
  const index = indexOf(tree);
  if (!index.links) {
    const links: CardNode[] = [];
    const walk = (node: CardNode) => {
      if (node.type === LINK_TYPE) links.push(node);
      node.children.forEach(walk);
    };
    walk(tree);
    index.links = links;
  }
  return index.links;
}

/**
 * The trash card (spec 01-model §2), if the workspace has one. A tree with two (`selectTrashCount`)
 * is only ever refused, never shown.
 */
export function selectTrash(tree: CardNode): CardNode | undefined {
  const [id] = indexOf(tree).trashIds;
  return id === undefined ? undefined : selectNode(tree, id);
}

/** How many trash cards the tree holds: more than one breaks the spec 01-model §3 invariant. */
export function selectTrashCount(tree: CardNode): number {
  return indexOf(tree).trashIds.size;
}

/**
 * The bin card `id` or an ancestor is in (spec 01-model §2 `selectInBin`): the nearest bin item on
 * its path decides, `"trash"` for a direct child of the trash card too; undefined when it is live
 * or missing.
 */
export function selectInBin(tree: CardNode, id: CardId): BinKind | undefined {
  const index = indexOf(tree);
  const bin = cached(index.inBin, id, (): BinKind | "" => {
    const entry = entryOf(index.entries, id);
    const parent = entry && parentEntry(index, entry)?.node;
    if (!entry || !parent) return "";
    if (entry.node.binned) return entry.node.binned.bin;
    if (parent.type === TRASH_TYPE) return "trash";
    return selectInBin(tree, parent.id) ?? "";
  });
  return bin === "" ? undefined : bin;
}

/**
 * The outermost bin item on `id`'s path (the one whose bin is live: an archive inside a trashed
 * card counts as the trash item), if `id` is in a bin.
 */
export function selectBinItem(tree: CardNode, id: CardId): CardNode | undefined {
  if (!selectInBin(tree, id)) return undefined;
  const path = selectPath(tree, id);
  for (let i = 1; i < path.length; i++) {
    const node = path[i];
    if (node && (node.binned || path[i - 1]?.type === TRASH_TYPE)) return node;
  }
  return undefined;
}

/**
 * The card holding bin item `item` (spec 01-model §4): the trash card for a trash item, the
 * archive owner (its parent) for an archive item; undefined for a card that is no bin item.
 */
export function selectBinOf(tree: CardNode, item: CardId): CardNode | undefined {
  const node = selectNode(tree, item);
  const parent = selectParent(tree, item);
  if (!node || !parent) return undefined;
  return node.binned || parent.type === TRASH_TYPE ? parent : undefined;
}

/**
 * The nearest proper ancestor of `id` whose type declares `archive: true` (spec 01-model §2): where
 * `archive` puts the card.
 */
export function selectArchiveOwner(tree: CardNode, id: CardId): CardNode | undefined {
  const path = selectPath(tree, id);
  for (let i = path.length - 2; i >= 0; i--) {
    const node = path[i];
    if (node && isArchiveType(node.type)) return node;
  }
  return undefined;
}

const firstOfTypeCache = new WeakMap<CardNode, Map<string, CardNode | null>>();

/**
 * The first live card of `type` in tree order (spec 02-card-types §2.7 `from`, decision 293):
 * outside the trash and the archives, not a dock; undefined when there is none. Kept per tree
 * object and type, so a read per render costs one walk per workspace change at most, stopped at
 * the first match.
 */
export function selectFirstOfType(tree: CardNode, type: string): CardNode | undefined {
  let byType = firstOfTypeCache.get(tree);
  if (!byType) firstOfTypeCache.set(tree, (byType = new Map<string, CardNode | null>()));
  const known = byType.get(type);
  if (known !== undefined) return known ?? undefined;
  const walk = (node: CardNode): CardNode | undefined => {
    if (node.type === type) return node;
    if (node.type === TRASH_TYPE) return undefined;
    for (const child of liveChildren(node)) {
      const found = walk(child);
      if (found) return found;
    }
    return undefined;
  };
  const found = walk(tree);
  byType.set(type, found ?? null);
  return found;
}

const binItemsCache = new WeakMap<CardNode, readonly CardNode[]>();

/**
 * The items of bin `binId` (spec 01-model §2), in child order: the trash card's children, an
 * archive owner's binned children; empty for any other card.
 */
export function selectBinItems(tree: CardNode, binId: CardId): readonly CardNode[] {
  const bin = selectNode(tree, binId);
  if (!bin) return NO_NODES;
  if (bin.type === TRASH_TYPE) return bin.children;
  if (!isArchiveType(bin.type)) return NO_NODES;
  let items = binItemsCache.get(bin);
  if (!items) {
    items = bin.children.filter((c) => c.binned?.bin === "archive");
    binItemsCache.set(bin, items);
  }
  return items;
}

const NO_NODES: readonly CardNode[] = [];

/** Card `id`'s live children (spec 01-model §2): bin items excluded; empty when it is missing. */
export function selectChildren(tree: CardNode, id: CardId): readonly CardNode[] {
  const node = selectNode(tree, id);
  return node ? liveChildren(node) : NO_NODES;
}

/**
 * The card that locks `id` (spec 01-model §5, decision 158): `id` itself when its type's
 * `locked` holds, else the nearest ancestor whose type has `lockSubtree` and whose `locked`
 * holds; undefined when nothing locks it.
 */
export function selectLockedBy(tree: CardNode, id: CardId): CardId | undefined {
  const path = selectPath(tree, id);
  for (let i = path.length - 1; i >= 0; i--) {
    const node = path[i];
    if (!node) continue;
    const def = getCardType(node.type);
    if (!def?.locked || (i < path.length - 1 && !def.lockSubtree)) continue;
    if (lockOf(node, selectSummary(tree, node.id))) return node.id;
  }
  return undefined;
}

/** Whether card `id` is locked, by its own type or a `lockSubtree` ancestor (spec 01-model §5). */
export function selectLocked(tree: CardNode, id: CardId): boolean {
  return selectLockedBy(tree, id) !== undefined;
}

function numberOf(index: TreeIndex, id: CardId, entry = entryOf(index.entries, id)): string {
  return cached(index.numbers, id, () => {
    const parent = entry && parentEntry(index, entry)?.node;
    if (!parent) return "";
    const at = liveIndexOf(parent, entry.node);
    return at < 0 ? "" : childNumber(numberOf(index, parent.id), at);
  });
}

export function selectDisplayNumber(tree: CardNode, id: CardId): string {
  return numberOf(indexOf(tree), id);
}

export function selectParent(tree: CardNode, id: CardId): CardNode | undefined {
  return parentOf(indexOf(tree), id);
}

const descendantCounts = new WeakMap<CardNode, number>();

export function selectDescendantCount(tree: CardNode, id: CardId): number {
  const node = selectNode(tree, id);
  return node ? countDescendants(node) : 0;
}

function countDescendants(node: CardNode): number {
  const cached = descendantCounts.get(node);
  if (cached !== undefined) return cached;
  let count = 0;
  for (const child of liveChildren(node)) count += 1 + countDescendants(child);
  descendantCounts.set(node, count);
  return count;
}

/** A node's meta, and the numbers map (one per tree shape) it was last checked against. */
interface MetaRecord {
  readonly meta: CardMeta;
  numbers?: Map<CardId, string>;
}

/** One meta cache: records by node, and the last meta per card id. */
interface MetaCache {
  readonly records: WeakMap<CardNode, MetaRecord>;
  readonly last: Map<CardId, CardMeta>;
}

const newMetaCache = (): MetaCache => ({ records: new WeakMap(), last: lastValueMap<CardMeta>() });

/** The metas rollups give `summarize` (`locked`: the card's own lock). */
const rollupMetas = newMetaCache();
/** The metas `selectCardMeta` answers (`locked`: `selectLocked`). */
const publicMetas = newMetaCache();

/**
 * Same object while the card's meta is equal: a new node with the same fields keeps it. Rollups
 * pass the card's own lock (a parent's summary cannot depend on its own lock), `selectCardMeta`
 * the lock `selectLocked` reports; each keeps its own cache, so neither replaces the other's.
 */
function metaRecord(
  node: CardNode,
  number: string,
  locked: boolean,
  cache: MetaCache = rollupMetas,
): MetaRecord {
  const cached = cache.records.get(node);
  if (cached?.meta.number === number && cached.meta.locked === locked) return cached;
  const fresh = cardMetaOf(node, number, locked);
  const prev = cache.last.get(node.id);
  const record = { meta: prev && jsonEqual(prev, fresh) ? prev : fresh };
  cache.records.set(node, record);
  cache.last.set(node.id, record.meta);
  return record;
}

/**
 * A card's meta (spec 01-model §1.2), `locked` as `selectLocked` reports it. A tree with the same
 * numbers map has the same display numbers: no number to look up.
 */
export function selectCardMeta(tree: CardNode, id: CardId): CardMeta | undefined {
  const index = indexOf(tree);
  const entry = entryOf(index.entries, id);
  if (!entry) return undefined;
  const locked = selectLocked(tree, id);
  let record = publicMetas.records.get(entry.node);
  if (record?.numbers !== index.numbers || record.meta.locked !== locked) {
    record = metaRecord(entry.node, numberOf(index, id, entry), locked, publicMetas);
    record.numbers = index.numbers;
  }
  return record.meta;
}

/** A card's summary with what it was computed from, and its entry in the parent's children. */
interface Rollup {
  /** Card-type registry revision: a registration can turn an Unknown type into a known one. */
  readonly revision: number;
  readonly number: string;
  readonly data: unknown;
  readonly children: readonly ChildSummary[];
  /** `env.refs` and `env.matches` it was computed with (`reads`, spec 02-card-types §3). */
  readonly refs: ReadonlyMap<CardId, RefRead> | undefined;
  readonly matches: readonly ChildSummary[] | undefined;
  readonly summary: Summary;
  readonly item: ChildSummary;
  /**
   * This card or a descendant reads cards outside its subtree (`reads`): its inputs are checked
   * again on every read, never trusted by node object alone.
   */
  readonly live: boolean;
  /** The earliest `wakeAt` of the subtree's summaries (spec 04-facts-query §7). */
  readonly wake: string | undefined;
}

const rollupCache = new WeakMap<CardNode, Rollup>();
const lastRollup = lastValueMap<Rollup>();
/** Cards whose rollup is being computed: a reference cycle reads their last summary. */
const computing = new Set<CardId>();

/** Whether an ISO time has passed by the summary clock. */
function isDue(at: string | undefined): boolean {
  return at !== undefined && Date.parse(at) <= Date.parse(summaryNow());
}

/** The earlier of two ISO times (undefined = none). */
function earlier(a: string | undefined, b: string | undefined): string | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return Date.parse(b) < Date.parse(a) ? b : a;
}

/** `next`, or `last` while every entry holds the same object. */
function sameList<T>(last: readonly T[] | undefined, next: readonly T[]): readonly T[] {
  return last?.length === next.length && next.every((item, i) => item === last[i]) ? last : next;
}

/** The references of `node`'s data resolved in `tree`; `last` while every one is the same. */
function refMap(
  tree: CardNode,
  node: CardNode,
  last: ReadonlyMap<CardId, RefRead> | undefined,
): ReadonlyMap<CardId, RefRead> {
  const next = new Map(refsIn(node.data).map((id) => [id, resolveRefIn(tree, id)] as const));
  if (last?.size === next.size && [...next].every(([id, read]) => last.get(id) === read)) {
    return last;
  }
  return next;
}

/**
 * A card's summary and its live children's (spec 02-card-types §3, 04-facts-query §1.2: bin items
 * are in no rollup), cached per node object and display
 * number (`summarize` sees the children's metas, numbers included). An edit replaces only the
 * edited node and its ancestors, so every other subtree is reused, except a subtree that reads
 * outside itself (`live`: references, queries) and one whose `wakeAt` has passed (spec
 * 04-facts-query §7), whose inputs are checked again. For a recomputed node the previous rollup of
 * the same card is the baseline: equal children keep their array, the same data, children and
 * inputs skip `summarize` (unless its `wakeAt` passed), and an equal summary keeps its object, so
 * ancestors above the last changed summary see no new reference. Children's summaries are passed
 * in; a parent never reads child `data`.
 */
function rollupOf(tree: CardNode, node: CardNode, number: string): Rollup {
  const revision = cardTypesRevision();
  const cached = rollupCache.get(node);
  if (
    cached?.revision === revision &&
    cached.number === number &&
    !cached.live &&
    !isDue(cached.wake)
  ) {
    return cached;
  }
  const prev = lastRollup.get(node.id);
  if (computing.has(node.id)) return prev ?? cached ?? bareRollup(node, number, revision);
  computing.add(node.id);
  try {
    return computeRollup(
      tree,
      node,
      number,
      revision,
      prev?.revision === revision ? prev : undefined,
    );
  } finally {
    computing.delete(node.id);
  }
}

/** A stand-in for a card on a reference cycle with no summary yet: an empty one. */
function bareRollup(node: CardNode, number: string, revision: number): Rollup {
  const item = { meta: metaRecord(node, number, false).meta, summary: EMPTY_SUMMARY };
  return {
    revision,
    number,
    data: node.data,
    children: NO_CHILDREN,
    refs: undefined,
    matches: undefined,
    summary: EMPTY_SUMMARY,
    item,
    live: true,
    wake: undefined,
  };
}

function computeRollup(
  tree: CardNode,
  node: CardNode,
  number: string,
  revision: number,
  last: Rollup | undefined,
): Rollup {
  const rollups = rollupChildren(node).map((child, i) =>
    rollupOf(tree, child, child.binned ? "" : childNumber(number, i)),
  );
  const children = sameList(
    last?.children,
    rollups.map((r) => r.item),
  );
  const def = getCardType(node.type);
  const reads = def && dataValid(def, node.data) ? def.reads : undefined;
  const refs = reads?.includes("refs") ? refMap(tree, node, last?.refs) : undefined;
  const matches = reads?.includes("query")
    ? sameList(last?.matches, queryMatches(tree, node.id))
    : undefined;
  const reuse =
    last &&
    last.data === node.data &&
    last.children === children &&
    last.refs === refs &&
    last.matches === matches &&
    !isDue(last.summary.wakeAt);
  let summary: Summary;
  if (reuse) {
    summary = last.summary;
  } else {
    const env = {
      now: summaryNow(),
      ...(refs ? { refs } : {}),
      ...(matches ? { matches } : {}),
    };
    const fresh = summarizeCard(node, children, env);
    summary = last && jsonEqual(last.summary, fresh) ? last.summary : fresh;
  }
  const meta = metaRecord(node, number, lockOf(node, summary)).meta;
  const item = last?.item.meta === meta && last.summary === summary ? last.item : { meta, summary };
  const rollup: Rollup = {
    revision,
    number,
    data: node.data,
    children,
    refs,
    matches,
    summary,
    item,
    live: !!reads?.length || rollups.some((r) => r.live),
    wake: rollups.reduce((at, r) => earlier(at, r.wake), summary.wakeAt),
  };
  rollupCache.set(node, rollup);
  lastRollup.set(node.id, rollup);
  return rollup;
}

/**
 * The children a card's summary reads (spec 04-facts-query §1.2): its live children; the trash
 * card's are its items, which it counts (its summary carries no facts, so they reach no rollup
 * above it).
 */
function rollupChildren(node: CardNode): readonly CardNode[] {
  return node.type === TRASH_TYPE ? node.children : liveChildren(node);
}

const EMPTY_SUMMARY: Summary = {};
const NO_CHILDREN: readonly ChildSummary[] = [];

/** The rollup of card `id` in `tree`, if it exists. */
function rollupIn(tree: CardNode, id: CardId): Rollup | undefined {
  const index = indexOf(tree);
  const entry = entryOf(index.entries, id);
  return entry && rollupOf(tree, entry.node, numberOf(index, id, entry));
}

export function selectSummary(tree: CardNode, id: CardId): Summary {
  return rollupIn(tree, id)?.summary ?? EMPTY_SUMMARY;
}

/**
 * The children's metas and summaries (spec 04-facts-query §1.2); the same array while none of them
 * changed.
 */
export function selectChildSummaries(tree: CardNode, id: CardId): readonly ChildSummary[] {
  return rollupIn(tree, id)?.children ?? NO_CHILDREN;
}

/**
 * Whether card `id`'s subtree has summaries that can change without an edit inside it: a type
 * that reads cards outside itself (`reads`, spec 02-card-types §3) or a summary with a `wakeAt`
 * (spec 04-facts-query §7). Per-node caches of summary-derived values (query matches) must not
 * trust its node objects.
 */
export function selectVolatile(tree: CardNode, id: CardId): boolean {
  const rollup = rollupIn(tree, id);
  return !!rollup && (rollup.live || rollup.wake !== undefined);
}

/** A card whose summary asks to be recomputed (spec 04-facts-query §7): its id and `wakeAt`. */
export interface Wakeup {
  readonly id: CardId;
  readonly at: string;
}

const wakeupsCache = new WeakMap<CardNode, readonly Wakeup[]>();

/**
 * Every card of `tree` whose summary has a `wakeAt`, earliest first (spec 04-facts-query §7); bin
 * items are not woken. Memoised per tree object until the earliest is due, since the summary then
 * recomputed may ask for a later one; only subtrees with a `wakeAt` are walked.
 */
export function selectWakeups(tree: CardNode): readonly Wakeup[] {
  const known = wakeupsCache.get(tree);
  if (known && !isDue(known[0]?.at)) return known;
  const index = indexOf(tree);
  const out: Wakeup[] = [];
  const walk = (node: CardNode) => {
    const rollup = rollupOf(tree, node, numberOf(index, node.id));
    if (rollup.wake === undefined) return;
    if (rollup.summary.wakeAt !== undefined) out.push({ id: node.id, at: rollup.summary.wakeAt });
    liveChildren(node).forEach(walk);
  };
  walk(tree);
  out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  wakeupsCache.set(tree, out);
  return out;
}

/**
 * Where Zoom out (button or Escape) goes: the focused card's parent, if it may resize (spec
 * 05-shell §4.8); past every docked ancestor (in any slot) to the first that is not docked, since a
 * docked card is never the stage card (spec 05-shell §1.4).
 */
export function selectZoomOutTarget(state: WorkspaceState): CardId | undefined {
  const node = selectNode(state.tree, state.ui.focusId);
  if (!node || !capabilitiesOf(node).canResize) return undefined;
  let parent = selectParent(state.tree, node.id);
  while (parent && selectDockSlot(state, parent.id) !== undefined) {
    parent = selectParent(state.tree, parent.id);
  }
  return parent?.id;
}

/**
 * Whether card `id` may be docked (spec 05-shell §1.4): it exists, is not root (which holds every
 * stage card), is not in a bin, is not a leaf (spec 05-shell §2.10) and has `canDock`.
 */
export function selectDockable(tree: CardNode, id: CardId): boolean {
  const node = selectNode(tree, id);
  return (
    !!node &&
    !!selectParent(tree, id) &&
    !selectInBin(tree, id) &&
    !isLeafType(node.type) &&
    capabilitiesOf(node).canDock
  );
}

/**
 * The card a focus on `id` puts on the stage (spec 01-model §3, 05-shell §2.10): a leaf's parent (a
 * leaf is never the stage card, decision 156), else `id` itself.
 */
export function selectStageCard(tree: CardNode, id: CardId): CardId {
  const node = selectNode(tree, id);
  if (!node) return id;
  if (isLeafType(node.type) || node.type === "dock") {
    return selectParent(tree, id)?.id ?? ROOT_ID;
  }
  return id;
}

/**
 * The dock slot card `id` is in (spec 05-shell §1.4, decisions 239, 247): `side` or `bottom` when
 * it is the card the slot shows (`ui.dockedCardId`, `ui.bottomDockedCardId`) or, given the tree, a
 * tab of that slot's dock card; undefined when it is not docked.
 */
export function selectDockSlot(
  uiOrState: WorkspaceState | Pick<UiState, "dockedCardId" | "bottomDockedCardId">,
  id: CardId,
  treeNode?: CardNode,
): DockPosition | undefined {
  const tree = "tree" in uiOrState ? uiOrState.tree : treeNode;
  const ui = "ui" in uiOrState ? uiOrState.ui : uiOrState;
  if (ui.dockedCardId === id) return "side";
  if (ui.bottomDockedCardId === id) return "bottom";
  if (!tree) return undefined;
  for (const position of ["side", "bottom"] as const) {
    const dock = tree.children.find(
      (c) => c.id === (position === "bottom" ? DOCK_BOTTOM_ID : DOCK_SIDE_ID),
    );
    if (dock?.children.some((c) => linkTargetId(c) === id)) return position;
  }
  return undefined;
}

/** The `ui` field that names the card in each dock slot. */
export const DOCKED_KEY = { side: "dockedCardId", bottom: "bottomDockedCardId" } as const;

/** The card in the dock slot `position`, if any. */
export function selectDocked(
  ui: Pick<UiState, "dockedCardId" | "bottomDockedCardId">,
  position: DockPosition,
): CardId | undefined {
  return ui[DOCKED_KEY[position]];
}

/**
 * Whether `ui` may keep the card docked in `position` (spec 05-shell §1.4): one is docked there, it
 * is not the focus and it is still dockable (`selectDockable`). Load and every tree change drop it
 * otherwise.
 */
export function keepsDock(
  tree: CardNode,
  ui: Pick<UiState, "focusId" | "dockedCardId" | "bottomDockedCardId">,
  position: DockPosition = "side",
): boolean {
  const id = selectDocked(ui, position);
  return id !== undefined && id !== ui.focusId && selectDockable(tree, id);
}

/**
 * Effective shell layout (spec 05-shell §1.2): the user's choice when the developer allows changing
 * it and one was made, else the developer's default. Shells never read `ui.shellLayout` directly.
 */
export function selectShellLayout(state: WorkspaceState, layout: LayoutOptions): ShellLayout {
  return (layout.userCanChange ? state.ui.shellLayout : undefined) ?? layout.default;
}

/**
 * Save and sync status (spec 06-persistence-sync §1.1); `SAVED_STATUS` until the persistence loop
 * sets one.
 */
export function selectSyncStatus(state: WorkspaceState): SyncStatus {
  return state.sync ?? SAVED_STATUS;
}

/**
 * The theme in effect (spec 05-shell §6.3): `ui.theme`, or for `system` the device's colour scheme
 * (`systemTheme`, unset = `dark`). What the `dark` class, `ctx.theme.mode` and
 * `chlorofil-theme-change` follow.
 */
export function selectThemeMode(state: WorkspaceState): ThemeMode {
  const { theme } = state.ui;
  return theme === "system" ? (state.systemTheme ?? "dark") : theme;
}

/**
 * Whether the persisted state was last measured over the size warning threshold (spec 05-shell
 * §10).
 */
export function selectOversize(state: WorkspaceState): boolean {
  return state.oversize ?? false;
}

/**
 * The persisted navigation panel state (spec 05-shell §1.2): unset = closed in `cards`, open in
 * `classic`. The `classic` overlay below 1024px has its own, shell-local state (core/panel.ts).
 */
export function selectPanelOpen(state: WorkspaceState, layout: LayoutOptions): boolean {
  return state.ui.panelVisible ?? selectShellLayout(state, layout) === "classic";
}

/**
 * Separator of a home path or location line ("Root › Clients › Acme", spec 05-shell §2.3, §2.7).
 */
export const PATH_SEPARATOR = " › ";

/**
 * Titles of root..parent of `id`, joined ("" for root): the switcher's location line (spec 05-shell
 * §2.7).
 */
export function selectLocation(tree: CardNode, id: CardId): string {
  const parent = selectParent(tree, id);
  return parent ? selectHomePath(tree, parent.id) : "";
}

/**
 * Titles of root..`id`, joined: the home path, a panel row's tooltip (spec 05-shell §2.3). Kept per
 * tree and built from the parent's, so many cards under one branch (the trash's "From …") share the
 * work.
 */
export function selectHomePath(tree: CardNode, id: CardId): string {
  const index = indexOf(tree);
  return cached(index.homes, id, () => {
    const parent = parentOf(index, id);
    const head = parent ? selectHomePath(tree, parent.id) + PATH_SEPARATOR : "";
    return head + (selectNode(tree, id)?.title ?? "");
  });
}

/**
 * The non-leaf sibling `offset` places from `id` in child order (spec 05-shell §2.6, §2.10), no
 * wrap: `undefined` for the root or past either end.
 */
export function selectSibling(tree: CardNode, id: CardId, offset: number): CardNode | undefined {
  const parent = selectParent(tree, id);
  if (!parent) return undefined;
  const stops = liveChildren(parent).filter((c) => c.id === id || !isLeafType(c.type));
  const at = stops.findIndex((c) => c.id === id);
  return stops[at + offset];
}

/** One row of a navigation panel tree (spec 05-shell §2.3): the ARIA tree attributes it carries. */
export interface TreeRow {
  readonly node: CardNode;
  /** aria-level, 1 = root (Cards) or every row (Pinned, Recent). */
  readonly level: number;
  /** aria-setsize. */
  readonly setSize: number;
  /** aria-posinset, 1-based. */
  readonly posInSet: number;
  readonly parentId: CardId | undefined;
  /** aria-expanded; undefined = the row cannot expand here (a leaf, or a Pinned/Recent row). */
  readonly expanded: boolean | undefined;
}

const rowsCache = new WeakMap<
  CardNode,
  { expandedRows: readonly CardId[]; revision: number; rows: readonly TreeRow[] }
>();

/** A card's children that are tree rows: every live child but the leaves (decision 156). */
export function selectRowChildren(node: CardNode): readonly CardNode[] {
  const live = liveChildren(node).filter((c) => c.type !== "dock");
  return live.some((c) => isLeafType(c.type)) ? live.filter((c) => !isLeafType(c.type)) : live;
}

/**
 * Rows of the Cards tree (spec 05-shell §2.3): the root (always expanded, no chevron) and every
 * child of an expanded row, in order. Only expanded rows are built (spec 05-shell §10). Bin items
 * are no rows: they show only in their bin's view (spec 05-shell §4.6, §4.7). Leaf cards are no
 * rows (spec 05-shell §2.10): a card whose children are all leaves has no chevron, and set sizes
 * count the rows only.
 */
export function selectVisibleTreeRows(
  tree: CardNode,
  expandedRows: readonly CardId[],
): readonly TreeRow[] {
  const revision = cardTypesRevision();
  const cached = rowsCache.get(tree);
  if (cached?.expandedRows === expandedRows && cached.revision === revision) {
    return cached.rows;
  }
  const open = new Set(expandedRows);
  const rows: TreeRow[] = [];
  const walk = (
    node: CardNode,
    level: number,
    parent: CardNode | undefined,
    at: number,
    size: number,
  ) => {
    const children = selectRowChildren(node);
    const expanded = children.length > 0 ? !parent || open.has(node.id) : undefined;
    rows.push({
      node,
      level,
      setSize: size,
      posInSet: at + 1,
      parentId: parent?.id,
      expanded,
    });
    if (expanded) {
      children.forEach((child, i) => walk(child, level + 1, node, i, children.length));
    }
  };
  walk(tree, 1, undefined, 0, 1);
  rowsCache.set(tree, { expandedRows, revision, rows });
  return rows;
}

/**
 * Flat rows (level 1) of the first `limit` cards named by `ids` that exist, memoised on
 * (tree, ids).
 */
function flatRows(
  limit = Infinity,
): (tree: CardNode, ids: readonly CardId[]) => readonly TreeRow[] {
  const cache = new WeakMap<CardNode, { ids: readonly CardId[]; rows: readonly TreeRow[] }>();
  return (tree, ids) => {
    const cached = cache.get(tree);
    if (cached?.ids === ids) return cached.rows;
    const nodes = ids.flatMap((id) => selectNode(tree, id) ?? []).slice(0, limit);
    const rows = nodes.map((node, i) => ({
      node,
      level: 1,
      setSize: nodes.length,
      posInSet: i + 1,
      parentId: undefined,
      expanded: undefined,
    }));
    cache.set(tree, { ids, rows });
    return rows;
  };
}

/** Recent cards the panel lists (spec 05-shell §2.3): the first 5 of `ui.recent`. */
export const PANEL_RECENT = 5;

const pinnedRows = flatRows();
const recentRows = flatRows(PANEL_RECENT);

/** The Pinned section's rows, in the user's order (spec 05-shell §2.3). */
export function selectPinnedRows(state: WorkspaceState): readonly TreeRow[] {
  return pinnedRows(state.tree, state.ui.pinned);
}

/**
 * The Recent section's rows: the first `PANEL_RECENT` of `ui.recent` (spec 05-shell §2.3, §2.9).
 */
export function selectRecentRows(state: WorkspaceState): readonly TreeRow[] {
  return recentRows(state.tree, state.ui.recent);
}
