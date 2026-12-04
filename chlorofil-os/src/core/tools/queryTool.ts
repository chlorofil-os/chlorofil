/**
 * `workspace.card.query` (spec 07-commands §5.1, spec 04-facts-query §3, decisions 139, 149, 167):
 * the read provision's query for registry callers. Cards inside `cardId` (default: the caller's
 * scope root, else the root) that match the filters, sorted and grouped, with meta, summary and
 * location; never `data`. The registry's scope step covers `cardId`, so the assistant queries its
 * own scope only. With `format` the result is a file (`ToolFile`): CSV with a header row and one
 * row per item, or the result as JSON, named `chlorofil-workspace-YYYY-MM-DD.<format>` (below the
 * root `chlorofil-<scope title slug>-…`).
 */
import type { CommandRegistry, ToolFile } from "../commandTypes";
import { toCsv, csvValue } from "../csv";
import { exportFileName } from "../exportImport";
import type { JsonValue } from "../jsonSchema";
import { type CardNode, ROOT_ID } from "../model";
import {
  type CardQuery,
  type CardRead,
  fieldValue,
  type FieldRef,
  MAX_QUERY_LIMIT,
  META_FIELDS,
  QUERY_PROPERTIES,
  queryCards,
  queryProblem,
} from "../query";
import { isRefusal, refuse, type Refusal } from "../refusal";
import { selectNode } from "../selectors";
import { ToolError } from "../toolResults";
import { CARD_ID, cardExists, READ_ONLY } from "./common";

/** A CSV column (decision 167): a field, or the item's location, and its header. */
export type QueryColumn = { readonly label?: string } & (FieldRef | { readonly location: true });

const COLUMNS = {
  type: "array",
  maxItems: 50,
  description:
    "With format csv: the columns, each { fact }, { meta } or { location: true }, with an optional label (the header; default the fact or meta name, or location). Default: id, number, type, title, location, then every fact the items have, in order of appearance.",
  items: {
    type: "object",
    properties: {
      fact: { type: "string", minLength: 1, maxLength: 100 },
      meta: { type: "string", enum: META_FIELDS },
      location: { type: "boolean" },
      label: { type: "string", minLength: 1, maxLength: 100 },
    },
    additionalProperties: false,
  },
} as const;

/** Why `columns` holds a column that names not exactly one of fact, meta and location. */
function columnsProblem(columns: readonly Readonly<Record<string, unknown>>[]): true | Refusal {
  const at = columns.findIndex(
    (c) =>
      Number(c["fact"] !== undefined) +
        Number(c["meta"] !== undefined) +
        Number(c["location"] !== undefined) !==
      1,
  );
  if (at < 0) return true;
  const details = `columns/${at} must name exactly one of fact, meta and location`;
  return refuse("invalidArguments", `Invalid arguments: ${details}`, { details });
}

const DEFAULT_COLUMNS: readonly QueryColumn[] = [
  { meta: "id" },
  { meta: "number" },
  { meta: "type" },
  { meta: "title" },
  { location: true },
];

/** The default columns of `items`: `DEFAULT_COLUMNS`, then each fact in order of appearance. */
function defaultColumns(items: readonly CardRead[]): QueryColumn[] {
  const facts = new Set<string>();
  for (const item of items) for (const key of Object.keys(item.summary.facts ?? {})) facts.add(key);
  return [...DEFAULT_COLUMNS, ...[...facts].map((fact) => ({ fact }))];
}

const headerOf = (column: QueryColumn): string =>
  column.label ?? ("fact" in column ? column.fact : "meta" in column ? column.meta : "location");

/** A column's value on `item` of `tree`. */
function cellOf(tree: CardNode, item: CardRead, column: QueryColumn): JsonValue | undefined {
  if ("location" in column) return item.location;
  if ("fact" in column) return item.summary.facts?.[column.fact];
  const node = selectNode(tree, item.meta.id);
  return node ? fieldValue(tree, node, column) : undefined;
}

/**
 * Query `items` of `tree` as CSV (decision 167): a header row, then one row per item, in the
 * query's order; `columns` default to `defaultColumns`.
 */
export function queryCsv(
  tree: CardNode,
  items: readonly CardRead[],
  columns?: readonly QueryColumn[],
): string {
  const cols = columns && columns.length > 0 ? columns : defaultColumns(items);
  return toCsv([
    cols.map(headerOf),
    ...items.map((item) => cols.map((c) => csvValue(cellOf(tree, item, c)))),
  ]);
}

/** Registers the tool; returns its unregister function in a list. */
export function registerQueryTool(registry: CommandRegistry): (() => void)[] {
  return [
    registry.register({
      name: "workspace.card.query",
      title: "Query cards",
      description:
        "Cards inside cardId (default: your scope, else the whole workspace; never cardId itself) matching every filter: types, ids, refersTo and where (on a summary fact or a meta field). Outline order unless sort; group partitions the items. Each with meta, summary and location; never data. Bins and the templates card are skipped. At most limit items after skipping offset (paging), the total, the groups. format csv or json returns a file (limit default: the maximum).",
      inputSchema: {
        type: "object",
        properties: {
          cardId: CARD_ID,
          ...QUERY_PROPERTIES,
          format: { type: "string", enum: ["json", "csv"] },
          columns: COLUMNS,
        },
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      canCall: ({ cardId, format: _format, columns, ...query }, { state }) => {
        const problem = queryProblem(query);
        if (problem !== true) return problem;
        const cols = columns ? columnsProblem(columns) : true;
        if (cols !== true) return cols;
        return cardId === undefined ? true : cardExists(state, cardId);
      },
      handler: ({ cardId, format, columns, ...query }, env) => {
        const scope = cardId ?? env.scope ?? ROOT_ID;
        const { tree } = env.state;
        const limited = format && query.limit === undefined ? { limit: MAX_QUERY_LIMIT } : {};
        const result = queryCards(tree, scope, { ...query, ...limited } as CardQuery);
        if (isRefusal(result)) throw new ToolError(result);
        const read = ({ meta, summary, location }: CardRead) => ({ meta, summary, location });
        const items = result.items.map(read);
        const groups = result.groups?.map((g) => ({ value: g.value, items: g.items.map(read) }));
        const body = { items, total: result.total, ...(groups ? { groups } : {}) };
        if (format === undefined) return body;
        const title = scope === ROOT_ID ? undefined : selectNode(tree, scope)?.title;
        const name = exportFileName(env.now(), title).replace(/\.json$/, `.${format}`);
        const file: ToolFile["file"] =
          format === "json"
            ? { name, mime: "application/json", text: JSON.stringify(body, null, 2) }
            : {
                name,
                mime: "text/csv",
                text: queryCsv(tree, result.items, columns as readonly QueryColumn[] | undefined),
              };
        return { file };
      },
      _meta: { "chlorofil/clientOnly": true },
    }),
  ];
}
