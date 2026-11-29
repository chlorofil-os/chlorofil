/**
 * Card titles (spec 02-card-types §6, 05-shell §4.9, 04-facts-query §6): the length limit, the
 * title a new card gets from its type's naming rule, a copy's title, and link cards that follow
 * their target's title. Pure.
 */
import { cardMeta } from "./cardInfo";
import { isLinkData, resolveLink, staleLinkTitles } from "./links";
import { type CardId, LINK_TYPE, liveChildren, type WorkspaceState } from "./model";
import { selectLineage } from "./pathContext";
import type { CardTypeDef } from "./registry";
import { selectNode } from "./selectors";
import { type NodeChange, updateNodes } from "./tree";

export const MAX_TITLE_LENGTH = 200;

/** A title as stored: surrounding whitespace trimmed, cut to 200 characters ("" = blank). */
export function normalizeTitle(title: string): string {
  return title.trim().slice(0, MAX_TITLE_LENGTH);
}

/**
 * A title draft as typed, held to `max` characters after trimming (spec 05-shell §4.3): surrounding
 * whitespace is free, and a longer draft is cut after its leading whitespace plus `max`.
 */
export function capTitleDraft(draft: string, max = MAX_TITLE_LENGTH): string {
  const lead = draft.length - draft.trimStart().length;
  return draft.trim().length <= max ? draft : draft.slice(0, lead + max);
}

/**
 * The title of a new `def` card with `data` under `parentId` (spec 02-card-types §6): for a link,
 * its target's title; else the type's `suggestTitle`, normalised; "New <label>" when it has none,
 * returns a blank or throws.
 */
export function suggestedTitle(
  state: WorkspaceState,
  parentId: CardId,
  def: CardTypeDef,
  data?: unknown,
): string {
  if (def.type === LINK_TYPE && isLinkData(data)) {
    const target = resolveLink(state.tree, data.target.ref);
    if (target) return target.title;
  }
  try {
    const parent = selectNode(state.tree, parentId);
    const siblings = parent ? liveChildren(parent) : [];
    const title = def.suggestTitle?.({
      ancestors: selectLineage(state, parentId),
      siblings: siblings.map((c) => cardMeta(state.tree, c)),
      ...(data === undefined ? {} : { data }),
    });
    const normalized = title === undefined ? "" : normalizeTitle(title);
    if (normalized) return normalized;
  } catch (error) {
    console.error(error);
  }
  return `New ${def.label}`;
}

/**
 * A copy's title (spec 05-shell §4.9): into the source's own parent (`sameParent`), the first of
 * "<title> (copy)", "<title> (copy 2)", "<title> (copy 3)"… that no sibling in `taken` uses;
 * into another parent `title` itself unless a sibling uses it, then the same rule. The title is cut
 * so the result is ≤ 200 characters.
 */
export function copyTitle(title: string, taken: ReadonlySet<string>, sameParent: boolean): string {
  if (!sameParent && !taken.has(title)) return title;
  for (let k = 1; ; k++) {
    const suffix = k === 1 ? " (copy)" : ` (copy ${k})`;
    const room = MAX_TITLE_LENGTH - suffix.length;
    const candidate = `${title.length > room ? title.slice(0, room).trimEnd() : title}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * `state` with every auto-titled link card titled after its target (spec 04-facts-query §6,
 * 02-card-types §6), after any change to the tree, so a link follows its target's renames: all of
 * them in one path-copy.
 */
export function withLinkTitles(state: WorkspaceState): WorkspaceState {
  const stale = staleLinkTitles(state.tree);
  const tree = updateNodes(
    state.tree,
    new Map(stale.map(([id, title]): [CardId, NodeChange] => [id, (n) => ({ ...n, title })])),
  );
  return tree === state.tree ? state : { ...state, tree };
}
