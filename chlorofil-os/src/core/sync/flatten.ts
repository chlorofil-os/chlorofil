/**
 * Tree ↔ card records (spec 06-persistence-sync §6), pure: no I/O, no browser globals. Document
 * mode (L0/L1) positions a record by its index among its siblings; sync mode (L2/L3) orders by
 * `orderKey` (core/sync/orderKey.ts). `tile` and `binned` ride the record like `title`.
 */
import { type CardId, type CardNode, type CardSnapshot, type CardStamps, ROOT_ID } from "../model";
import { jsonEqual } from "../jsonSchema";

/** A card without its children: parent id and index give its place. */
export type CardRecordFlat = CardSnapshot;

/** The card fields both sync modes merge one by one (spec 06-persistence-sync §7). */
export const MERGE_FIELDS = [
  "title",
  "autoTitle",
  "data",
  "capabilities",
  "tile",
  "binned",
] as const;

/** What a card holds besides its id, place and stamps. */
export type CardFields = Pick<CardSnapshot, "type" | (typeof MERGE_FIELDS)[number]>;

/** Whether two records hold the same card fields (place and stamps aside). */
export function sameCard(a: CardFields, b: CardFields): boolean {
  return a.type === b.type && MERGE_FIELDS.every((field) => jsonEqual(a[field], b[field]));
}

/** Whether two cards carry the same meta stamps (decision 150). */
function sameStamps(a: CardStamps, b: CardStamps): boolean {
  return (
    a.createdAt === b.createdAt &&
    a.createdBy === b.createdBy &&
    a.updatedAt === b.updatedAt &&
    a.updatedBy === b.updatedBy
  );
}

/** Every card of `tree`, depth-first, keyed by id. */
export function flatten(tree: CardNode): Map<CardId, CardRecordFlat> {
  const records = new Map<CardId, CardRecordFlat>();
  const walk = (node: CardNode, parentId: CardId | null, index: number) => {
    const { children, ...fields } = node;
    records.set(node.id, { ...fields, parentId, index });
    children.forEach((child, i) => walk(child, node.id, i));
  };
  walk(tree, null, 0);
  return records;
}

/** Whether two records hold the same card fields and meta stamps (place excluded). */
export function sameFields(a: CardRecordFlat, b: CardRecordFlat): boolean {
  return sameStamps(a, b) && sameCard(a, b);
}

/**
 * The tree of `records` from `"root"`: siblings by (index, id); records whose parent is missing are
 * dropped. A node equal to the one with its id in `previous` (fields and children) is that node,
 * so memoised selectors (spec 01-model §2) keep their results. Null when there is no root record.
 */
export function unflatten(records: Iterable<CardRecordFlat>, previous?: CardNode): CardNode | null {
  const byParent = new Map<CardId, CardRecordFlat[]>();
  let root: CardRecordFlat | undefined;
  for (const record of records) {
    if (record.parentId === null) {
      root = record;
      continue;
    }
    const siblings = byParent.get(record.parentId) ?? [];
    siblings.push(record);
    byParent.set(record.parentId, siblings);
  }
  if (!root) return null;
  const old = previous ? flattenNodes(previous) : new Map<CardId, CardNode>();
  const build = (record: CardRecordFlat): CardNode => {
    const children = (byParent.get(record.id) ?? [])
      .sort((a, b) => a.index - b.index || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map(build);
    const { parentId, index, ...fields } = record;
    const prior = old.get(record.id);
    if (
      prior?.children.length === children.length &&
      prior.children.every((child, i) => child === children[i]) &&
      sameFields({ ...prior, parentId, index }, record)
    ) {
      return prior;
    }
    return { ...fields, children };
  };
  return build(root);
}

function flattenNodes(tree: CardNode): Map<CardId, CardNode> {
  const nodes = new Map<CardId, CardNode>();
  const walk = (node: CardNode) => {
    nodes.set(node.id, node);
    node.children.forEach(walk);
  };
  walk(tree);
  return nodes;
}

interface Placed {
  readonly id: CardId;
  readonly parentId: CardId | null;
}

/** Child ids per parent id (unordered). */
export function groupByParent(records: ReadonlyMap<CardId, Placed>): Map<CardId, CardId[]> {
  const groups = new Map<CardId, CardId[]>();
  for (const { id, parentId } of records.values()) {
    if (parentId === null) continue;
    const group = groups.get(parentId);
    if (group) group.push(id);
    else groups.set(parentId, [id]);
  }
  return groups;
}

/** Ids reachable from the root through `records`' parent links. */
export function reachableIn(records: ReadonlyMap<CardId, Placed>): Set<CardId> {
  const children = groupByParent(records);
  const reachable = new Set<CardId>(records.has(ROOT_ID) ? [ROOT_ID] : []);
  for (const id of reachable) for (const child of children.get(id) ?? []) reachable.add(child);
  return reachable;
}
