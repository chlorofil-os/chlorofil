/**
 * Plain-data views of a card for tools, resources and the audit log, built per call from the
 * memoised selectors.
 */
import { isJsonValue, type JsonValue } from "./jsonSchema";
import type { CardId, CardNode, CardSnapshot } from "./model";
import { type CardMeta, cardMetaOf } from "./registry";
import { selectCardMeta, selectDisplayNumber, selectNode, selectParent } from "./selectors";

/** The card's meta as tools and resources return it. */
export function cardMeta(tree: CardNode, node: CardNode): CardMeta {
  return selectCardMeta(tree, node.id) ?? cardMetaOf(node, selectDisplayNumber(tree, node.id));
}

/** How a dialog or a transcript names a card. */
export interface CardLabel {
  readonly id: CardId;
  readonly number: string;
  readonly title: string;
}

/** The label of the first of `ids` that names a card of `tree`. */
export function cardLabel(tree: CardNode, ids: readonly CardId[]): CardLabel | undefined {
  const node = ids.map((id) => selectNode(tree, id)).find((found) => found !== undefined);
  return node && { id: node.id, number: selectDisplayNumber(tree, node.id), title: node.title };
}

/** `index` counts all its parent's children. Undefined if the card does not exist. */
export function snapshotOf(tree: CardNode, id: CardId): CardSnapshot | undefined {
  const node = selectNode(tree, id);
  if (!node) return undefined;
  const parent = selectParent(tree, id);
  return {
    id,
    parentId: parent?.id ?? null,
    index: parent ? parent.children.indexOf(node) : 0,
    title: node.title,
    autoTitle: node.autoTitle,
    type: node.type,
    data: node.data,
    capabilities: node.capabilities,
    createdAt: node.createdAt,
    createdBy: node.createdBy,
    updatedAt: node.updatedAt,
    updatedBy: node.updatedBy,
    ...(node.tile ? { tile: node.tile } : {}),
    ...(node.binned ? { binned: node.binned } : {}),
  };
}

/** Null if the data is not JSON (never stored so). */
export function dataAsJson(node: CardNode): JsonValue {
  return isJsonValue(node.data) ? node.data : null;
}

/** Parent first. */
export function subtreeIds(tree: CardNode, id: CardId): CardId[] {
  const node = selectNode(tree, id);
  if (!node) return [];
  const ids: CardId[] = [];
  const walk = (n: CardNode) => {
    ids.push(n.id);
    n.children.forEach(walk);
  };
  walk(node);
  return ids;
}
