/**
 * `workspace.search` (spec 07-commands §5, spec 05-shell §2.7, §7): cards by title, and with
 * `content: true` by describe text, ranked as the quick switcher shows them.
 */
import type { CommandRegistry } from "../commandTypes";
import type { CardNode } from "../model";
import { SEARCH_LIMIT, searchContent, searchTitles } from "../search";
import { selectLocation } from "../selectors";
import { READ_ONLY } from "./common";

const SEARCH_HIT = {
  id: { type: "string" },
  title: { type: "string" },
  location: { type: "string", description: "Root..parent titles; empty for the root." },
  current: { type: "boolean", description: "The card on the stage." },
  matchStart: { type: "integer", minimum: 0 },
  matchLength: { type: "integer", minimum: 0 },
} as const;
const HIT_FIELDS = ["id", "title", "location", "current", "matchStart", "matchLength"] as const;

/**
 * `structuredContent` of `workspace.search`; the quick switcher reads it with `conforms`. `content`
 * only with `content: true`; its match offsets index into `snippet`.
 */
export const SEARCH_OUTPUT = {
  type: "object",
  properties: {
    results: {
      type: "array",
      items: { type: "object", properties: SEARCH_HIT, required: HIT_FIELDS },
    },
    content: {
      type: "array",
      items: {
        type: "object",
        properties: { ...SEARCH_HIT, snippet: { type: "string", maxLength: 80 } },
        required: [...HIT_FIELDS, "snippet"],
      },
    },
  },
  required: ["results"],
} as const;

/** Registers the tool; returns its unregister function in a list. */
export function registerSearchTool(registry: CommandRegistry): (() => void)[] {
  return [
    registry.register({
      name: "workspace.search",
      title: "Search cards",
      description:
        "Cards whose title contains query (case-insensitive), best first: title equals it, starts with it, a word starts with it, then other matches. With content: true, also cards whose content (describe text) contains it and whose title does not, each with a snippet. Each result has its location (root..parent titles).",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", maxLength: 200 },
          limit: { type: "integer", minimum: 1, maximum: 50, default: SEARCH_LIMIT },
          content: { type: "boolean", default: false },
        },
        required: ["query"],
        additionalProperties: false,
      },
      outputSchema: SEARCH_OUTPUT,
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      /** `limit` applies to each list; a scoped caller's lists are cut after the scope filter. */
      handler: ({ query, limit = SEARCH_LIMIT, content = false }, env) => {
        const { tree, ui } = env.state;
        const max = env.scope === undefined ? limit : Infinity;
        const hit = (node: CardNode, matchStart: number, matchLength: number) => ({
          id: node.id,
          title: node.title,
          location: selectLocation(tree, node.id),
          current: node.id === ui.focusId,
          matchStart,
          matchLength,
        });
        const scoped = <M extends { readonly node: CardNode }>(matches: M[]) =>
          matches.filter((m) => env.inScope(m.node.id)).slice(0, limit);
        const results = scoped(searchTitles(tree, query, ui.recent, max));
        return {
          results: results.map((m) => hit(m.node, m.start, m.length)),
          ...(content
            ? {
                content: scoped(searchContent(tree, query, ui.recent, max)).map((m) => ({
                  ...hit(m.node, m.start, m.length),
                  snippet: m.snippet,
                })),
              }
            : {}),
        };
      },
      _meta: { "chlorofil/clientOnly": true },
    }),
  ];
}
