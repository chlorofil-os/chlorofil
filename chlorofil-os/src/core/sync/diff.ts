/**
 * Card records of sync mode (spec 06-persistence-sync §6) and the tree diff to mutations (spec
 * 06-persistence-sync §7 step 2), pure: no I/O, no browser globals. A record is a card without its
 * children, placed by `parentId` and `orderKey`; the order keys of a tree come from the last
 * records the client knows (`view`), so a single move or insert changes one record.
 */
import { isPlainObject, jsonEqual } from "../jsonSchema";
import type { CardCapabilities, CardId, CardNode, CardStamps, BinnedInfo } from "../model";
import { parseTileSpan, type TileOverride } from "../tiles";
import { parseStamps } from "../validate";
import { type CardRecordFlat, unflatten } from "./flatten";
import { orderKeys } from "./orderKey";

/**
 * A live card on the wire (contract `CardRecord` without `rev` and `deleted`). The meta stamps
 * (decision 150) are read-only on the wire: pulled values replace the local ones, a mutation never
 * sends them (`mutationOf`) and they never make a record differ (`sameRecord`).
 */
export interface WireCard extends CardStamps {
  readonly id: CardId;
  readonly parentId: CardId | null;
  readonly orderKey: string;
  readonly type: string;
  readonly title: string;
  readonly autoTitle: boolean;
  readonly data: unknown;
  readonly capabilities: Readonly<Partial<CardCapabilities>>;
  readonly tile?: TileOverride;
  readonly binned?: BinnedInfo;
}

/**
 * A deleted card: the whole subtree goes on the server (spec 06-persistence-sync §6 tombstones).
 */
export interface Tombstone {
  readonly id: CardId;
  readonly deleted: true;
}

export type WireWrite = WireCard | Tombstone;

/** A record as the server last acknowledged it. */
export type ServerRecord = WireWrite & { readonly rev: string };

export const isTombstone = (record: WireWrite): record is Tombstone => "deleted" in record;

/** `record` without its `rev`: the live card or tombstone as the client keeps it. */
export function wireOf(record: WireWrite): WireWrite {
  if (isTombstone(record)) return { id: record.id, deleted: true };
  const { id, parentId, orderKey, type, title, autoTitle, data, capabilities, tile, binned } =
    record;
  const { createdAt, createdBy, updatedAt, updatedBy } = record;
  return {
    id,
    parentId,
    orderKey,
    type,
    title,
    autoTitle,
    data,
    capabilities,
    createdAt,
    createdBy,
    updatedAt,
    updatedBy,
    ...(tile ? { tile } : {}),
    ...(binned ? { binned } : {}),
  };
}

/** What a mutation sends for `record` (contract `CardWrite`): no `rev`, no meta stamps. */
export function mutationOf(record: WireWrite): Readonly<Record<string, unknown>> {
  if (isTombstone(record)) return { id: record.id, deleted: true };
  const { id, parentId, orderKey, type, title, autoTitle, data, capabilities, tile, binned } =
    record;
  return {
    id,
    parentId,
    orderKey,
    type,
    title,
    autoTitle,
    data,
    capabilities,
    ...(tile ? { tile } : {}),
    ...(binned ? { binned } : {}),
  };
}

const isBinned = (value: unknown): value is BinnedInfo =>
  isPlainObject(value) &&
  (value["bin"] === "trash" || value["bin"] === "archive") &&
  typeof value["from"] === "string" &&
  Number.isInteger(value["index"]) &&
  typeof value["at"] === "string";

/** A server record (pull, stream, push conflict; contract `CardRecord`), or null when not one. */
export function parseRecord(raw: unknown): ServerRecord | null {
  if (!isPlainObject(raw)) return null;
  const { id, rev } = raw;
  if (typeof id !== "string" || typeof rev !== "string") return null;
  if (raw["deleted"] === true) return { id, deleted: true, rev };
  const { parentId, orderKey, type, title, autoTitle, capabilities, tile, binned } = raw;
  const stamps = parseStamps(raw);
  const parsedTile = tile === undefined ? undefined : parseTileSpan(tile);
  if (
    typeof stamps === "string" ||
    (parentId !== null && typeof parentId !== "string") ||
    typeof orderKey !== "string" ||
    typeof type !== "string" ||
    typeof title !== "string" ||
    typeof autoTitle !== "boolean" ||
    !("data" in raw) ||
    (capabilities !== undefined && !isPlainObject(capabilities)) ||
    typeof parsedTile === "string" ||
    (binned !== undefined && !isBinned(binned))
  ) {
    return null;
  }
  return {
    id,
    rev,
    parentId,
    orderKey,
    type,
    title,
    autoTitle,
    data: raw["data"],
    capabilities: capabilities ?? {},
    ...stamps,
    ...(parsedTile ? { tile: parsedTile } : {}),
    ...(binned ? { binned } : {}),
  };
}

/** Whether two live records hold the same card in the same place (meta stamps aside). */
export function sameRecord(a: WireCard, b: WireCard): boolean {
  return (
    a.parentId === b.parentId &&
    a.orderKey === b.orderKey &&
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
 * Every card of `tree` as a record, depth-first. A child keeps the order key it has in `view` under
 * the same parent while that key still fits its place; others get new keys (core/sync/orderKey.ts).
 * A record equal to its `view` entry is that entry.
 */
export function recordsOf(
  tree: CardNode,
  view: ReadonlyMap<CardId, WireCard>,
): Map<CardId, WireCard> {
  const records = new Map<CardId, WireCard>();
  const walk = (node: CardNode, parentId: CardId | null, orderKey: string) => {
    const { children, ...fields } = node;
    const record: WireCard = { ...fields, parentId, orderKey };
    const known = view.get(node.id);
    records.set(node.id, known && sameRecord(known, record) ? known : record);
    const keys = orderKeys(
      children.map((child) => child.id),
      (id) => {
        const prior = view.get(id);
        return prior?.parentId === node.id ? prior.orderKey : undefined;
      },
    );
    children.forEach((child, i) => walk(child, node.id, keys[i] ?? "V"));
  };
  walk(tree, null, view.get(tree.id)?.orderKey ?? "V");
  return records;
}

/**
 * What turns `view` into `next`: created and changed records in tree order (a parent before its
 * children), then a tombstone for each topmost card that is gone (the server deletes its subtree;
 * a card whose parent is not in `view` either, under a synthetic root, counts as topmost).
 */
export function changesBetween(
  view: ReadonlyMap<CardId, WireCard>,
  next: ReadonlyMap<CardId, WireCard>,
): WireWrite[] {
  const changes: WireWrite[] = [];
  for (const record of next.values()) {
    const known = view.get(record.id);
    if (known !== record && (!known || !sameRecord(known, record))) changes.push(record);
  }
  for (const [id, record] of view) {
    if (next.has(id)) continue;
    const { parentId } = record;
    if (parentId === null || !view.has(parentId) || next.has(parentId)) {
      changes.push({ id, deleted: true });
    }
  }
  return changes;
}

/**
 * The tree of `records` from `"root"`, siblings by (orderKey, id); records whose parent is missing
 * are dropped. Unchanged nodes of `previous` are reused (core/sync/flatten.ts `unflatten`).
 */
export function treeOf(records: Iterable<WireCard>, previous?: CardNode): CardNode | null {
  const groups = new Map<CardId | null, WireCard[]>();
  for (const record of records) {
    const siblings = groups.get(record.parentId);
    if (siblings) siblings.push(record);
    else groups.set(record.parentId, [record]);
  }
  const flat: CardRecordFlat[] = [];
  for (const siblings of groups.values()) {
    siblings.sort((a, b) =>
      a.orderKey !== b.orderKey ? (a.orderKey < b.orderKey ? -1 : 1) : a.id < b.id ? -1 : 1,
    );
    siblings.forEach(({ orderKey: _key, ...fields }, index) => flat.push({ ...fields, index }));
  }
  return unflatten(flat, previous);
}
