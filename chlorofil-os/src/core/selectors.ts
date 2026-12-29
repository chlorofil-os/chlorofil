/**
 * Selectors (spec 01-model §2): pure, and memoised so equal inputs return the same reference, which
 * bindings rely on (React's useSyncExternalStore needs a cached snapshot). Updates are immutable
 * and path-copying, so caches keyed on node objects stay valid.
 */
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
import { forgetCards, keepCards, kept, lastOr, lastValueMap } from "./lastValues";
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

/** Card id → entry, as layers: `own` (null: removed) over `base`. */
interface Layers {
  readonly own: Map<CardId, IndexEntry | null>;
  readonly base: Layers | undefined;
  readonly depth: number;
}

interface TreeIndex {
  readonly entries: Layers;
  /** At most one in a valid tree. */
  readonly trashIds: ReadonlySet<CardId>;
  /** In tree order, built on first use after an edit. */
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

/** `parent` is the parent's number ("" for root). */
export function childNumber(parent: string, index: number): string {
  return parent ? `${parent}.${index + 1}` : `${index + 1}`;
}

const indexCache = new WeakMap<CardNode, TreeIndex>();
/** For a tree an edit made, the indexed tree it was path-copied from. */
const bases = new WeakMap<CardNode, CardNode>();

/**
 * Records that `next` was path-copied from `prev` (core/tree.ts), so its index is patched from the
 * nearest indexed tree instead of rebuilt.
 */
export function noteEdit(next: CardNode, prev: CardNode): void {
  const base = indexCache.has(prev) ? prev : bases.get(prev);
  if (base) bases.set(next, base);
}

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
 * The index of `tree` from that of a tree it was path-copied from: walks only the new node objects
 * (an unchanged object means an unchanged subtree) and the removed subtrees. The new layer is
 * merged into the previous one while that holds under 256 entries, else stacked on it; past 8
 * layers the tree is indexed in full again. Numbers are shared with the previous index when no card
 * was added, removed, reordered, binned or restored, and so are the link cards when no link card
 * was touched.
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

/** Root..id; [] if id is not found. Same array for the same (tree, id). */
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
 * Every card of the link type, in tree order; the same array while no link card changed and no card
 * was added, removed or reordered, so it can key caches of link-derived values.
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

/** The trash card, if there is one. A tree with two is only ever refused, never shown. */
export function selectTrash(tree: CardNode): CardNode | undefined {
  const [id] = indexOf(tree).trashIds;
  return id === undefined ? undefined : selectNode(tree, id);
}

/** More than one breaks the spec 01-model §3 invariant. */
export function selectTrashCount(tree: CardNode): number {
  return indexOf(tree).trashIds.size;
}

/**
 * The bin card `id` or an ancestor is in; the nearest bin item on its path decides. Undefined when
 * it is live or missing.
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
 * The outermost bin item on `id`'s path, the one whose bin is live: an archive inside a trashed
 * card counts as the trash item.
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
 * The card holding bin item `item`: the trash card, or the archive owner; undefined for a card that
 * is no bin item.
 */
export function selectBinOf(tree: CardNode, item: CardId): CardNode | undefined {
  const node = selectNode(tree, item);
  const parent = selectParent(tree, item);
  if (!node || !parent) return undefined;
  return node.binned || parent.type === TRASH_TYPE ? parent : undefined;
}

/**
 * The nearest proper ancestor whose type declares `archive: true`: where `archive` puts the card.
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
 * The first live card of `type` in tree order. Kept per tree object and type, so a read per render
 * costs at most one walk per workspace change.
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
 * The trash card's children or an archive owner's binned children, in child order; empty for any
 * other card.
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

export function selectChildren(tree: CardNode, id: CardId): readonly CardNode[] {
  const node = selectNode(tree, id);
  return node ? liveChildren(node) : NO_NODES;
}

/**
 * The card that locks `id`: `id` itself when its type's `locked` holds, else the nearest ancestor
 * whose type has `lockSubtree` and whose `locked` holds.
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

/** `numbers`: the numbers map (one per tree shape) the meta was last checked against. */
interface MetaRecord {
  readonly meta: CardMeta;
  numbers?: Map<CardId, string>;
}

/** Records by node, and the last meta per card id. */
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
 * pass the card's own lock (a parent's summary cannot depend on its own lock), `selectCardMeta` the
 * lock `selectLocked` reports; two caches, so neither replaces the other's.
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
  const record = { meta: kept(cache.last, node.id, fresh) };
  cache.records.set(node, record);
  return record;
}

/**
 * A card's meta, `locked` as `selectLocked` reports it. A tree with the same numbers map has the
 * same display numbers: no number to look up.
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

interface Rollup {
  /** A registration can turn an Unknown type into a known one. */
  readonly revision: number;
  readonly number: string;
  readonly data: unknown;
  readonly children: readonly ChildSummary[];
  /** `env.refs` and `env.matches` it was computed with. */
  readonly refs: ReadonlyMap<CardId, RefRead> | undefined;
  readonly matches: readonly ChildSummary[] | undefined;
  readonly summary: Summary;
  readonly item: ChildSummary;
  /**
   * This card or a descendant reads cards outside its subtree (`reads`): its inputs are checked
   * again on every read, never trusted by node object alone.
   */
  readonly live: boolean;
  /** The earliest `wakeAt` of the subtree's summaries. */
  readonly wake: string | undefined;
}

const rollupCache = new WeakMap<CardNode, Rollup>();
const lastRollup = lastValueMap<Rollup>();
/** Cards whose rollup is being computed: a reference cycle reads their last summary. */
const computing = new Set<CardId>();

function isDue(at: string | undefined): boolean {
  return at !== undefined && Date.parse(at) <= Date.parse(summaryNow());
}

function earlier(a: string | undefined, b: string | undefined): string | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return Date.parse(b) < Date.parse(a) ? b : a;
}

function sameList<T>(last: readonly T[] | undefined, next: readonly T[]): readonly T[] {
  return last?.length === next.length && next.every((item, i) => item === last[i]) ? last : next;
}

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
 * Cached per node object and display number (`summarize` sees the children's numbers). `live` and
 * due rollups are checked again on every read. Equal children, inputs and results keep their
 * object, so ancestors above the last changed summary see no change (spec 04-facts-query §1.2).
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

/** A stand-in for a card on a reference cycle with no summary yet. */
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
    summary = lastOr(last?.summary, summarizeCard(node, children, env));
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
 * The children a card's summary reads; the trash card counts its items (its summary carries no
 * facts, so they reach no rollup above it).
 */
function rollupChildren(node: CardNode): readonly CardNode[] {
  return node.type === TRASH_TYPE ? node.children : liveChildren(node);
}

const EMPTY_SUMMARY: Summary = {};
const NO_CHILDREN: readonly ChildSummary[] = [];

function rollupIn(tree: CardNode, id: CardId): Rollup | undefined {
  const index = indexOf(tree);
  const entry = entryOf(index.entries, id);
  return entry && rollupOf(tree, entry.node, numberOf(index, id, entry));
}

export function selectSummary(tree: CardNode, id: CardId): Summary {
  return rollupIn(tree, id)?.summary ?? EMPTY_SUMMARY;
}

/** The same array while no child's meta or summary changed. */
export function selectChildSummaries(tree: CardNode, id: CardId): readonly ChildSummary[] {
  return rollupIn(tree, id)?.children ?? NO_CHILDREN;
}

/**
 * Whether card `id`'s subtree has summaries that can change without an edit inside it (`reads`,
 * `wakeAt`): per-node caches of summary-derived values must not trust its node objects.
 */
export function selectVolatile(tree: CardNode, id: CardId): boolean {
  const rollup = rollupIn(tree, id);
  return !!rollup && (rollup.live || rollup.wake !== undefined);
}

/** A card whose summary asks to be recomputed. */
export interface Wakeup {
  readonly id: CardId;
  readonly at: string;
}

const wakeupsCache = new WeakMap<CardNode, readonly Wakeup[]>();

/**
 * Every card whose summary has a `wakeAt`, earliest first; bin items are not woken. Memoised per
 * tree object until the earliest is due, since the summary then recomputed may ask for a later one.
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
 * Where Zoom out goes: the focused card's parent, if the card may resize; past every docked
 * ancestor, since a docked card is never the stage card (spec 05-shell §1.4).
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

/** Not root (which holds every stage card), not in a bin, not a leaf, and `canDock`. */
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
 * The card a focus on `id` puts on the stage: the parent of a leaf or a dock card, else `id`
 * itself.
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
 * The dock slot that shows card `id` or, given the tree, whose dock card has it as a tab; undefined
 * when it is not docked.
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

export function selectDocked(
  ui: Pick<UiState, "dockedCardId" | "bottomDockedCardId">,
  position: DockPosition,
): CardId | undefined {
  return ui[DOCKED_KEY[position]];
}

/** Whether `ui` may keep the card docked in `position`: it is not the focus and still dockable. */
export function keepsDock(
  tree: CardNode,
  ui: Pick<UiState, "focusId" | "dockedCardId" | "bottomDockedCardId">,
  position: DockPosition = "side",
): boolean {
  const id = selectDocked(ui, position);
  return id !== undefined && id !== ui.focusId && selectDockable(tree, id);
}

/**
 * The user's choice when the developer allows changing it and one was made, else the developer's
 * default. Shells never read `ui.shellLayout` directly.
 */
export function selectShellLayout(state: WorkspaceState, layout: LayoutOptions): ShellLayout {
  return (layout.userCanChange ? state.ui.shellLayout : undefined) ?? layout.default;
}

export function selectSyncStatus(state: WorkspaceState): SyncStatus {
  return state.sync ?? SAVED_STATUS;
}

/**
 * The theme in effect, `system` resolved: what the `dark` class, `ctx.theme.mode` and
 * `chlorofil-theme-change` follow.
 */
export function selectThemeMode(state: WorkspaceState): ThemeMode {
  const { theme } = state.ui;
  return theme === "system" ? (state.systemTheme ?? "dark") : theme;
}

/** Whether the persisted state was last measured over the size warning threshold. */
export function selectOversize(state: WorkspaceState): boolean {
  return state.oversize ?? false;
}

/**
 * Unset = closed in `cards`, open in `classic`. The `classic` overlay below 1024px has its own,
 * shell-local state (core/panel.ts).
 */
export function selectPanelOpen(state: WorkspaceState, layout: LayoutOptions): boolean {
  return state.ui.panelVisible ?? selectShellLayout(state, layout) === "classic";
}

/** Separator of a home path or location line ("Root › Clients › Acme"). */
export const PATH_SEPARATOR = " › ";

/** Titles of root..parent of `id`, joined ("" for root). */
export function selectLocation(tree: CardNode, id: CardId): string {
  const parent = selectParent(tree, id);
  return parent ? selectHomePath(tree, parent.id) : "";
}

/**
 * Titles of root..`id`, joined. Built from the parent's, so many cards under one branch (the
 * trash's "From …") share the work.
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
 * The non-leaf sibling `offset` places from `id` in child order, no wrap: `undefined` for the root
 * or past either end.
 */
export function selectSibling(tree: CardNode, id: CardId, offset: number): CardNode | undefined {
  const parent = selectParent(tree, id);
  if (!parent) return undefined;
  const stops = liveChildren(parent).filter((c) => c.id === id || !isLeafType(c.type));
  const at = stops.findIndex((c) => c.id === id);
  return stops[at + offset];
}

/** One row of a navigation panel tree: the ARIA tree attributes it carries. */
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

/** Every live child but the leaves. */
export function selectRowChildren(node: CardNode): readonly CardNode[] {
  const live = liveChildren(node).filter((c) => c.type !== "dock");
  return live.some((c) => isLeafType(c.type)) ? live.filter((c) => !isLeafType(c.type)) : live;
}

/**
 * Rows of the Cards tree (spec 05-shell §2.3): the root (always expanded, no chevron) and every
 * child of an expanded row, in order. A card whose children are all leaves has no chevron, and set
 * sizes count the rows only.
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

/** Flat rows (level 1) of the first `limit` cards of `ids` that exist, memoised on (tree, ids). */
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

/** How many of `ui.recent` the panel lists. */
export const PANEL_RECENT = 5;

const pinnedRows = flatRows();
const recentRows = flatRows(PANEL_RECENT);

export function selectPinnedRows(state: WorkspaceState): readonly TreeRow[] {
  return pinnedRows(state.tree, state.ui.pinned);
}

export function selectRecentRows(state: WorkspaceState): readonly TreeRow[] {
  return recentRows(state.tree, state.ui.recent);
}
