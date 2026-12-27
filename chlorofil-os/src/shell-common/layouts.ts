/**
 * Layout rules (spec 03-views §3, decisions 154, 156, 166) every shell renders the same way: the
 * items a layout spec selects (a card's children or a query's matches in its read scope), their
 * groups, the value of a fact, meta or runtime field on an item, table columns and cell editors,
 * board lanes, the calendar month and timeline bars, and the registry call a cell edit or a drop
 * makes. Framework-free and pure apart from `checkCall`; each shell draws the result in its own
 * DOM.
 */
import {
  actionToolName,
  cardFieldSchema,
  type BinItem,
  type CardId,
  type CardLayoutOptions,
  type CardNode,
  type CardQuery,
  type CardQueryResult,
  type CardRead,
  cardRead,
  type CommandRegistry,
  type FieldDef,
  type FieldRef,
  fieldsOfSchema,
  fieldValue,
  getCardType,
  isBatchAction,
  isCardRef,
  isLeafType,
  isPlainObject,
  isRefusal,
  jsonEqual,
  type JsonObject,
  type JsonValue,
  type LayoutColumn,
  type LayoutField,
  type LayoutName,
  type LayoutSpec,
  liveChildren,
  MAX_QUERY_LIMIT,
  queryCards,
  readCard,
  readScopeOf,
  type Refusal,
  selectBinView,
  selectCardMeta,
  selectNode,
  selectTrash,
  TRASH_TYPE,
  type WorkspaceState,
} from "@/core";
import { BIN_FACTS, type BinFact, binFactLabel, binFactValue } from "./binFacts";
import { fill, resultText, type ShellStrings, shellLocale } from "./strings";

/** One item of a layout: the card, as a reader sees it, and its node (for runtime fields). */
export interface LayoutItem {
  readonly id: CardId;
  readonly node: CardNode;
  readonly read: CardRead;
  /** A leaf card (decision 156): never a grid tile; rows embed its thumbnail view. */
  readonly leaf: boolean;
  /**
   * A bin's item (decision 198): its facts as the bin lists them, and whether the bin is an
   * archive.
   */
  readonly bin?: LayoutBin;
}

/** A bin item's facts on a layout item (`binFacts.ts` words them). */
export interface LayoutBin {
  readonly item: BinItem;
  readonly archive: boolean;
}

/** A group header and its items (spec 03-views §3.1 `group`); one unnamed group without `group`. */
export interface LayoutGroup {
  readonly key: string;
  /** The group's value; `null` for the cards without one. */
  readonly value: JsonValue;
  readonly items: readonly LayoutItem[];
}

/**
 * What a layout spec selects in `state` for the card `ownerId`: its items, grouped, or why none.
 */
export interface LayoutSource {
  readonly items: readonly LayoutItem[];
  readonly groups: readonly LayoutGroup[];
  /** The matches before the cut at the query's limit. */
  readonly total: number;
  readonly refusal?: Refusal;
}

const NO_ITEMS: readonly LayoutItem[] = [];

/** The items of `reads`, with their nodes; a card gone since is left out. */
function itemsOf(state: WorkspaceState, reads: readonly CardRead[]): LayoutItem[] {
  return reads.flatMap((read) => {
    const node = selectNode(state.tree, read.meta.id);
    return node ? [{ id: node.id, node, read, leaf: isLeafType(node.type) }] : [];
  });
}

/** `result` as a source: its items and groups (one group of all without `group`). */
function sourceOf(state: WorkspaceState, result: CardQueryResult): LayoutSource {
  const items = itemsOf(state, result.items);
  const byId = new Map(items.map((item) => [item.id, item]));
  const groups = result.groups
    ? result.groups.map((g) => ({
        key: JSON.stringify(g.value),
        value: g.value,
        items: g.items.flatMap((read) => byId.get(read.meta.id) ?? []),
      }))
    : [{ key: "", value: null, items }];
  return { items, groups, total: result.total };
}

/**
 * A bin's items as layout items (decision 188), newest first as its own list shows them: bin
 * items are read-only and no query reads them, so they are read directly and neither sorted nor
 * grouped. Each carries its bin facts (decision 198).
 */
function binSource(tree: CardNode, ownerId: CardId): LayoutSource {
  const archive = selectTrash(tree)?.id !== ownerId;
  const items = selectBinView(tree, ownerId).flatMap((bin): LayoutItem[] => {
    const node = selectNode(tree, bin.id);
    const meta = selectCardMeta(tree, bin.id);
    return node && meta
      ? [
          {
            id: node.id,
            node,
            read: cardRead(tree, node.id, meta),
            leaf: isLeafType(node.type),
            bin: { item: bin, archive },
          },
        ]
      : [];
  });
  return { items, groups: [{ key: "", value: null, items }], total: items.length };
}

/**
 * The items of `spec` for the card `ownerId` (spec 03-views §3.1): its live children (in order, or
 * by `options.sort`, grouped by `options.group`, neither on a `canvas`, decision 254; the trash's items, `binSource`), or the cards its
 * query matches in the owner's read scope without the owner, sorted and grouped as the options say
 * over the query's own.
 */
export function layoutSource(
  state: WorkspaceState,
  ownerId: CardId,
  spec: LayoutSpec,
): LayoutSource {
  const { tree } = state;
  const owner = selectNode(tree, ownerId);
  if (!owner) return { items: NO_ITEMS, groups: [], total: 0 };
  const { sort, group } = spec.layout === "canvas" ? {} : (spec.options ?? {});
  if (spec.source === "children") {
    if (owner.type === TRASH_TYPE) return binSource(tree, ownerId);
    if (!sort?.length && !group) {
      const items = liveChildren(owner).flatMap((child): LayoutItem[] => {
        const read = readCard(tree, ownerId, child.id);
        return isRefusal(read)
          ? []
          : [{ id: child.id, node: child, read, leaf: isLeafType(child.type) }];
      });
      return { items, groups: [{ key: "", value: null, items }], total: items.length };
    }
    const query: CardQuery = {
      ids: liveChildren(owner)
        .map((c) => c.id)
        .slice(0, MAX_QUERY_LIMIT),
      ...(sort?.length ? { sort } : {}),
      ...(group ? { group } : {}),
      limit: MAX_QUERY_LIMIT,
    };
    const result = queryCards(tree, ownerId, query);
    return isRefusal(result)
      ? { items: NO_ITEMS, groups: [], total: 0, refusal: result }
      : sourceOf(state, result);
  }
  const query: CardQuery = {
    ...spec.source,
    ...(sort?.length ? { sort } : {}),
    ...(group ? { group } : {}),
  };
  const result = queryCards(tree, readScopeOf(tree, ownerId), query, ownerId);
  return isRefusal(result)
    ? { items: NO_ITEMS, groups: [], total: 0, refusal: result }
    : sourceOf(state, result);
}

/**
 * A runtime field's value on `node` (`data.fields.<name>`, spec 03-views §3.4); undefined when
 * unset.
 */
export function runtimeField(node: CardNode, name: string): JsonValue | undefined {
  const data = node.data;
  if (!isPlainObject(data)) return undefined;
  const fields = data["fields"];
  if (!isPlainObject(fields) || !Object.hasOwn(fields, name)) return undefined;
  const value = fields[name];
  return value === undefined ? undefined : (value as JsonValue);
}

/** The value of `ref` on `item` (spec 03-views §3): a fact, a meta field or a runtime field. */
export function layoutValue(
  state: WorkspaceState,
  item: LayoutItem,
  ref: LayoutField,
): JsonValue | undefined {
  if ("field" in ref) return runtimeField(item.node, ref.field);
  return fieldValue(state.tree, item.node, ref);
}

/** A field's name as a header shows it: the fact key, meta field or runtime field name. */
export function fieldName(ref: LayoutField): string {
  if ("field" in ref) return ref.field;
  return "fact" in ref ? ref.fact : ref.meta;
}

/**
 * A field as the layout and query editors write it in one text input: `meta:<field>`,
 * `field:<name>` or a fact key (spec 03-views §3).
 */
export function fieldText(ref: LayoutField): string {
  if ("field" in ref) return `field:${ref.field}`;
  return "fact" in ref ? ref.fact : `meta:${ref.meta}`;
}

/** The field `fieldText` writes, or undefined for blank text or an unknown meta field. */
export function parseFieldText(text: string): LayoutField | undefined {
  const t = text.trim();
  if (!t) return undefined;
  if (t.startsWith("field:")) {
    const name = t.slice(6).trim();
    return name ? { field: name } : undefined;
  }
  if (t.startsWith("meta:")) {
    const meta = t.slice(5).trim();
    const known = [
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
    const field = known.find((m) => m === meta);
    return field ? { meta: field } : undefined;
  }
  return { fact: t };
}

/**
 * A value as a cell or label shows it: text as is, a reference by its target's title, JSON else.
 */
export function valueText(state: WorkspaceState, value: JsonValue | undefined): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (isCardRef(value)) return selectNode(state.tree, value.ref)?.title ?? "";
  return JSON.stringify(value);
}

/** A value as an input holds it: "" for none, JSON for an object or array, else its text. */
export function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return value === undefined || value === null ? "" : JSON.stringify(value);
}

/** How a cell edits its value: a select of options, a checkbox, a number or text input. */
export type EditorKind = "select" | "boolean" | "number" | "text";

/** A table cell's editor (spec 03-views §3.2): what it calls and how it takes input. */
export type CellEditor =
  | {
      readonly kind: EditorKind;
      readonly via: "action";
      /** `card.<itemType>.<edit>`. */
      readonly tool: string;
      readonly options?: readonly JsonValue[];
    }
  | {
      readonly kind: EditorKind;
      readonly via: "field";
      readonly field: FieldDef;
      readonly options?: readonly JsonValue[];
    };

/**
 * One table column as shown: its header and either a layout column (value reader and editor
 * maker) or a bin fact of the items (decision 198), read-only.
 */
export type TableColumn = {
  readonly key: string;
  readonly label: string;
} & (
  | { readonly column: LayoutColumn; readonly bin?: undefined }
  | { readonly bin: BinFact; readonly column?: undefined }
);

/** The fields the parent's `fieldsFor` gives `item` (spec 03-views §3.4), by name. */
function fieldDefsOf(state: WorkspaceState, item: LayoutItem): readonly FieldDef[] {
  const schema = cardFieldSchema(state.tree, item.id);
  return schema ? fieldsOfSchema(schema) : [];
}

/** Whether `column` is the title column (`{ meta: "title" }`). */
export function isTitleColumn(column: LayoutColumn): boolean {
  return "meta" in column.ref && column.ref.meta === "title";
}

/**
 * `columns` with the title column first when they name none, else as given (spec 03-views §3.1,
 * decision 276): the title cell is a row's mouse Open.
 */
export function withTitleColumn(columns: readonly LayoutColumn[]): LayoutColumn[] {
  return columns.some(isTitleColumn) ? [...columns] : [{ ref: { meta: "title" } }, ...columns];
}

/**
 * The table's columns (spec 03-views §3.1): `options.columns` (the title first when they name
 * none, decision 276), else the title, the runtime fields of the items (children sources) and the
 * facts the items publish (up to 6), in first-seen order; then, for a bin's items, its facts From,
 * Deleted (Archived) and Removed for good (decision 198).
 */
export function tableColumns(
  state: WorkspaceState,
  items: readonly LayoutItem[],
  options: CardLayoutOptions | undefined,
  strings: ShellStrings,
  children: boolean,
): TableColumn[] {
  const named = options?.columns;
  const columns: LayoutColumn[] = named
    ? withTitleColumn(named)
    : [
        { ref: { meta: "title" }, label: strings.layoutTitleColumn },
        ...fieldColumns(state, items, children),
        ...factColumns(items),
      ];
  const shown: TableColumn[] = columns.map((column, i) => ({
    key: `${i}:${fieldText(column.ref)}`,
    label:
      column.label ??
      (isTitleColumn(column) ? strings.layoutTitleColumn : fieldLabel(state, items, column.ref)),
    column,
  }));
  const bin = items.find((item) => item.bin)?.bin;
  if (!bin) return shown;
  return [
    ...shown,
    ...BIN_FACTS.map((fact) => ({
      key: `bin:${fact}`,
      label: binFactLabel(strings, fact, bin.archive),
      bin: fact,
    })),
  ];
}

/** The value `column` reads on `item`: a layout field's, or the item's bin fact. */
export function columnValue(
  state: WorkspaceState,
  item: LayoutItem,
  column: TableColumn,
): JsonValue | undefined {
  if (column.bin) return item.bin ? binFactValue(item.bin.item, column.bin) : undefined;
  return layoutValue(state, item, column.column.ref);
}

/** A column's header: a runtime field's schema title, else its name. */
function fieldLabel(state: WorkspaceState, items: readonly LayoutItem[], ref: LayoutField): string {
  if ("field" in ref) {
    for (const item of items) {
      const def = fieldDefsOf(state, item).find((f) => f.name === ref.field);
      if (def) return def.label;
    }
  }
  return fieldName(ref);
}

/** `{ field }` columns for every runtime field of the items, in first-seen order. */
function fieldColumns(
  state: WorkspaceState,
  items: readonly LayoutItem[],
  children: boolean,
): LayoutColumn[] {
  if (!children) return [];
  const names: string[] = [];
  for (const item of items) {
    for (const def of fieldDefsOf(state, item)) {
      if (!names.includes(def.name)) names.push(def.name);
    }
  }
  return names.map((field) => ({ ref: { field } }));
}

/** `{ fact }` columns for the facts the items publish, at most 6, in first-seen order. */
function factColumns(items: readonly LayoutItem[]): LayoutColumn[] {
  const keys: string[] = [];
  for (const item of items) {
    for (const key of Object.keys(item.read.summary.facts ?? {})) {
      if (!keys.includes(key)) keys.push(key);
      if (keys.length >= 6) return keys.map((fact) => ({ ref: { fact } }));
    }
  }
  return keys.map((fact) => ({ ref: { fact } }));
}

/**
 * The editor kind a schema implies: an enum's select, a boolean's checkbox, a number, else text.
 */
function kindOf(schema: {
  readonly type?: unknown;
  readonly enum?: readonly JsonValue[];
}): EditorKind {
  if (schema.enum && schema.enum.length > 0) return "select";
  if (schema.type === "boolean") return "boolean";
  return schema.type === "number" || schema.type === "integer" ? "number" : "text";
}

/**
 * The editor of `column` on `item` (spec 03-views §3.2), or undefined when the cell is read-only: a
 * runtime field edits through `workspace.card.setData` (its schema's control), a column with
 * `edit` through the item type's action with `{ value }` when the type has it and the action's
 * `canCall` takes the card now; never on a read-only card (`readOnly`).
 */
export function cellEditor(
  registry: CommandRegistry,
  state: WorkspaceState,
  item: LayoutItem,
  column: LayoutColumn,
  readOnly: boolean,
): CellEditor | undefined {
  if (readOnly) return undefined;
  const { ref, edit } = column;
  if ("field" in ref) {
    const field = fieldDefsOf(state, item).find((f) => f.name === ref.field);
    if (!field) return undefined;
    const canSet = registry.checkCall(
      "workspace.card.setData",
      { cardId: item.id, data: item.node.data as JsonValue },
      "ui",
    );
    if (canSet !== true) return undefined;
    return {
      kind: kindOf(field.schema),
      via: "field",
      field,
      ...(field.options ? { options: field.options } : {}),
    };
  }
  if (edit === undefined) return undefined;
  const action = getCardType(item.node.type)?.actions?.[edit];
  if (!action || isBatchAction(action)) return undefined;
  const tool = actionToolName(item.node.type, edit);
  const value = action.inputSchema.properties["value"];
  if (!value) return undefined;
  const sample = registry.checkCall(tool, { cardId: item.id, value: sampleOf(value) }, "ui");
  if (sample !== true && sample.code !== "invalidArguments") return undefined;
  return {
    kind: kindOf(value),
    via: "action",
    tool,
    ...(value.enum ? { options: value.enum } : {}),
  };
}

/** A value `schema` accepts, so a cell's `canCall` can be judged before a value is typed. */
function sampleOf(schema: {
  readonly type?: unknown;
  readonly enum?: readonly JsonValue[];
}): JsonValue {
  if (schema.enum?.[0] !== undefined) return schema.enum[0];
  if (schema.type === "boolean") return false;
  return schema.type === "number" || schema.type === "integer" ? 0 : "x";
}

/** An editor's typed input as the value it writes: a number from a number field, else as given. */
export function editorValue(editor: CellEditor, raw: string | boolean): JsonValue | undefined {
  if (typeof raw === "boolean") return raw;
  if (editor.kind === "select") {
    const option = editor.options?.find((o) => textOf(o) === raw);
    return option === undefined ? raw : option;
  }
  if (editor.kind === "number") {
    if (raw.trim() === "") return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : raw;
  }
  return raw;
}

/**
 * The registry call a cell edit makes (spec 03-views §3.2): the item type's action with `{ value
 * }`, or `workspace.card.setData` writing `data.fields.<name>` (an empty value removes it).
 */
export function cellCall(
  editor: CellEditor,
  item: LayoutItem,
  value: JsonValue | undefined,
): { readonly tool: string; readonly args: JsonObject } {
  if (editor.via === "action") {
    return { tool: editor.tool, args: { cardId: item.id, value: value ?? null } };
  }
  return {
    tool: "workspace.card.setData",
    args: { cardId: item.id, data: withField(item.node.data, editor.field.name, value) },
  };
}

/** `data` with runtime field `name` set to `value` (removed when undefined), spec 03-views §3.4. */
export function withField(data: unknown, name: string, value: JsonValue | undefined): JsonValue {
  const base: JsonObject = isPlainObject(data) ? (data as JsonObject) : {};
  const old = base["fields"];
  const kept = Object.entries(isPlainObject(old) ? old : {}).filter(([key]) => key !== name);
  const fields: Record<string, JsonValue> = Object.fromEntries(kept);
  if (value !== undefined) fields[name] = value;
  return { ...base, fields };
}

/** Values compared for lane order: by JSON type, then naturally (spec 04-facts-query §3.3). */
export function compareValues(a: JsonValue, b: JsonValue): number {
  const rank = (v: JsonValue) =>
    typeof v === "boolean" ? 0 : typeof v === "number" ? 1 : typeof v === "string" ? 2 : 3;
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 3) return JSON.stringify(a).localeCompare(JSON.stringify(b));
  const x = a as boolean | number | string;
  const y = b as boolean | number | string;
  return x < y ? -1 : x > y ? 1 : 0;
}

/** A board lane (spec 03-views §3.1): its value (`null` for "None"), label and items. */
export interface BoardLane {
  readonly key: string;
  readonly value: JsonValue;
  readonly label: string;
  readonly items: readonly LayoutItem[];
}

/**
 * The board's lanes (spec 03-views §3.1): `options.lanes` in order, else the values of `by` found,
 * sorted; then any value found that the lanes do not name; the cards without a value in a trailing
 * "None" lane (shown only when it has cards).
 */
export function boardLanes(
  state: WorkspaceState,
  items: readonly LayoutItem[],
  options: CardLayoutOptions | undefined,
  strings: ShellStrings,
): BoardLane[] {
  const by = options?.by;
  if (!by) return [{ key: "null", value: null, label: strings.layoutNone, items }];
  const values: JsonValue[] = [...(options.lanes ?? [])];
  const found = items
    .map((item) => layoutValue(state, item, by))
    .filter((v): v is JsonValue => v !== undefined && v !== null);
  const extra: JsonValue[] = [];
  for (const value of found) {
    if (!values.some((v) => jsonEqual(v, value)) && !extra.some((v) => jsonEqual(v, value))) {
      extra.push(value);
    }
  }
  extra.sort(compareValues);
  const lanes = [...values, ...extra].map((value) => ({
    key: JSON.stringify(value),
    value,
    label: valueText(state, value),
    items: items.filter((item) => {
      const v = layoutValue(state, item, by);
      return v !== undefined && jsonEqual(v, value);
    }),
  }));
  const none = items.filter((item) => {
    const v = layoutValue(state, item, by);
    return v === undefined || v === null;
  });
  return none.length > 0
    ? [...lanes, { key: "null", value: null, label: strings.layoutNone, items: none }]
    : lanes;
}

/** The ISO date (`YYYY-MM-DD`) a value starts with, or undefined. */
export function isoDay(value: JsonValue | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const day = /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0];
  if (!day) return undefined;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && dayOf(date) === day ? day : undefined;
}

/** `YYYY-MM-DD` of a UTC date. */
function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** A month (`YYYY-MM`) shifted by `by` months. */
export function shiftMonth(month: string, by: number): string {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  return dayOf(new Date(Date.UTC(y, m - 1 + by, 1))).slice(0, 7);
}

/** The items a calendar day shows before "+N more" (spec 03-views §3.1). */
export const CALENDAR_DAY_ITEMS = 3;

/** One calendar day cell. */
export interface CalendarDay {
  readonly day: string;
  /** The day of the month, 1–31. */
  readonly date: number;
  readonly inMonth: boolean;
  /** The day is today (`today` of `calendarMonth`): the filled `primary` date. */
  readonly today: boolean;
  readonly items: readonly LayoutItem[];
  /** The first `CALENDAR_DAY_ITEMS` of `items`, the ones the day draws. */
  readonly shown: readonly LayoutItem[];
  /** How many of `items` the day does not draw ("+N more"); 0 when all fit. */
  readonly more: number;
}

/** A calendar month (spec 03-views §3.1): weeks Monday to Sunday, and the items with no date. */
export interface CalendarMonth {
  readonly month: string;
  /** "October 2026" in the page's locale. */
  readonly label: string;
  /** The column headers: short weekday names in the page's locale, Monday first ("Mon" … "Sun"). */
  readonly weekdays: readonly string[];
  readonly weeks: readonly (readonly CalendarDay[])[];
  readonly undated: number;
}

/** `YYYY-MM-DD` of `now` by the local clock: the day the calendar marks as today. */
export function todayOf(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * The month grid of `month` (`YYYY-MM`, spec 03-views §3.1): the weekday names, six weeks from the
 * Monday on or before the 1st, each item on the day its `date` value starts with (a day draws
 * `CALENDAR_DAY_ITEMS`, the rest is its `more`); items without one are counted, not shown. `today`
 * (`YYYY-MM-DD`) is the day marked as today.
 */
export function calendarMonth(
  state: WorkspaceState,
  items: readonly LayoutItem[],
  date: LayoutField | undefined,
  month: string,
  locale?: string,
  today: string = todayOf(),
): CalendarMonth {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const start = new Date(first);
  start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const byDay = new Map<string, LayoutItem[]>();
  let undated = 0;
  for (const item of items) {
    const day = date ? isoDay(layoutValue(state, item, date)) : undefined;
    if (!day) {
      undated += 1;
      continue;
    }
    byDay.set(day, [...(byDay.get(day) ?? []), item]);
  }
  const weeks: CalendarDay[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: CalendarDay[] = [];
    for (let d = 0; d < 7; d++) {
      const at = new Date(start);
      at.setUTCDate(start.getUTCDate() + w * 7 + d);
      const day = dayOf(at);
      const all = byDay.get(day) ?? [];
      week.push({
        day,
        date: at.getUTCDate(),
        inMonth: at.getUTCMonth() === m - 1,
        today: day === today,
        items: all,
        shown: all.slice(0, CALENDAR_DAY_ITEMS),
        more: Math.max(0, all.length - CALENDAR_DAY_ITEMS),
      });
    }
    weeks.push(week);
  }
  const shown = locale ?? shellLocale();
  const label = first.toLocaleDateString(shown, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const weekday = new Intl.DateTimeFormat(shown, { weekday: "short", timeZone: "UTC" });
  const weekdays = (weeks[0] ?? []).map((d) => weekday.format(new Date(`${d.day}T00:00:00Z`)));
  return { month, label, weekdays, weeks, undated };
}

/** A timeline bar (spec 03-views §3.1): its item, days and place in percent of the range. */
export interface TimelineBar {
  readonly item: LayoutItem;
  readonly start: string;
  readonly end: string;
  readonly left: number;
  readonly width: number;
}

/** The timeline (spec 03-views §3.1): its first and last day and a bar per item with a start. */
export interface Timeline {
  readonly from: string;
  readonly to: string;
  readonly bars: readonly TimelineBar[];
  readonly undated: number;
}

const DAY_MS = 86_400_000;

/**
 * The timeline of `items` (spec 03-views §3.1): a bar from each item's `start` day to its `end` day
 * (missing or earlier `end`: one day); items without a `start` are counted, not shown. The range
 * runs from the first start to the last end; bars are placed in percent of it.
 */
export function timeline(
  state: WorkspaceState,
  items: readonly LayoutItem[],
  start: LayoutField | undefined,
  end: LayoutField | undefined,
): Timeline {
  const spans: { item: LayoutItem; start: number; end: number }[] = [];
  let undated = 0;
  for (const item of items) {
    const from = start ? isoDay(layoutValue(state, item, start)) : undefined;
    if (!from) {
      undated += 1;
      continue;
    }
    const to = end ? isoDay(layoutValue(state, item, end)) : undefined;
    const a = Date.parse(`${from}T00:00:00Z`);
    const b = to ? Date.parse(`${to}T00:00:00Z`) : a;
    spans.push({ item, start: a, end: Math.max(a, b) });
  }
  if (spans.length === 0) return { from: "", to: "", bars: [], undated };
  const min = Math.min(...spans.map((s) => s.start));
  const max = Math.max(...spans.map((s) => s.end));
  const days = (max - min) / DAY_MS + 1;
  const bars = spans.map((s) => ({
    item: s.item,
    start: dayOf(new Date(s.start)),
    end: dayOf(new Date(s.end)),
    left: (((s.start - min) / DAY_MS) * 100) / days,
    width: (((s.end - s.start) / DAY_MS + 1) * 100) / days,
  }));
  return { from: dayOf(new Date(min)), to: dayOf(new Date(max)), bars, undated };
}

/**
 * The ids of `source` in the order `spec`'s layout draws them (spec 03-views §3.3, decision 201),
 * the order a Shift-click range and ↑/↓ follow: per group, a grid's tiles then its leaf rows; icon
 * cells, list and table rows group by group; a board lane by lane; a calendar by date (a day's "+N
 * more" cards included), then the undated; a timeline's bars as listed. `sort`: the header sort of
 * the layout's table.
 */
export function layoutOrder(
  state: WorkspaceState,
  source: LayoutSource,
  spec: LayoutSpec,
  strings: ShellStrings,
  sort: TableSort | null = null,
): CardId[] {
  const groups = spec.options?.group ? source.groups.map((g) => g.items) : [source.items];
  const ids = (items: readonly LayoutItem[]) => items.map((i) => i.id);
  switch (spec.layout) {
    case "grid":
    case "canvas":
      return groups.flatMap((items) => [
        ...ids(items.filter((i) => !i.leaf)),
        ...ids(items.filter((i) => i.leaf)),
      ]);
    case "icons":
    case "list":
      return groups.flatMap(ids);
    case "table": {
      if (!sort) return groups.flatMap(ids);
      const children = spec.source === "children";
      const columns = tableColumns(state, source.items, spec.options, strings, children);
      return groups.flatMap((items) => ids(tableRows(state, items, columns, sort)));
    }
    case "board":
      return [
        ...new Set(
          boardLanes(state, source.items, spec.options, strings)
            .flatMap((l) => ids(l.items))
            .concat(ids(source.items)),
        ),
      ];
    case "calendar": {
      const date = spec.options?.date;
      const dayOfItem = (item: LayoutItem) =>
        (date ? isoDay(layoutValue(state, item, date)) : undefined) ?? "~";
      return ids([...source.items].sort((a, b) => dayOfItem(a).localeCompare(dayOfItem(b))));
    }
    case "timeline":
    case "tabs":
      return ids(source.items);
  }
}

/**
 * The registry call a drop of `item` on a lane or day makes (spec 03-views §3.2): the item type's
 * `dropAction` with `{ value }`; undefined without one.
 */
export function dropCall(
  item: Pick<LayoutItem, "id" | "node">,
  options: CardLayoutOptions | undefined,
  value: JsonValue,
): { readonly tool: string; readonly args: JsonObject } | undefined {
  const name = options?.dropAction;
  if (!name) return undefined;
  return {
    tool: actionToolName(item.node.type, name),
    args: { cardId: item.id, value },
  };
}

/**
 * Whether a drop of `id` with `value` may happen: the drop action exists and `checkCall` takes it.
 */
export function dropAllowed(
  registry: CommandRegistry,
  state: WorkspaceState,
  id: CardId,
  options: CardLayoutOptions | undefined,
  value: JsonValue,
): boolean {
  const node = selectNode(state.tree, id);
  if (!node) return false;
  const call = dropCall({ id, node }, options, value);
  return !!call && registry.checkCall(call.tool, call.args, "ui") === true;
}

/** "3 without a date" under a calendar or timeline; "" with none. */
export function undatedText(strings: ShellStrings, n: number): string {
  return n > 0 ? fill(strings.layoutUndated, { n }) : "";
}

/** The month (`YYYY-MM`) a calendar opens on: today's (`todayOf`), by the local clock. */
export function currentMonth(now: Date = new Date()): string {
  return todayOf(now).slice(0, 7);
}

/** The layouts a container's layout picker offers, in order (spec 03-views §3.1). */
export const LAYOUT_CHOICES: readonly LayoutName[] = [
  "grid",
  "icons",
  "list",
  "table",
  "tabs",
  "board",
  "calendar",
  "timeline",
  "canvas",
];

/**
 * The layouts a query card offers: `LAYOUT_CHOICES` without `tabs` and `canvas`, which show and
 * place a container's own children (decision 256).
 */
export const QUERY_LAYOUT_CHOICES: readonly LayoutName[] = LAYOUT_CHOICES.filter(
  (l) => l !== "tabs" && l !== "canvas",
);

/** A `FieldRef` (fact or meta) of a layout field, or undefined for a runtime field. */
export function asFieldRef(ref: LayoutField): FieldRef | undefined {
  return "field" in ref ? undefined : ref;
}

/**
 * `items` sorted by `column` (a table header's sort, spec 03-views §3.1): values of one JSON type
 * naturally, mixed types by type, missing values last in both directions, ties in their order.
 */
export function sortItems(
  state: WorkspaceState,
  items: readonly LayoutItem[],
  column: TableColumn,
  dir: "asc" | "desc",
): LayoutItem[] {
  const rows = items.map((item, at) => ({ item, at, value: columnValue(state, item, column) }));
  rows.sort((a, b) => {
    const x = a.value;
    const y = b.value;
    if (x === undefined || y === undefined || x === null || y === null) {
      const missingA = x === undefined || x === null;
      const missingB = y === undefined || y === null;
      return missingA === missingB ? a.at - b.at : missingA ? 1 : -1;
    }
    const order = compareValues(x, y) * (dir === "desc" ? -1 : 1);
    return order === 0 ? a.at - b.at : order;
  });
  return rows.map((r) => r.item);
}

/** A table's header sort: by which column, which way; every group of the layout sorts by it. */
export interface TableSort {
  readonly key: string;
  readonly dir: "asc" | "desc";
}

/**
 * The sort after a press on the header of column `key` (spec 03-views §3.2): ascending, descending,
 * then none, the source's order.
 */
export function nextTableSort(current: TableSort | null, key: string): TableSort | null {
  if (current?.key !== key) return { key, dir: "asc" };
  return current.dir === "asc" ? { key, dir: "desc" } : null;
}

/** A table's rows: `items` in `sort`, else (none, or its column is gone) as they are. */
export function tableRows(
  state: WorkspaceState,
  items: readonly LayoutItem[],
  columns: readonly TableColumn[],
  sort: TableSort | null,
): readonly LayoutItem[] {
  const column = sort ? columns.find((c) => c.key === sort.key) : undefined;
  return sort && column ? sortItems(state, items, column, sort.dir) : items;
}

/**
 * Makes a layout's registry call (a cell edit, a drop) as caller `ui` and posts its refusal as an
 * error notice (`ui.notify`, spec 03-views §3.2): resolves whether it ran.
 */
export function runLayoutCall(
  registry: CommandRegistry,
  strings: ShellStrings,
  call: { readonly tool: string; readonly args: JsonObject },
): Promise<boolean> {
  return registry.callTool(call.tool, call.args, "ui").then((result) => {
    if (result.isError) {
      const text = resultText(strings, result) ?? result.content[0]?.text ?? "";
      void registry.callTool("ui.notify", { level: "error", text: text.slice(0, 500) }, "ui");
    }
    return result.isError !== true;
  });
}
