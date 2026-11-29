/**
 * Tree ↔ card records (spec 06-persistence-sync §6), pure: no I/O, no browser globals. Document
 * mode (L0/L1) positions a record by its index among its siblings; sync mode (L2/L3) orders by
 * `orderKey` (core/sync/orderKey.ts). `tile` and `binned` ride the record like `title`.
 */
import type { CardId, CardNode, CardSnapshot, CardStamps } from "../model";
import { jsonEqual } from "../jsonSchema";

/** A card without its children: parent id and index give its place. */
export type CardRecordFlat = CardSnapshot;

/** Whether two cards carry the same meta stamps (decision 150). */
export function sameStamps(a: CardStamps, b: CardStamps): boolean {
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
  return (
    sameStamps(a, b) &&
    a.title === b.title &&
    a.autoTitle === b.autoTitle &&
    a.type === b.type &&
    jsonEqual(a.data, b.data) &&
    jsonEqual(a.capabilities, b.capabilities) &&
    jsonEqual(a.tile, b.tile) &&
    jsonEqual(a.binned, b.binned)
  );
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
