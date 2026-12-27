/**
 * Path-copying edits of the card tree (spec 01-model §3), shared by the reducer: every function
 * returns a new tree that keeps the identity of each untouched subtree (selector caches stay
 * valid), or the same tree when nothing changed. Batched: one walk per edit, however many cards it
 * changes. Pure, no framework.
 */
import {
  type CardId,
  type CardNode,
  type CardSnapshot,
  capabilitiesOf,
  createdStamps,
  DOCK_TYPE,
  liveChildren,
  ROOT_ID,
  type Stamp,
} from "./model";
import { repointRefs } from "./refs";
import { dataValid, getCardType } from "./registry";
import { noteEdit, selectNode, selectParent, selectPath } from "./selectors";

/** A change of one card: its new node from the current one. */
export type NodeChange = (node: CardNode) => CardNode;

/**
 * Applies every change in one walk that copies only the paths to the changed cards, found with the
 * index of `tree` itself (never of an intermediate tree). A change gets its node with any changed
 * descendants already in place. Returns `tree` if nothing changed.
 */
export function updateNodes(tree: CardNode, changes: ReadonlyMap<CardId, NodeChange>): CardNode {
  const onPath = new Set<CardNode>();
  for (const id of changes.keys()) for (const n of selectPath(tree, id)) onPath.add(n);
  const copy = (node: CardNode): CardNode => {
    let children: CardNode[] | undefined;
    node.children.forEach((child, i) => {
      const next = onPath.has(child) ? copy(child) : child;
      if (next !== child) (children ??= [...node.children])[i] = next;
    });
    const next = children ? { ...node, children } : node;
    return changes.get(node.id)?.(next) ?? next;
  };
  const next = onPath.has(tree) ? copy(tree) : tree;
  noteEdit(next, tree);
  return next;
}

/**
 * Replaces the node `id` with `fn(node)` and copies only its ancestors. Returns `tree` if nothing
 * changed.
 */
export function updateNode(tree: CardNode, id: CardId, fn: NodeChange): CardNode {
  return updateNodes(tree, new Map([[id, fn]]));
}

/**
 * `tree` with card `id`, as `fn` makes it, taken from its parent and put at `index` among
 * `parentId`'s children (`insertAt`; with `raw` the position in the whole child list, as a
 * snapshot records it), counted after the removal, in one walk: remove and insert without
 * indexing the tree in between. `tree` itself when `id` has no parent.
 */
export function moveNode(
  tree: CardNode,
  id: CardId,
  parentId: CardId,
  index: number,
  fn: NodeChange,
  raw = false,
): CardNode {
  const node = selectNode(tree, id);
  const from = selectParent(tree, id);
  if (!node || !from) return tree;
  const moved = fn(node);
  const remove = removeChild(id);
  const put = raw ? insertRaw : insertAt;
  const insert = (p: CardNode) => ({ ...p, children: put(p.children, index, moved) });
  const changes = new Map([[from.id, remove]]);
  return updateNodes(
    tree,
    changes.set(parentId, from.id === parentId ? (p) => insert(remove(p)) : insert),
  );
}

/** `ids` with `id` moved or inserted at `index` (clamped to the end). */
export function placeAt(ids: readonly CardId[], id: CardId, index: number): readonly CardId[] {
  const rest = ids.filter((other) => other !== id);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id);
  return rest;
}

/**
 * `children` with `node` inserted (spec 01-model §4): a bin item at the end; a live card at
 * `index` among the live children (clamped; dock cards are not counted, as in `liveChildren`), so
 * it lands before the bin items.
 */
export function insertAt(children: readonly CardNode[], index: number, node: CardNode): CardNode[] {
  if (node.binned) return [...children, node];
  let live = 0;
  let at = 0;
  for (let i = 0; i < children.length; i++) {
    if (children[i]?.binned || children[i]?.type === DOCK_TYPE) continue;
    if (live === index) return insertRaw(children, i, node);
    live += 1;
    at = i + 1;
  }
  return insertRaw(children, at, node);
}

/** `children` with `node` inserted at raw position `index` (clamped to the end). */
export function insertRaw(
  children: readonly CardNode[],
  index: number,
  node: CardNode,
): CardNode[] {
  const next = [...children];
  next.splice(Math.min(index, next.length), 0, node);
  return next;
}

/** The change that takes child `id` out of a card's children. */
const removeChild =
  (id: CardId): NodeChange =>
  (p) => ({ ...p, children: p.children.filter((c) => c.id !== id) });

/** `tree` without the subtree `id`; undefined if `id` is the root or does not exist. */
export function removeSubtree(tree: CardNode, id: CardId): CardNode | undefined {
  const parent = selectParent(tree, id);
  return parent && updateNode(tree, parent.id, removeChild(id));
}

/** Ancestors of `id` (root first), excluding `id` itself. */
export function ancestorIds(tree: CardNode, id: CardId): CardId[] {
  return selectPath(tree, id)
    .slice(0, -1)
    .map((n) => n.id);
}

/**
 * Writes one snapshot: updates an existing card (moving it if its parent or index differ) or
 * inserts a new childless card. With `stamp` the card's `updatedAt` / `updatedBy` are the stamp's
 * (undo and history restore change the card now); without it the snapshot's (sync, which writes
 * what the server recorded). Undefined when it would break a spec 01-model §3 invariant: only the
 * root has no parent and it never moves; a move follows `move`'s rules (never into itself or a
 * descendant, never if `canMove` is off, except into or out of a bin, which is a trash, an archive
 * or a restore). `index` is the raw position among all children, bin items included.
 */
function applySnapshot(tree: CardNode, record: CardSnapshot, stamp?: Stamp): CardNode | undefined {
  const existing = selectNode(tree, record.id);
  const fields = {
    title: record.title,
    autoTitle: record.autoTitle,
    type: record.type,
    data: record.data,
    capabilities: record.capabilities,
    createdAt: record.createdAt,
    createdBy: record.createdBy,
    updatedAt: stamp?.at ?? record.updatedAt,
    updatedBy: stamp?.by ?? record.updatedBy,
  };
  const write = ({ binned: _binned, tile: _tile, ...n }: CardNode): CardNode => ({
    ...n,
    ...fields,
    ...(record.tile ? { tile: record.tile } : {}),
    ...(record.binned ? { binned: record.binned } : {}),
  });
  if (record.parentId === null || record.id === ROOT_ID) {
    if (record.id !== ROOT_ID || record.parentId !== null || !existing) return undefined;
    return updateNode(tree, record.id, write);
  }
  const parentId = record.parentId;
  if (!existing) {
    const node = write({ id: record.id, ...fields, children: [] });
    return updateNode(tree, parentId, (p) => ({
      ...p,
      children: insertRaw(p.children, record.index, node),
    }));
  }
  const parent = selectParent(tree, record.id);
  if (parent?.id === parentId && parent.children[record.index] === existing) {
    return updateNode(tree, record.id, write);
  }
  const binning = !existing.binned !== !record.binned;
  if (!capabilitiesOf(existing).canMove && !binning) return undefined;
  if (selectPath(tree, parentId).some((n) => n.id === record.id)) return undefined;
  return moveNode(tree, record.id, parentId, record.index, write, true);
}

/**
 * `applyRecords` (spec 01-model §3): removes `deletes` with their subtrees, then writes `upserts`
 * parent first, each parent's children in ascending index. Undefined (reject all) on any violation.
 */
export function applyRecords(
  tree: CardNode,
  upserts: readonly CardSnapshot[],
  deletes: readonly CardId[],
  stamp?: Stamp,
): CardNode | undefined {
  let next: CardNode | undefined = tree;
  for (const id of deletes) {
    next = removeSubtree(next, id);
    if (!next) return undefined;
  }
  let pending = upserts;
  while (pending.length > 0) {
    const current: CardNode = next;
    const ready = pending.filter((r) => r.parentId === null || selectNode(current, r.parentId));
    if (ready.length === 0) return undefined;
    for (const record of [...ready].sort((a, b) => a.index - b.index)) {
      next = applySnapshot(next, record, stamp);
      if (!next) return undefined;
    }
    pending = pending.filter((r) => !ready.includes(r));
  }
  return next;
}

/**
 * The data a copy of `node` gets (spec 05-shell §4.9): for a registered type with valid data, its
 * `copyData` (which must return valid data) else a structural clone; other data cloned as is.
 * Undefined when `copyData` throws or returns invalid data.
 */
function copiedData(node: CardNode): { readonly data: unknown } | undefined {
  const def = getCardType(node.type);
  if (!def?.copyData || !dataValid(def, node.data)) return { data: structuredClone(node.data) };
  try {
    const data = def.copyData(node.data);
    return dataValid(def, data) ? { data } : undefined;
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

/**
 * A deep copy of `source` (spec 05-shell §4.9, 01-model §7): same nesting, order, types, titles,
 * `autoTitle` and capabilities, bin items left out (a copied archive owner starts with an empty
 * archive, spec 01-model §4), the id `ids` maps each card to, new meta stamps, data from
 * `copiedData` with every reference whose target lies inside the subtree pointed at that target's
 * copy (links included). Undefined (copy nothing) when any data fails or a card has no new id.
 */
export function copySubtree(
  source: CardNode,
  ids: Readonly<Record<CardId, CardId>>,
  stamp: Stamp,
): CardNode | undefined {
  const copyOf = (id: CardId) => (Object.hasOwn(ids, id) ? ids[id] : undefined);
  const clone = (node: CardNode): CardNode | undefined => {
    const copied = copiedData(node);
    const id = copyOf(node.id);
    if (!copied || id === undefined) return undefined;
    const children: CardNode[] = [];
    for (const child of liveChildren(node)) {
      const copy = clone(child);
      if (!copy) return undefined;
      children.push(copy);
    }
    return {
      ...node,
      ...createdStamps(stamp),
      id,
      data: repointRefs(copied.data, copyOf),
      children,
    };
  };
  return clone(source);
}
