/**
 * The read provision (spec 04-facts-query §3, decisions 112, 137–140, 149, 153): other cards' metas
 * and summaries in a reader's scope, one card at a time or a query by type, id, references, filters
 * on facts and meta fields, sort and group; never a card's `data`, so types stay decoupled from
 * each other's data shapes. Pure selectors over the tree, memoised so an unchanged result keeps its
 * reference (spec 03-views §1 rule 3). Card views read through `ctx.read`, `ctx.query` and
 * `ctx.watch` (core/context.ts), registry callers through `workspace.card.query`
 * (core/tools/queryTool.ts).
 */
import { evaluate, type FunctionPolicy, isFnRef } from "./functions";
import { isPlainObject, type JsonSchema, jsonEqual, type JsonValue, validate } from "./jsonSchema";
import { lastValueMap } from "./lastValues";
import { type CardId, type CardNode, DOCK_TYPE, liveChildren, TEMPLATES_TYPE } from "./model";
import {
  alreadyArchived,
  alreadyInTrash,
  isRefusal,
  NOT_FOUND,
  outsideScope,
  type Refusal,
  refuse,
} from "./refusal";
import { selectCardRefs } from "./refs";
import {
  dataValid,
  type CardMeta,
  cardTypesRevision,
  type ChildSummary,
  getCardType,
  publicData,
  type Summary,
  summaryNow,
} from "./registry";
import {
  selectCardMeta,
  selectDisplayNumber,
  selectInBin,
  selectLocation,
  selectNode,
  selectParent,
  selectPath,
  selectVolatile,
  selectSummary,
} from "./selectors";

/** The meta fields a filter, sort or group may name (spec 04-facts-query §3.2, decision 150). */
export const META_FIELDS = [
  "id",
  "type",
  "title",
  "number",
  "parentId",
  "createdAt",
  "createdBy",
  "updatedAt",
  "updatedBy",
] as const;

export type MetaField = (typeof META_FIELDS)[number];

/** A fact of the card's summary, or a meta field. */
export type FieldRef = { readonly fact: string } | { readonly meta: MetaField };

/** The filter operators (decision 149). */
export const FILTER_OPS = ["eq", "ne", "in", "exists", "lt", "lte", "gt", "gte"] as const;

export type FilterOp = (typeof FILTER_OPS)[number];

/**
 * One condition (spec 04-facts-query §3.3): `eq` / `ne` / `in` by deep JSON equality, `exists`
 * (default true), `lt` / `lte` / `gt` / `gte` on two numbers or two strings (ISO dates compare as
 * strings). A `value` may be a function reference, evaluated once per query run.
 */
export type Filter = FieldRef &
  (
    | { readonly op: "eq" | "ne"; readonly value: JsonValue }
    | { readonly op: "in"; readonly value: readonly JsonValue[] }
    | { readonly op: "exists"; readonly value?: boolean }
    | { readonly op: "lt" | "lte" | "gt" | "gte"; readonly value: number | string }
  );

/** A sort key: ascending by default. */
export type SortKey = FieldRef & { readonly dir?: "asc" | "desc" };

/**
 * What a query matches (spec 04-facts-query §3.2): cards inside `under` (default: the reader's
 * scope root, which is never a result itself), of one of `types`, among `ids`, holding a reference
 * to `refersTo`, and passing every `where` filter; absent fields do not filter. Sorted by `sort`
 * (outline order without; `ids` in their order), grouped by `group`, at most `limit` items (default
 * `QUERY_LIMIT`) after skipping the first `offset` (default 0, decision 269).
 */
export interface CardQuery {
  readonly types?: readonly string[];
  readonly ids?: readonly CardId[];
  readonly under?: CardId;
  readonly refersTo?: CardId;
  readonly where?: readonly Filter[];
  readonly sort?: readonly SortKey[];
  readonly group?: FieldRef;
  readonly limit?: number;
  readonly offset?: number;
}

/** One card as a reader sees it: meta, summary (with `facts`) and root..parent titles. */
export interface CardRead {
  readonly meta: CardMeta;
  readonly summary: Summary;
  /** Root..parent titles joined with " › "; "" for the root. */
  readonly location: string;
}

/** One group of a grouped result: the field's value (`null` for missing) and its items. */
export interface CardQueryGroup {
  readonly value: JsonValue;
  readonly items: readonly CardRead[];
}

/**
 * A query's matches in order, cut to [`offset`, `offset + limit`); `total` uncut; `groups` partition
 * `items`.
 */
export interface CardQueryResult {
  readonly items: readonly CardRead[];
  readonly total: number;
  readonly groups?: readonly CardQueryGroup[];
}

/** Results a query returns by default, and at most. */
export const QUERY_LIMIT = 100;
export const MAX_QUERY_LIMIT = 500;

const ID = { type: "string", minLength: 1, maxLength: 128 } as const;

const FACT = { type: "string", minLength: 1, maxLength: 100 } as const;
const META = { type: "string", enum: META_FIELDS } as const;

const FIELD = {
  type: "object",
  description: "A field: { fact } (a summary fact key) or { meta } (a meta field).",
  properties: { fact: FACT, meta: META },
  additionalProperties: false,
} as const;

/**
 * The query fields as JSON Schema (spec 07-commands §10 subset): `ctx.query`'s check and the tool's
 * input.
 */
export const QUERY_PROPERTIES = {
  types: {
    type: "array",
    items: { type: "string", minLength: 1, maxLength: 40 },
    maxItems: 20,
    description: "Card types to match; absent = any type.",
  },
  ids: {
    type: "array",
    items: ID,
    maxItems: MAX_QUERY_LIMIT,
    description: "Only these cards, in this order.",
  },
  refersTo: { ...ID, description: "Only cards whose data or facts reference this card." },
  where: {
    type: "array",
    maxItems: 10,
    description:
      "Filters that must all hold, each on { fact } or { meta }: eq, ne (deep JSON equality), in (value an array), exists (value true/false, default true), lt, lte, gt, gte (two numbers or two strings; ISO dates compare as strings). A missing field matches only ne and exists false.",
    items: {
      type: "object",
      properties: {
        fact: FACT,
        meta: META,
        op: { type: "string", enum: FILTER_OPS },
        value: { description: "The operand: any JSON, or { fn, args }." },
      },
      required: ["op"],
      additionalProperties: false,
    },
  },
  sort: {
    type: "array",
    maxItems: 3,
    description:
      "Sort keys, each { fact } or { meta } with dir asc (default) or desc; missing values last.",
    items: {
      type: "object",
      properties: { fact: FACT, meta: META, dir: { type: "string", enum: ["asc", "desc"] } },
      additionalProperties: false,
    },
  },
  group: FIELD,
  limit: { type: "integer", minimum: 1, maximum: MAX_QUERY_LIMIT, default: QUERY_LIMIT },
  offset: {
    type: "integer",
    minimum: 0,
    default: 0,
    description: "Matches to skip before the first item (paging); total stays uncut.",
  },
} as const;

const QUERY_SCHEMA: JsonSchema = {
  type: "object",
  properties: { ...QUERY_PROPERTIES, under: ID },
  additionalProperties: false,
};

const NONE: readonly CardId[] = [];

const NOT_JSON = refuse("invalidArguments", "Invalid query: not JSON", {
  details: "(query) is not JSON",
});

const invalid = (details: string): Refusal =>
  refuse("invalidArguments", `Invalid query: ${details}`, { details });

/** Why a field object names neither or both of `fact` and `meta`, or undefined. */
function fieldProblem(field: Readonly<Record<string, unknown>>, at: string): string | undefined {
  const has = Number(field["fact"] !== undefined) + Number(field["meta"] !== undefined);
  return has === 1 ? undefined : `${at} must name exactly one of fact and meta`;
}

/** Why a filter's operand does not fit its operator, or undefined. */
function operandProblem(filter: Readonly<Record<string, unknown>>, at: string): string | undefined {
  const { op, value } = filter;
  if (isFnRef(value)) return undefined;
  switch (op) {
    case "eq":
    case "ne":
      return value === undefined ? `${at}/value is required` : undefined;
    case "in":
      return Array.isArray(value) ? undefined : `${at}/value must be an array`;
    case "exists":
      return value === undefined || typeof value === "boolean"
        ? undefined
        : `${at}/value must be a boolean`;
    default:
      return typeof value === "number" || typeof value === "string"
        ? undefined
        : `${at}/value must be a number or a string`;
  }
}

/** The `invalidArguments` refusal for a query that does not match `QUERY_SCHEMA`, else true. */
export function queryProblem(query: unknown): true | Refusal {
  const errors = validate(QUERY_SCHEMA, query);
  if (errors.length > 0) {
    return invalid(errors.map((e) => `${e.pointer || "(query)"} ${e.message}`).join("; "));
  }
  if (!isPlainObject(query)) return invalid("(query) must be an object");
  const problems: string[] = [];
  const fields = (list: unknown, name: string) => {
    if (!Array.isArray(list)) return;
    list.forEach((item: unknown, i) => {
      if (!isPlainObject(item)) return;
      const at = `/${name}/${i}`;
      const problem =
        fieldProblem(item, at) ?? (name === "where" ? operandProblem(item, at) : undefined);
      if (problem) problems.push(problem);
    });
  };
  fields(query["where"], "where");
  fields(query["sort"], "sort");
  if (isPlainObject(query["group"])) {
    const problem = fieldProblem(query["group"], "/group");
    if (problem) problems.push(problem);
  }
  return problems.length === 0 ? true : invalid(problems.join("; "));
}

/**
 * The card whose subtree a view of card `id` reads (spec 04-facts-query §3.1, decisions 138, 153):
 * its own; its parent's (the root's own for the root) for a type with `readScope: "parent"` and for
 * assistant types (spec 08-assistant §3); for `{ ancestor: type }` the nearest proper ancestor of
 * that type (none: its own).
 */
export function readScopeOf(tree: CardNode, id: CardId): CardId {
  const node = selectNode(tree, id);
  const def = node && getCardType(node.type);
  if (!def) return id;
  const scope = def.readScope;
  if (typeof scope === "object") {
    const path = selectPath(tree, id);
    for (let i = path.length - 2; i >= 0; i--) {
      const at = path[i];
      if (at?.type === scope.ancestor) return at.id;
    }
    return id;
  }
  if (scope !== "parent" && !def.assistant) return id;
  return selectParent(tree, id)?.id ?? id;
}

/** Whether `id` is `scope` or lies inside it. */
function within(tree: CardNode, id: CardId, scope: CardId): boolean {
  return selectPath(tree, id).some((n) => n.id === scope);
}

const lastRead = lastValueMap<CardRead>();

/** Card `id` as a reader sees it; the same object while its meta, summary and location are. */
export function cardRead(tree: CardNode, id: CardId, meta: CardMeta): CardRead {
  const summary = selectSummary(tree, id);
  const location = selectLocation(tree, id);
  const prev = lastRead.get(id);
  if (prev?.meta === meta && prev.summary === summary && prev.location === location) return prev;
  const next = Object.freeze({ meta, summary, location });
  lastRead.set(id, next);
  return next;
}

/**
 * Card `id` read from `scope` (spec 04-facts-query §3.2): `notFound`, `outsideScope` for a card
 * outside it, `alreadyInTrash` / `alreadyArchived` for a card in a bin. `reach` says whether a card
 * outside the scope may be read through a reference (decision 153: the reader references it and the
 * session holds a grant on it); a card it reaches is never `notFound`, so absence and refusal look
 * alike.
 */
export function readCard(
  tree: CardNode,
  scope: CardId,
  id: CardId,
  reach?: (id: CardId) => boolean | undefined,
): CardRead | Refusal {
  const meta = selectCardMeta(tree, id);
  const inside = !!meta && within(tree, id, scope);
  if (!inside) {
    const through = reach?.(id);
    if (through === false) return outsideScope(id);
    if (!meta) return NOT_FOUND;
    if (!through) return outsideScope(id);
  }
  const bin = selectInBin(tree, id);
  if (bin) return bin === "trash" ? alreadyInTrash(id) : alreadyArchived(id);
  return cardRead(tree, id, meta);
}

/** A field's value on card `node` of `tree`; undefined when missing. */
export function fieldValue(tree: CardNode, node: CardNode, field: FieldRef): JsonValue | undefined {
  if ("fact" in field) return selectSummary(tree, node.id).facts?.[field.fact];
  switch (field.meta) {
    case "number":
      return selectDisplayNumber(tree, node.id);
    case "parentId":
      return selectParent(tree, node.id)?.id ?? null;
    default:
      return node[field.meta];
  }
}

/** Whether a value matches a reference `{ ref }` by id or anything else by deep equality. */
function same(a: JsonValue | undefined, b: JsonValue): boolean {
  return a !== undefined && jsonEqual(a, b);
}

/** Whether `actual` passes `filter` (operand already evaluated), spec 04-facts-query §3.3. */
export function passes(actual: JsonValue | undefined, filter: Filter): boolean {
  switch (filter.op) {
    case "eq":
      return same(actual, filter.value);
    case "ne":
      return !same(actual, filter.value);
    case "in":
      return Array.isArray(filter.value) && filter.value.some((v: JsonValue) => same(actual, v));
    case "exists":
      return (actual !== undefined) === (filter.value ?? true);
    default: {
      const { value } = filter;
      if (
        typeof actual !== typeof value ||
        (typeof value !== "number" && typeof value !== "string")
      ) {
        return false;
      }
      const a = actual as number | string;
      switch (filter.op) {
        case "lt":
          return a < value;
        case "lte":
          return a <= value;
        case "gt":
          return a > value;
        case "gte":
          return a >= value;
      }
    }
  }
}

/** Fields whose value depends on the card's place rather than its node object. */
const PLACED: ReadonlySet<string> = new Set(["number", "parentId"]);

/**
 * A query's type, reference and field filters with its per-node matches: an edit path-copies only
 * the edited card and its ancestors, so every other subtree's matches are reused, except where a
 * filter reads the card's place, and in subtrees whose summaries read outside themselves. Reset
 * when the card-type registry changes (a registration can change a summary).
 */
interface Matcher {
  readonly types: ReadonlySet<string> | undefined;
  readonly where: readonly Filter[];
  readonly refersTo: CardId | undefined;
  readonly placed: boolean;
  revision: number;
  memo: WeakMap<CardNode, readonly CardId[]>;
}

const matchers = new Map<string, Matcher>();
const MAX_MATCHERS = 64;

function matcherFor(query: CardQuery, where: readonly Filter[]): Matcher {
  const key = JSON.stringify([query.types ?? null, where, query.refersTo ?? null]);
  let matcher = matchers.get(key);
  if (!matcher) {
    if (matchers.size >= MAX_MATCHERS) matchers.clear();
    matcher = {
      types: query.types && new Set(query.types),
      where,
      refersTo: query.refersTo,
      placed: where.some((f) => "meta" in f && PLACED.has(f.meta)),
      revision: cardTypesRevision(),
      memo: new WeakMap(),
    };
    matchers.set(key, matcher);
  }
  if (matcher.revision !== cardTypesRevision()) {
    matcher.revision = cardTypesRevision();
    matcher.memo = new WeakMap();
  }
  return matcher;
}

function matches(matcher: Matcher, tree: CardNode, node: CardNode): boolean {
  if (matcher.types && !matcher.types.has(node.type)) return false;
  if (matcher.refersTo !== undefined && !selectCardRefs(tree, node.id).includes(matcher.refersTo)) {
    return false;
  }
  return matcher.where.every((f) => passes(fieldValue(tree, node, f), f));
}

/**
 * Matching ids in `node`'s subtree, `node` first, in outline order. Bin items (trash, archives,
 * decision 159) and the templates card's descendants are skipped, as search skips them (spec
 * 05-shell §7).
 */
function collect(matcher: Matcher, tree: CardNode, node: CardNode): readonly CardId[] {
  if (node.type === "dock") return NONE;
  const memo = !matcher.placed && !selectVolatile(tree, node.id);
  const known = memo ? matcher.memo.get(node) : undefined;
  if (known) return known;
  const own = matches(matcher, tree, node);
  const inner =
    node.type === TEMPLATES_TYPE
      ? NONE
      : liveChildren(node).flatMap((child) => collect(matcher, tree, child));
  const found = own ? [node.id, ...inner] : inner.length > 0 ? inner : NONE;
  if (memo) matcher.memo.set(node, found);
  return found;
}

/** Whether `collect` from `rootId` skips card `id` inside it: a template's, a dock card or its tab. */
function skipped(tree: CardNode, id: CardId, rootId: CardId): boolean {
  const path = selectPath(tree, id);
  const below = path.slice(path.findIndex((n) => n.id === rootId) + 1);
  return below.some((n) => n.type === DOCK_TYPE || (n.type === TEMPLATES_TYPE && n.id !== id));
}

/** JSON type rank for mixed-type sorting: boolean < number < string < other. */
function rank(value: JsonValue): number {
  switch (typeof value) {
    case "boolean":
      return 0;
    case "number":
      return 1;
    case "string":
      return 2;
    default:
      return 3;
  }
}

/** Compares two present values of a sort key, ascending (spec 04-facts-query §3.3). */
function compareValues(a: JsonValue, b: JsonValue): number {
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 3) return 0;
  const x = a as boolean | number | string;
  const y = b as boolean | number | string;
  return x < y ? -1 : x > y ? 1 : 0;
}

/** `ids` sorted by `keys`: missing values last in both directions, ties in the given order. */
function sorted(tree: CardNode, ids: readonly CardId[], keys: readonly SortKey[]): CardId[] {
  const rows = ids.map((id, at) => {
    const node = selectNode(tree, id);
    return { id, at, values: keys.map((k) => (node ? fieldValue(tree, node, k) : undefined)) };
  });
  rows.sort((a, b) => {
    for (let i = 0; i < keys.length; i++) {
      const x = a.values[i];
      const y = b.values[i];
      if (x === undefined || y === undefined) {
        if (x !== y) return x === undefined ? 1 : -1;
        continue;
      }
      const order = compareValues(x, y) * (keys[i]?.dir === "desc" ? -1 : 1);
      if (order !== 0) return order;
    }
    return a.at - b.at;
  });
  return rows.map((r) => r.id);
}

/** `items` grouped by `field`: first appearance order, the missing (`null`) group last. */
function grouped(tree: CardNode, items: readonly CardRead[], field: FieldRef): CardQueryGroup[] {
  const groups: { value: JsonValue; items: CardRead[] }[] = [];
  const missing: CardRead[] = [];
  for (const item of items) {
    const node = selectNode(tree, item.meta.id);
    const value = node ? fieldValue(tree, node, field) : undefined;
    if (value === undefined || value === null) {
      missing.push(item);
      continue;
    }
    const group = groups.find((g) => jsonEqual(g.value, value));
    if (group) group.items.push(item);
    else groups.push({ value, items: [item] });
  }
  return missing.length > 0 ? [...groups, { value: null, items: missing }] : groups;
}

/** How a query run evaluates function references in filter operands (decision 160). */
export interface QueryRun {
  /** The reading card's type policy. */
  readonly policy?: FunctionPolicy | undefined;
  /** The run's time (ISO); default the summary clock. */
  readonly now?: string;
}

/**
 * The cards inside `scope` (or inside `under`, which must lie in it) that match `query`, never
 * `scope` itself nor `exclude` (the reading card). `query` must already pass `queryProblem`.
 * Refusals: `notFound` for a missing `under` or scope, `outsideScope` for an `under` outside.
 */
export function queryCards(
  tree: CardNode,
  scope: CardId,
  query: CardQuery,
  exclude?: CardId,
  run: QueryRun = {},
): CardQueryResult | Refusal {
  const rootId = query.under ?? scope;
  const root = selectNode(tree, rootId);
  if (!root) return NOT_FOUND;
  if (!within(tree, rootId, scope)) return outsideScope(rootId);
  const now = run.now ?? summaryNow();
  const where = (query.where ?? []).map((f) =>
    "value" in f && isFnRef(f.value)
      ? ({
          ...f,
          value: evaluate(f.value, { now, ...(run.policy ? { policy: run.policy } : {}) }),
        } as Filter)
      : f,
  );
  const matcher = matcherFor(query, where);
  const found = query.ids
    ? query.ids.filter((id) => {
        const node = selectNode(tree, id);
        return (
          !!node &&
          id !== rootId &&
          within(tree, id, rootId) &&
          !selectInBin(tree, id) &&
          !skipped(tree, id, rootId) &&
          matches(matcher, tree, node)
        );
      })
    : liveChildren(root).flatMap((child) => collect(matcher, tree, child));
  const kept = exclude === undefined ? found : found.filter((id) => id !== exclude);
  const ordered = query.sort?.length ? sorted(tree, kept, query.sort) : kept;
  const offset = query.offset ?? 0;
  const items = ordered.slice(offset, offset + (query.limit ?? QUERY_LIMIT)).flatMap((id) => {
    const meta = selectCardMeta(tree, id);
    return meta ? [cardRead(tree, id, meta)] : [];
  });
  return query.group
    ? { items, total: kept.length, groups: grouped(tree, items, query.group) }
    : { items, total: kept.length };
}

/**
 * The matches of card `id`'s `queryOf` in its read scope, as child summaries (`env.matches`,
 * spec 02-card-types §3); none for a type without one or a query that does not pass `queryProblem`.
 */
export function queryMatches(tree: CardNode, id: CardId): readonly ChildSummary[] {
  const node = selectNode(tree, id);
  const def = node && getCardType(node.type);
  if (!node || !def?.queryOf || !dataValid(def, node.data)) return [];
  let query: CardQuery;
  try {
    query = def.queryOf(publicData(def, node.data, summaryNow()));
  } catch (error) {
    console.error(error);
    return [];
  }
  if (queryProblem(query) !== true) return [];
  const result = queryCards(tree, readScopeOf(tree, id), query, id, {
    ...(def.functions ? { policy: def.functions } : {}),
  });
  return isRefusal(result) ? [] : result.items;
}

/**
 * Whether two results show the same: the same item objects, total and groups, or an equal refusal.
 */
function sameResult(a: CardQueryResult | Refusal, b: CardQueryResult | Refusal): boolean {
  if (isRefusal(a) || isRefusal(b)) return isRefusal(a) && isRefusal(b) && jsonEqual(a, b);
  const sameItems = (x: readonly CardRead[], y: readonly CardRead[]) =>
    x.length === y.length && x.every((item, i) => item === y[i]);
  const ga = a.groups;
  const gb = b.groups;
  return (
    a.total === b.total &&
    sameItems(a.items, b.items) &&
    (ga === undefined) === (gb === undefined) &&
    (!ga ||
      !gb ||
      (ga.length === gb.length &&
        ga.every((g, i) => {
          const h = gb[i];
          return !!h && jsonEqual(g.value, h.value) && sameItems(g.items, h.items);
        })))
  );
}

/**
 * The query's JSON as a cache key; undefined for a value JSON cannot hold (a cycle, or no value
 * at all, which `JSON.stringify` returns as undefined despite its type).
 */
function keyOf(query: unknown): string | undefined {
  try {
    return JSON.stringify(query);
  } catch {
    return undefined;
  }
}

/**
 * A reader's query function (one per view mount): `query` checked against the schema, then run
 * in `scope` without `exclude`; the previous result object (a refusal too) while nothing it shows
 * changed, so a caller may compare results by reference (`ctx.watch`, React's
 * `useSyncExternalStore`). A query reading outside the tree's own change (function references,
 * summaries that read references) runs again on every call, keeping the object while equal.
 */
export function cardQuerier(
  run: QueryRun = {},
): (tree: CardNode, scope: CardId, query: unknown, exclude?: CardId) => CardQueryResult | Refusal {
  const last = new Map<
    string,
    { tree: CardNode; scope: CardId; revision: number; result: CardQueryResult | Refusal }
  >();
  return (tree, scope, query, exclude) => {
    const key = keyOf(query);
    if (key === undefined) return NOT_JSON;
    const prev = last.get(key);
    const revision = cardTypesRevision();
    const stable = !key.includes('"fn"') && !selectVolatile(tree, tree.id);
    if (prev?.tree === tree && prev.scope === scope && prev.revision === revision && stable) {
      return prev.result;
    }
    const problem = queryProblem(query);
    const next =
      problem === true ? queryCards(tree, scope, query as CardQuery, exclude, run) : problem;
    const result = prev && sameResult(prev.result, next) ? prev.result : next;
    if (!prev && last.size >= MAX_MATCHERS) last.clear();
    last.set(key, { tree, scope, revision, result });
    return result;
  };
}
