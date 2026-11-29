/**
 * Three-way merge per card, per field (spec 06-persistence-sync §7), pure. Document mode (L0/L1)
 * runs it on a 412 or a changed poll result over the flattened base (last server state the local
 * edits started from), local and current (server) trees. `repairTrash` keeps one trash after any
 * merge or sync.
 */
import { jsonEqual } from "../jsonSchema";
import { type CardId, type CardNode, ROOT_ID, type SyncConflict, TRASH_TYPE } from "../model";
import { type CardRecordFlat, flatten, sameFields, unflatten } from "./flatten";

/**
 * The card fields both merges (this one and sync mode's `mergeRecord`, outbox.ts) take per field
 * (spec 06-persistence-sync §7). The place is merged besides them, differently per mode: here the
 * parent is one field and the order among siblings follows `siblingOrder`; in sync mode `(parentId,
 * orderKey)` is one field.
 */
export const MERGE_FIELDS = [
  "title",
  "autoTitle",
  "data",
  "capabilities",
  "tile",
  "binned",
] as const;

type Field = (typeof MERGE_FIELDS)[number];

/** A card's losing local values, by field (`parentId` for `place`). */
export type HeldValues = Partial<Pick<CardRecordFlat, Field | "parentId">>;

export interface MergeResult {
  readonly tree: CardNode;
  readonly conflicts: readonly SyncConflict[];
  /** The local values that lost, per conflicting card, for "Keep mine". */
  readonly held: ReadonlyMap<CardId, HeldValues>;
  /**
   * Local edits the server's deletes overrode (spec 06-persistence-sync §7 "dropped with a
   * notice"): cards changed or moved here but deleted there, and cards added here under a card
   * deleted there.
   */
  readonly dropped: readonly { readonly id: CardId; readonly title: string }[];
}

/** Ids reachable from the root through `records`' parent links. */
function reachableIn(records: ReadonlyMap<CardId, CardRecordFlat>): Set<CardId> {
  const children = groupByParent(records);
  const reachable = new Set<CardId>();
  const visit = (id: CardId) => {
    reachable.add(id);
    for (const child of children.get(id) ?? []) if (!reachable.has(child)) visit(child);
  };
  if (records.has(ROOT_ID)) visit(ROOT_ID);
  return reachable;
}

/** Child ids per parent id (unordered). */
function groupByParent(records: ReadonlyMap<CardId, CardRecordFlat>): Map<CardId, CardId[]> {
  const groups = new Map<CardId, CardId[]>();
  for (const r of records.values()) {
    if (r.parentId === null) continue;
    groups.set(r.parentId, [...(groups.get(r.parentId) ?? []), r.id]);
  }
  return groups;
}

const byIndex = (records: Map<CardId, CardRecordFlat>, parentId: CardId): CardId[] =>
  [...records.values()]
    .filter((r) => r.parentId === parentId)
    .sort((a, b) => a.index - b.index)
    .map((r) => r.id);

/** Ids both lists hold, in `list`'s order. */
const common = (list: readonly CardId[], other: readonly CardId[]) =>
  list.filter((id) => other.includes(id));

/**
 * Sibling order under one parent: the order of the side that reordered (local only when the server
 * did not), then the other side's additions after their predecessor there.
 */
function siblingOrder(
  members: ReadonlySet<CardId>,
  base: readonly CardId[],
  local: readonly CardId[],
  current: readonly CardId[],
): CardId[] {
  const reordered = (list: readonly CardId[]) => !jsonEqual(common(list, base), common(base, list));
  const [primary, secondary] =
    reordered(local) && !reordered(current) ? [local, current] : [current, local];
  const order = primary.filter((id) => members.has(id));
  for (const list of [secondary, primary]) {
    list.forEach((id, i) => {
      if (!members.has(id) || order.includes(id)) return;
      const before = list
        .slice(0, i)
        .reverse()
        .find((other) => order.includes(other));
      order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, id);
    });
  }
  return order;
}

/**
 * Merges `local` and `current` over `base` (null: no common state). Meta stamps are not merge
 * fields: a card takes the server's, or the local `updated*` when a local change won. A field
 * changed on one side takes that side's value; changed on both to different values, the server's,
 * and the card is a conflict. A card deleted on either side stays deleted (delete wins), and so do
 * the cards whose parent is gone; local edits lost that way are listed in `dropped`. A move that
 * would leave a card unreachable (a cycle) takes the server's parent. Trash consistency: `binned`
 * with bin `"trash"` only on direct children of the trash; one moved into it gets `{ bin: "trash",
 * from: root, index: 0, at: now }`; archive items keep theirs.
 */
export function mergeTrees(
  base: CardNode | null,
  local: CardNode,
  current: CardNode,
  now: string,
): MergeResult {
  const B = base ? flatten(base) : new Map<CardId, CardRecordFlat>();
  const L = flatten(local);
  const C = flatten(current);
  const merged = new Map<CardId, CardRecordFlat>();
  const conflicts: SyncConflict[] = [];
  const held = new Map<CardId, HeldValues>();
  const dropped: { id: CardId; title: string }[] = [];

  for (const id of new Set([...C.keys(), ...L.keys()])) {
    const b = B.get(id);
    const l = L.get(id);
    const c = C.get(id);
    if (!l || !c) {
      const added = l ?? c;
      if (!b && added) merged.set(id, added);
      if (b && l && (!sameFields(l, b) || l.parentId !== b.parentId)) {
        dropped.push({ id, title: l.title });
      }
      continue;
    }
    const out: Record<string, unknown> = { ...c };
    const fields: string[] = [];
    const mine: Record<string, unknown> = {};
    let local = false as boolean;
    const pick = (name: string, lv: unknown, cv: unknown, bv: unknown, has: boolean) => {
      if (jsonEqual(lv, cv) || (has && jsonEqual(lv, bv))) return;
      if (has && jsonEqual(cv, bv)) {
        out[name] = lv;
        local = true;
        return;
      }
      fields.push(name === "parentId" ? "place" : name);
      mine[name] = lv;
    };
    for (const field of MERGE_FIELDS) pick(field, l[field], c[field], b?.[field], !!b);
    pick("parentId", l.parentId, c.parentId, b?.parentId, !!b);
    if (local) {
      out["updatedAt"] = l.updatedAt;
      out["updatedBy"] = l.updatedBy;
    }
    if (out["binned"] === undefined) delete out["binned"];
    if (out["tile"] === undefined) delete out["tile"];
    merged.set(id, out as unknown as CardRecordFlat);
    if (fields.length > 0) {
      conflicts.push({ id, title: c.title, fields });
      held.set(id, mine);
    }
  }

  for (let changed = true; changed; ) {
    changed = false;
    const reachable = reachableIn(merged);
    for (const r of merged.values()) {
      const serverParent = C.get(r.id)?.parentId;
      if (reachable.has(r.id) || serverParent === undefined || serverParent === r.parentId)
        continue;
      merged.set(r.id, { ...r, parentId: serverParent });
      changed = true;
    }
  }

  for (const [parentId, ids] of groupByParent(merged)) {
    const parent = merged.get(parentId);
    const members = new Set(ids);
    const order = siblingOrder(
      members,
      byIndex(B, parentId),
      byIndex(L, parentId),
      byIndex(C, parentId),
    );
    order.forEach((id, index) => {
      const record = merged.get(id);
      if (!record) return;
      const { binned, ...rest } = record;
      const inTrash = parent?.type === TRASH_TYPE;
      const trashItem = binned?.bin === "trash" ? binned : undefined;
      const kept = inTrash
        ? (trashItem ?? { bin: "trash" as const, from: ROOT_ID, index: 0, at: now })
        : binned?.bin === "archive"
          ? binned
          : undefined;
      merged.set(id, { ...rest, index, ...(kept ? { binned: kept } : {}) });
    });
  }

  const kept = reachableIn(merged);
  for (const [id, record] of L) {
    if (merged.has(id) && !kept.has(id) && !C.has(id)) dropped.push({ id, title: record.title });
  }

  return { tree: unflatten(merged.values(), local) ?? current, conflicts, held, dropped };
}

/**
 * `binned.at` of a repaired item when no card in the tree has one (spec 06-persistence-sync §7 step
 * 7).
 */
const TRASH_EPOCH = "1970-01-01T00:00:00.000Z";

/**
 * One trash after sync (spec 06-persistence-sync §7): when two trash cards meet (each client placed
 * one, then merged or synced), the one with the smallest id stays and the others' items move to
 * its end, in order, keeping their `binned`; the other trash cards go. Then a trash `binned` is set
 * only on direct children of the trash: a child without one gets `{ bin: "trash", from: root,
 * index: 0, at }`, a card elsewhere loses it (archive items keep theirs). `at` is the latest
 * `binned.at` in `tree`, the Unix epoch when there is
 * none (`TRASH_EPOCH`; no clock), so clients repairing the same tree produce the same records.
 * Returns `tree` itself when nothing changes.
 */
export function repairTrash(tree: CardNode): CardNode {
  const trashes: CardNode[] = [];
  let latest: string | undefined;
  const find = (node: CardNode) => {
    if (node.type === TRASH_TYPE) trashes.push(node);
    const at = node.binned?.at;
    if (at !== undefined && (latest === undefined || at > latest)) latest = at;
    node.children.forEach(find);
  };
  find(tree);
  const at = latest ?? TRASH_EPOCH;
  const keep = trashes.reduce<CardNode | undefined>(
    (a, b) => (a && a.id < b.id ? a : b),
    undefined,
  );
  const others = trashes.filter((t) => t !== keep);
  const gone = new Set(others.map((t) => t.id));
  const moved = others.flatMap((t) => t.children).filter((c) => !gone.has(c.id));
  const fix = (node: CardNode, inTrash: boolean): CardNode => {
    let children = node.children.filter((c) => !gone.has(c.id));
    if (node === keep) children = [...children, ...moved];
    const fixed = children.map((c) => fix(c, node.type === TRASH_TYPE));
    const same =
      fixed.length === node.children.length && fixed.every((c, i) => c === node.children[i]);
    const { binned, ...rest } = node;
    if (inTrash && binned?.bin !== "trash") {
      return { ...rest, children: fixed, binned: { bin: "trash", from: ROOT_ID, index: 0, at } };
    }
    if (!inTrash && binned?.bin === "trash") return { ...rest, children: fixed };
    return same ? node : { ...node, children: fixed };
  };
  return fix(tree, false);
}

/**
 * Whether card `id`, now under `current`, can take its held parent `parentId` ("Keep mine", spec
 * 06-persistence-sync §7): another parent that exists (`parentOf` answers undefined for a missing
 * card) and is neither `id` nor below it.
 */
export function heldParentFits(
  id: CardId,
  current: CardId | null,
  parentId: CardId | null | undefined,
  parentOf: (id: CardId) => CardId | null | undefined,
): parentId is CardId {
  if (!parentId || parentId === current || parentOf(parentId) === undefined) return false;
  for (let at: CardId | null | undefined = parentId; at; at = parentOf(at)) {
    if (at === id) return false;
  }
  return true;
}

/**
 * `tree` with card `id` given its held local values ("Keep mine", spec 06-persistence-sync §7). A
 * held parent that is gone, or would make a cycle, is not applied; a moved card goes last among its
 * new siblings.
 */
export function applyHeld(tree: CardNode, id: CardId, values: HeldValues): CardNode {
  const records = flatten(tree);
  const record = records.get(id);
  if (!record) return tree;
  const { parentId, ...fields } = values;
  let next: CardRecordFlat = { ...record, ...fields };
  if (fields.binned === undefined && "binned" in fields) {
    const { binned: _binned, ...rest } = next;
    next = rest;
  }
  if (fields.tile === undefined && "tile" in fields) {
    const { tile: _tile, ...rest } = next;
    next = rest;
  }
  if (heldParentFits(id, record.parentId, parentId, (at) => records.get(at)?.parentId)) {
    next = { ...next, parentId, index: Number.MAX_SAFE_INTEGER };
  }
  records.set(id, next);
  return unflatten(records.values(), tree) ?? tree;
}
