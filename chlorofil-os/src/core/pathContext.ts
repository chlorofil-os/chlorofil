/**
 * Path context (spec 04-facts-query §2): what a card sees of its ancestors, root..parent, each with
 * the `provideContext` output of its type. Pure; no framework, no React context.
 */
import { isJsonValue, jsonEqual, type JsonValue } from "./jsonSchema";
import type { CardId, CardNode, WorkspaceState } from "./model";
import { lastValueMap } from "./lastValues";
import {
  cardTypesRevision,
  cardTypeStatus,
  getCardType,
  readableData,
  summaryNow,
} from "./registry";
import { selectDisplayNumber, selectNode, selectPath } from "./selectors";

/**
 * An ancestor as its descendants see it. An object type alias, not an interface, so it is
 * assignable to `JsonValue` in tool results and resources.
 */
export type PathEntry = Readonly<{
  id: CardId;
  title: string;
  type: string;
  number: string;
  /** `def.provideContext(data)`, if the type defines it. */
  context?: JsonValue;
}>;

/** The last entry built per card, with the data and registry revision its context came from. */
interface EntryRecord {
  readonly revision: number;
  readonly data: unknown;
  readonly entry: PathEntry;
}

const MAX_CONTEXT_BYTES = 2048;

const NO_PATH: readonly PathEntry[] = [];

const lastEntry = lastValueMap<EntryRecord>();
const lastPath = lastValueMap<readonly PathEntry[]>();

/**
 * The type's `provideContext(data)`; undefined when the type has none or the card is Unknown type
 * or Invalid data. A throw, a non-JSON value or one over 2KB serialised is logged and left out.
 */
function contextOf(node: CardNode): JsonValue | undefined {
  const def = getCardType(node.type);
  if (!def?.provideContext || cardTypeStatus(node) !== "ok") return undefined;
  try {
    const value = def.provideContext(readableData(def, node.data, summaryNow()));
    if (
      isJsonValue(value) &&
      new TextEncoder().encode(JSON.stringify(value)).length <= MAX_CONTEXT_BYTES
    ) {
      return value;
    }
    console.error(`provideContext of ${node.type}: not JSON or over 2KB serialised`);
  } catch (error) {
    console.error(error);
  }
  return undefined;
}

/**
 * The entry of `node`, the previous object while its id, title, type, number and context are
 * equal. `provideContext` runs again only when the card's data or the registry changed.
 */
function entryOf(node: CardNode, number: string): PathEntry {
  const revision = cardTypesRevision();
  const prev = lastEntry.get(node.id);
  const context =
    prev?.revision === revision && prev.data === node.data ? prev.entry.context : contextOf(node);
  const fresh: PathEntry = {
    id: node.id,
    title: node.title,
    type: node.type,
    number,
    ...(context === undefined ? {} : { context }),
  };
  const entry = prev && jsonEqual(prev.entry, fresh) ? prev.entry : fresh;
  lastEntry.set(node.id, { revision, data: node.data, entry });
  return entry;
}

/**
 * Root..parent of `id`, excluding the card itself (spec 04-facts-query §2); [] for the root or an
 * unknown id. Memoised by value per card: the same array while no ancestor's entry changed, so
 * edits elsewhere (a descendant's data, a sibling) do not replace a full view's `ctx.path`.
 */
export function selectPathEntries(state: WorkspaceState, id: CardId): readonly PathEntry[] {
  const { tree } = state;
  const nodes = selectPath(tree, id);
  if (nodes.length < 2) return NO_PATH;
  const entries = nodes
    .slice(0, -1)
    .map((node) => entryOf(node, selectDisplayNumber(tree, node.id)));
  const prev = lastPath.get(id);
  if (prev?.length === entries.length && entries.every((entry, i) => entry === prev[i])) {
    return prev;
  }
  lastPath.set(id, entries);
  return entries;
}

/** Root..`id` including the card itself: what a new child of `id` sees (spec 02-card-types §6). */
export function selectLineage(state: WorkspaceState, id: CardId): readonly PathEntry[] {
  const node = selectNode(state.tree, id);
  if (!node) return NO_PATH;
  return [...selectPathEntries(state, id), entryOf(node, selectDisplayNumber(state.tree, id))];
}

/** The closest ancestor of `type` in `path` (spec 04-facts-query §2), e.g. a sprint's client. */
export function nearestAncestor(path: readonly PathEntry[], type: string): PathEntry | undefined {
  for (let i = path.length - 1; i >= 0; i -= 1) {
    const entry = path[i];
    if (entry?.type === type) return entry;
  }
  return undefined;
}
