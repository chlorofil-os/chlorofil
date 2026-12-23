/**
 * Link cards (spec 04-facts-query §6): reuse without multi-parent. A link is its own card whose
 * data holds one reference to its target (`{ target: { ref } }`, decision 151); everything shown
 * about the target (title, home path, summary) is derived from the tree, so it follows renames,
 * moves, bins and deletes. Pure, no framework.
 */
import { isPlainObject } from "./jsonSchema";
import { lastValueMap } from "./lastValues";
import { type CardId, type CardNode, type CardRef, LINK_TYPE, TRASH_TYPE } from "./model";
import type { CardRead } from "./query";
import { isCardRef, resolveRefIn } from "./refs";
import {
  PATH_SEPARATOR,
  selectInBin,
  selectLinkCards,
  selectNode,
  selectPath,
  selectTrash,
} from "./selectors";

/** A link's data (spec 02-card-types §4). */
export interface LinkData {
  readonly target: CardRef;
}

/**
 * The summary fact a link card carries its target in, a `CardRef` (spec 04-facts-query §6,
 * decision 295): a parent's view reads the target through it.
 */
export const LINK_TARGET_FACT = "link.target";

/** A link to a link resolves to that link's target; a chain longer than this counts as broken. */
const MAX_HOPS = 8;

export function isLinkData(data: unknown): data is LinkData {
  return isPlainObject(data) && Object.keys(data).length === 1 && isCardRef(data["target"]);
}

/** A link's data for `targetId`. */
export function linkData(targetId: CardId): LinkData {
  return { target: { ref: targetId } };
}

/** The card a link card names, if `node` is one; whether that card exists is not checked. */
export function linkTargetId(node: CardNode): CardId | undefined {
  return node.type === LINK_TYPE && isLinkData(node.data) ? node.data.target.ref : undefined;
}

/**
 * The card `id` stands for: itself, or for a link card its target, followed through links to
 * links. Undefined when `id` or a target on the way does not exist (a broken link).
 */
export function resolveLink(tree: CardNode, id: CardId): CardNode | undefined {
  let node = selectNode(tree, id);
  for (let hop = 0; node && hop <= MAX_HOPS; hop++) {
    const next = linkTargetId(node);
    if (next === undefined) return node;
    node = selectNode(tree, next);
  }
  return undefined;
}

/**
 * The target a link stores when set to `targetId` (spec 04-facts-query §6): a link card in the way
 * is followed to its own target, so no stored link points at a link. Undefined when the chain
 * reaches `selfId` (the link being written; none for a link not created yet), a link to itself
 * (`linkToSelf`). Whether the final target exists is not checked here.
 */
export function linkTargetFor(
  tree: CardNode,
  targetId: CardId,
  selfId?: CardId,
): CardId | undefined {
  let id = targetId;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (id === selfId) return undefined;
    const node = selectNode(tree, id);
    const next = node && linkTargetId(node);
    if (next === undefined) return id;
    id = next;
  }
  return id;
}

const inboundCache = new WeakMap<readonly CardNode[], Map<CardId, CardId[]>>();
const NO_LINKS: readonly CardId[] = [];

/**
 * Link cards whose target is `id` or a card inside it (spec 01-model §2), in tree order: the links
 * a delete of `id` leaves pointing to nothing, plus those inside `id` itself. One map, built in a
 * single pass that files each link under its stored target and the target's ancestors, kept while
 * `selectLinkCards` returns the same array (no link card and no card's place changed).
 */
export function selectInboundLinks(tree: CardNode, id: CardId): readonly CardId[] {
  const links = selectLinkCards(tree);
  let byTarget = inboundCache.get(links);
  if (!byTarget) {
    byTarget = new Map();
    for (const link of links) {
      const target = linkTargetId(link);
      for (const n of target === undefined ? [] : selectPath(tree, target)) {
        const list = byTarget.get(n.id);
        if (list) list.push(link.id);
        else byTarget.set(n.id, [link.id]);
      }
    }
    inboundCache.set(links, byTarget);
  }
  return byTarget.get(id) ?? NO_LINKS;
}

/**
 * What a link card's views show of its target (spec 04-facts-query §6, 03-views `link?: RefRead`):
 * the target's `RefRead` with, for `ok`, its home path (root..target), and for `missing` the
 * workspace's trash while the link is outside it, where its Delete moves it (spec 05-shell §4.6;
 * absent, Delete removes it for good). A link card without a valid target is `missing`.
 */
export type LinkTarget =
  | { readonly state: "ok"; readonly card: CardRead; readonly homePath: string }
  | {
      readonly state: "inBin";
      readonly cardId: CardId;
      readonly bin: CardId;
      /** The target is in an archive, not the trash (spec 04-facts-query §6 `inArchive`). */
      readonly archived: boolean;
    }
  | { readonly state: "missing"; readonly cardId: CardId; readonly trashId?: CardId }
  | { readonly state: "noAccess"; readonly cardId: CardId };

const lastTarget = lastValueMap<LinkTarget>();

/**
 * The target of link card `id`, or undefined when `id` is not a link card. The same object while
 * the target's read and home path are unchanged (spec 03-views §1 rule 3).
 */
export function selectLinkTarget(tree: CardNode, id: CardId): LinkTarget | undefined {
  const node = selectNode(tree, id);
  const targetId = node && linkTargetId(node);
  if (targetId === undefined) return undefined;
  const prev = lastTarget.get(id);
  const target = resolveLink(tree, targetId);
  const read = target ? resolveRefIn(tree, target.id) : resolveRefIn(tree, targetId);
  let next: LinkTarget;
  if (read.state === "ok") {
    const homePath = read.card.location
      ? `${read.card.location}${PATH_SEPARATOR}${read.card.meta.title}`
      : read.card.meta.title;
    if (prev?.state === "ok" && prev.card === read.card && prev.homePath === homePath) return prev;
    next = { state: "ok", card: read.card, homePath };
  } else if (read.state === "missing") {
    const bin = selectTrash(tree);
    const into = bin && bin.id !== id && !selectInBin(tree, id) ? bin.id : undefined;
    if (prev?.state === "missing" && prev.cardId === targetId && prev.trashId === into) {
      return prev;
    }
    next = { state: "missing", cardId: targetId, ...(into === undefined ? {} : { trashId: into }) };
  } else if (read.state === "inBin") {
    const archived = selectNode(tree, read.bin)?.type !== TRASH_TYPE;
    if (
      prev?.state === "inBin" &&
      prev.cardId === read.cardId &&
      prev.bin === read.bin &&
      prev.archived === archived
    ) {
      return prev;
    }
    next = { ...read, archived };
  } else {
    if (prev?.state === read.state && prev.cardId === read.cardId) return prev;
    next = read;
  }
  lastTarget.set(id, next);
  return next;
}

/**
 * Link cards whose title must follow their target (spec 04-facts-query §6, 02-card-types §6: the
 * target's title while `autoTitle`), with that title. Broken links keep theirs.
 */
export function staleLinkTitles(tree: CardNode): [CardId, string][] {
  return selectLinkCards(tree).flatMap((link): [CardId, string][] => {
    if (!link.autoTitle) return [];
    const target = resolveLink(tree, link.id);
    return target && target.title !== link.title ? [[link.id, target.title]] : [];
  });
}
