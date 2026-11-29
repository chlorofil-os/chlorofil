/**
 * Search for the quick switcher and `workspace.search` (spec 05-shell §2.7, §7): case-insensitive
 * substring over every card's title, root included, and over its content (`describe(data)`).
 * Binned cards (trash, archives) and templates are skipped; the trash, archive owners and the
 * templates card themselves are searched.
 * Pure.
 */
import { type CardId, type CardNode, liveChildren, TEMPLATES_TYPE } from "./model";
import { describeText } from "./registry";

/** Results returned at most by default (spec 05-shell §2.7). */
export const SEARCH_LIMIT = 20;

/** Content matches the palette lists at most (spec 05-shell §7). */
export const CONTENT_LIMIT = 10;

const SNIPPET_LENGTH = 80;

/**
 * Where a query matched; `rank` 0 = the whole text is the query, 1 = the text starts with it, 2 = a
 * word does, 3 = elsewhere.
 */
export interface TextMatch {
  readonly rank: 0 | 1 | 2 | 3;
  /** Index of the highlighted occurrence. */
  readonly start: number;
  readonly length: number;
}

export interface TitleMatch extends TextMatch {
  readonly node: CardNode;
}

/** A content match: `start` and `length` index into `snippet`. */
export interface ContentMatch extends TextMatch {
  readonly node: CardNode;
  /** ≤ 80 characters around the first match, whitespace collapsed, "…" where cut. */
  readonly snippet: string;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

/** The best occurrence of `query` (lower-case) in `text`, or undefined. */
export function matchText(text: string, query: string): TextMatch | undefined {
  const lower = text.toLowerCase();
  const first = lower.indexOf(query);
  if (first === -1) return undefined;
  if (first === 0) return { rank: lower === query ? 0 : 1, start: 0, length: query.length };
  for (let at = first; at !== -1; at = lower.indexOf(query, at + 1)) {
    if (!WORD_CHAR.test(lower.charAt(at - 1))) return { rank: 2, start: at, length: query.length };
  }
  return { rank: 3, start: first, length: query.length };
}

/**
 * Every card `match` accepts, ranked (spec 05-shell §2.7; an exact title first): by `rank`, then
 * position in `recent`, then shallower depth, then tree order. A blank query matches nothing.
 */
function searchTree<M extends { readonly node: CardNode; readonly rank: number }>(
  tree: CardNode,
  query: string,
  recent: readonly CardId[],
  limit: number,
  match: (node: CardNode, query: string) => M | undefined,
): M[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: { match: M; depth: number; order: number; recent: number }[] = [];
  let order = 0;
  const walk = (node: CardNode, depth: number) => {
    if (node.type === "dock") return;
    const found = match(node, q);
    if (found) {
      const at = recent.indexOf(node.id);
      hits.push({ match: found, depth, order, recent: at === -1 ? Infinity : at });
    }
    order++;
    if (node.type === TEMPLATES_TYPE) return;
    for (const child of liveChildren(node)) walk(child, depth + 1);
  };
  walk(tree, 0);
  hits.sort(
    (a, b) =>
      a.match.rank - b.match.rank || a.recent - b.recent || a.depth - b.depth || a.order - b.order,
  );
  return hits.slice(0, limit).map((h) => h.match);
}

/** Cards whose title contains `query`, ranked (spec 05-shell §2.7). */
export function searchTitles(
  tree: CardNode,
  query: string,
  recent: readonly CardId[],
  limit = SEARCH_LIMIT,
): TitleMatch[] {
  return searchTree(tree, query, recent, limit, (node, q) => {
    const found = matchText(node.title, q);
    return found && { node, ...found };
  });
}

/** Up to 80 characters of `text` around `match`, whitespace collapsed (spec 05-shell §7). */
function snippetOf(text: string, { rank, start, length }: TextMatch): Omit<ContentMatch, "node"> {
  const room = SNIPPET_LENGTH - 2;
  const lead = Math.max(0, (room - length) >> 1);
  const end = Math.min(text.length, Math.max(start - lead, 0) + room);
  const from = Math.max(0, end - room);
  const squash = (s: string) => s.replace(/\s+/g, " ");
  const head = (from > 0 ? "…" : "") + squash(text.slice(from, start));
  const hit = squash(text.slice(start, Math.min(start + length, end)));
  return {
    rank,
    start: head.length,
    length: hit.length,
    snippet: head + hit + squash(text.slice(start + length, end)) + (end < text.length ? "…" : ""),
  };
}

/**
 * Cards whose `describe(data)` contains `query` and whose title does not (spec 05-shell §7: a title
 * match is not repeated), ranked like titles. Summaries are not searched: their text is often a
 * generated rollup ("3 cards"), not content.
 */
export function searchContent(
  tree: CardNode,
  query: string,
  recent: readonly CardId[],
  limit = CONTENT_LIMIT,
): ContentMatch[] {
  return searchTree(tree, query, recent, limit, (node, q) => {
    if (matchText(node.title, q)) return undefined;
    const found = matchText(describeText(node), q);
    return found && { node, ...found };
  }).map(({ node, ...found }) => ({ node, ...snippetOf(describeText(node), found) }));
}
