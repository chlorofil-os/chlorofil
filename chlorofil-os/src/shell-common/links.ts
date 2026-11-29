/**
 * Link counts the shells show (spec 04-facts-query §6, 05-shell §4.4, §4.6): framework-free, from
 * core's inbound-link index.
 */
import {
  type CardId,
  type CardNode,
  linkTargetId,
  selectInboundLinks,
  selectNode,
  selectPath,
} from "@/core";

/** Link cards whose target is `id` itself (spec 05-shell §4.4 "inbound link count"). */
export function linksTo(tree: CardNode, id: CardId): number {
  return selectInboundLinks(tree, id).filter((link) => {
    const node = selectNode(tree, link);
    return node !== undefined && linkTargetId(node) === id;
  }).length;
}

/** Link cards a delete of `id` leaves pointing to nothing: inbound links outside its subtree. */
export function danglingLinks(tree: CardNode, id: CardId): number {
  return selectInboundLinks(tree, id).filter(
    (link) => !selectPath(tree, link).some((n) => n.id === id),
  ).length;
}
