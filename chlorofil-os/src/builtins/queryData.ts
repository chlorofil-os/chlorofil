/**
 * The built-in `query` type's data (spec 04-facts-query §3, §5), nothing domain-specific. Pure, no
 * views.
 */
import {
  type CardLayoutOptions,
  type CardQuery,
  type FieldRef,
  type Filter,
  type FilterOp,
  isPlainObject,
  type JsonValue,
  LAYOUT_NAMES,
  type LayoutName,
  type LayoutSpec,
  MAX_QUERY_LIMIT,
  queryProblem,
  type SortKey,
} from "@/core";

/**
 * A saved view: what it matches, its sort and group, the layout its matches show in (default
 * `list`) and the table's columns.
 */
export interface QueryViewData {
  /** Empty = any type. */
  readonly types: readonly string[];
  /** All must hold. */
  readonly where: readonly Filter[];
  readonly sort?: readonly SortKey[];
  readonly group?: FieldRef;
  readonly layout?: LayoutName;
  /** `table` (and CSV) columns. */
  readonly columns?: readonly FieldRef[];
}

const KEYS = new Set(["types", "where", "sort", "group", "layout", "columns"]);

export const QUERY_TYPE = "query";

/** Results a query view lists. */
const QUERY_VIEW_LIMIT = 100;

export const OP_SIGNS: Readonly<Record<FilterOp, string>> = {
  eq: "=",
  ne: "≠",
  in: "in",
  exists: "exists",
  lt: "<",
  lte: "≤",
  gt: ">",
  gte: "≥",
};

export function isQueryViewData(data: unknown): data is QueryViewData {
  if (!isPlainObject(data) || !Object.keys(data).every((key) => KEYS.has(key))) return false;
  const { types, where, sort, group, layout, columns } = data;
  if (!Array.isArray(types) || !Array.isArray(where)) return false;
  if (layout !== undefined && !LAYOUT_NAMES.some((name) => name === layout)) return false;
  const query = {
    types,
    where,
    ...(sort === undefined ? {} : { sort }),
    ...(group === undefined ? {} : { group }),
  };
  if (queryProblem(query) !== true) return false;
  return (
    columns === undefined ||
    (Array.isArray(columns) &&
      columns.length <= 20 &&
      columns.every((column: unknown) => queryProblem({ group: column }) === true))
  );
}

export function queryOf(data: QueryViewData): CardQuery {
  return {
    ...(data.types.length > 0 ? { types: data.types } : {}),
    ...(data.where.length > 0 ? { where: data.where } : {}),
    ...(data.sort?.length ? { sort: data.sort } : {}),
    limit: QUERY_VIEW_LIMIT,
  };
}

/** The query whose matches the summary counts for the badge. */
export function countQueryOf(data: QueryViewData): CardQuery {
  return {
    ...(data.types.length > 0 ? { types: data.types } : {}),
    ...(data.where.length > 0 ? { where: data.where } : {}),
    limit: MAX_QUERY_LIMIT,
  };
}

/** The layout a saved view mounts, its query as the source. */
export function layoutOf(data: QueryViewData): LayoutSpec {
  const options: CardLayoutOptions = {
    ...(data.group ? { group: data.group } : {}),
    ...(data.columns?.length ? { columns: data.columns.map((ref) => ({ ref })) } : {}),
  };
  return {
    source: queryOf(data),
    layout: data.layout ?? "list",
    ...(Object.keys(options).length > 0 ? { options } : {}),
  };
}

/** The fact key, or the meta field's name. */
export function fieldText(field: FieldRef): string {
  return "fact" in field ? field.fact : field.meta;
}

/** Numbers, booleans and null plain, the rest as JSON (strings quoted). */
function operandText(value: JsonValue): string {
  return typeof value === "number" || typeof value === "boolean" || value === null
    ? String(value)
    : JSON.stringify(value);
}

/** "tasks.open > 0", `status in ["open","blocked"]`, "due exists", "due missing". */
export function filterText(filter: Filter): string {
  const field = fieldText(filter);
  if (filter.op === "exists") return `${field} ${filter.value === false ? "missing" : "exists"}`;
  return `${field} ${OP_SIGNS[filter.op]} ${operandText(filter.value)}`;
}

/** For the summary and `describe`: "task · tasks.open > 0". */
export function queryText(data: QueryViewData): string {
  return [...data.types, ...data.where.map(filterText)].join(" · ");
}

/**
 * One typed operand: `true` / `false` / `null`, a number, else the text as a string (quotes around
 * it are dropped). Undefined for blank text.
 */
function scalar(text: string): JsonValue | undefined {
  const t = text.trim();
  if (!t) return undefined;
  if (t === "true" || t === "false") return t === "true";
  if (t === "null") return null;
  if (/^-?\d+(\.\d+)?(e-?\d+)?$/i.test(t)) return Number(t);
  return /^".*"$/.test(t) ? t.slice(1, -1) : t;
}

/** The filter the editor's inputs make, or undefined while they make none. */
export function filterFrom(field: FieldRef, op: FilterOp, text: string): Filter | undefined {
  if (op === "exists") return { ...field, op };
  if (op === "in") {
    const values = text.split(",").map(scalar);
    if (values.some((v) => v === undefined)) return undefined;
    return { ...field, op, value: values as JsonValue[] };
  }
  const value = scalar(text);
  if (value === undefined) return undefined;
  if (op === "eq" || op === "ne") return { ...field, op, value };
  return typeof value === "number" || typeof value === "string"
    ? { ...field, op, value }
    : undefined;
}
