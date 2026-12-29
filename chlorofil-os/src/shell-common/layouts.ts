/**
 * Layout rules every shell renders the same way (spec 03-views §3). Pure apart from `checkCall` and
 * the notice of a refused call; each shell draws the result in its own DOM.
 */
import {
  actionToolName,
  cardFieldSchema,
  type BinItem,
  type CardId,
  type CardLayoutOptions,
  type CardNode,
  type CardQueryResult,
  type CardRead,
  cardRead,
  type CommandRegistry,
  type FieldDef,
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
import { fill, resultText, type ShellConfig, type ShellStrings, shellLocale } from "./strings";
import { tileLeftOut } from "./tiles";

/** One item of a layout: the card as a reader sees it, and its node (for runtime fields). */
export interface LayoutItem {
  readonly id: CardId;
  readonly node: CardNode;
  readonly read: CardRead;
  /** A leaf card: never a grid tile; rows embed its thumbnail view. */
  readonly leaf: boolean;
  /** A bin's item: its facts as the bin lists them. */
  readonly bin?: LayoutBin;
}

/** A bin item's facts on a layout item (`binFacts.ts` words them). */
export interface LayoutBin {
  readonly item: BinItem;
  readonly archive: boolean;
}

/** A group and its items; one unnamed group without the `group` option. */
export interface LayoutGroup {
  readonly key: string;
  /** The group's value; `null` for the cards without one. */
  readonly value: JsonValue;
  readonly items: readonly LayoutItem[];
}

/** What a layout spec selects: its items, grouped, or why none. */
interface LayoutSource {
  readonly items: readonly LayoutItem[];
  readonly groups: readonly LayoutGroup[];
  /** The matches before the cut at the query's limit. */
  readonly total: number;
  readonly refusal?: Refusal;
  /** The docked cards that get no tile; a canvas's `items` still have them, for their cells. */
  readonly leftOut?: ReadonlySet<CardId>;
  /** Nothing is left to draw without them. */
  readonly allDocked?: boolean;
}

const NO_ITEMS: readonly LayoutItem[] = [];

/** The items of `reads`; a card gone since is left out. */
function itemsOf(state: WorkspaceState, reads: readonly CardRead[]): LayoutItem[] {
  return reads.flatMap((read) => {
    const node = selectNode(state.tree, read.meta.id);
    return node ? [{ id: node.id, node, read, leaf: isLeafType(node.type) }] : [];
  });
}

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
 * A bin's items, newest first as its own list shows them. Bin items are read-only and no query
 * reads them, so they are read directly and neither sorted nor grouped.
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
 * The items of `spec` for the card `ownerId` (spec 03-views §3.1): its live children (neither
 * sorted nor grouped on a `canvas`), the trash's items, or the cards its query matches in the
 * owner's read scope without the owner. A sort and group of the options win over the query's own.
 * With `dock.placeholder` off, a grid of the children and a canvas leave the docked cards out.
 */
export function layoutSource(
  state: WorkspaceState,
  ownerId: CardId,
  spec: LayoutSpec,
  dock: ShellConfig["dock"],
): LayoutSource {
  const source = specSource(state, ownerId, spec);
  const canvas = spec.layout === "canvas";
  if (!canvas && !(spec.layout === "grid" && spec.source === "children")) return source;
  const docked = source.items.filter(
    (item) => !item.leaf && !item.bin && tileLeftOut(state, dock, item.id),
  );
  if (docked.length === 0) return source;
  const leftOut = new Set(docked.map((item) => item.id));
  const allDocked = docked.length === source.items.length;
  if (canvas) return { ...source, leftOut, allDocked };
  const kept = (items: readonly LayoutItem[]) => items.filter((item) => !leftOut.has(item.id));
  return {
    ...source,
    items: kept(source.items),
    groups: source.groups
      .map((group) => ({ ...group, items: kept(group.items) }))
      .filter((group) => group.items.length > 0),
    leftOut,
    allDocked,
  };
}

/** What `spec` selects, the docked cards included. */
function specSource(state: WorkspaceState, ownerId: CardId, spec: LayoutSpec): LayoutSource {
  const { tree } = state;
  const owner = selectNode(tree, ownerId);
  if (!owner) return { items: NO_ITEMS, groups: [], total: 0 };
  const { sort, group } = spec.layout === "canvas" ? {} : (spec.options ?? {});
  const order = { ...(sort?.length ? { sort } : {}), ...(group ? { group } : {}) };
  const found = (result: ReturnType<typeof queryCards>): LayoutSource =>
    isRefusal(result)
      ? { items: NO_ITEMS, groups: [], total: 0, refusal: result }
      : sourceOf(state, result);
  if (spec.source !== "children") {
    const query = { ...spec.source, ...order };
    return found(queryCards(tree, readScopeOf(tree, ownerId), query, ownerId));
  }
  if (owner.type === TRASH_TYPE) return binSource(tree, ownerId);
  const children = liveChildren(owner);
  if (sort?.length || group) {
    const ids = children.map((c) => c.id);
    return found(queryCards(tree, ownerId, { ids, ...order, limit: ids.length }));
  }
  const items = children.flatMap((child): LayoutItem[] => {
    const read = readCard(tree, ownerId, child.id);
    return isRefusal(read)
      ? []
      : [{ id: child.id, node: child, read, leaf: isLeafType(child.type) }];
  });
  return { items, groups: [{ key: "", value: null, items }], total: items.length };
}

/** A runtime field's value on `node` (`data.fields.<name>`); undefined when unset. */
export function runtimeField(node: CardNode, name: string): JsonValue | undefined {
  const data = node.data;
  if (!isPlainObject(data)) return undefined;
  const fields = data["fields"];
  if (!isPlainObject(fields) || !Object.hasOwn(fields, name)) return undefined;
  const value = fields[name];
  return value === undefined ? undefined : (value as JsonValue);
}

export function layoutValue(
  state: WorkspaceState,
  item: LayoutItem,
  ref: LayoutField,
): JsonValue | undefined {
  if ("field" in ref) return runtimeField(item.node, ref.field);
  return fieldValue(state.tree, item.node, ref);
}

/** A field's name as a header shows it. */
export function fieldName(ref: LayoutField): string {
  if ("field" in ref) return ref.field;
  return "fact" in ref ? ref.fact : ref.meta;
}

/** A field as one text input holds it: `meta:<field>`, `field:<name>` or a fact key. */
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

export type EditorKind = "select" | "boolean" | "number" | "text";

/** A table cell's editor (spec 03-views §3.2): what it calls and how it takes input. */
export type CellEditor =
  | {
      readonly kind: EditorKind;
      readonly via: "action";
      readonly tool: string;
      readonly options?: readonly JsonValue[];
    }
  | {
      readonly kind: EditorKind;
      readonly via: "field";
      readonly field: FieldDef;
      readonly options?: readonly JsonValue[];
    };

/** One table column as shown: a layout column, or a read-only bin fact. */
export type TableColumn = {
  readonly key: string;
  readonly label: string;
} & (
  | { readonly column: LayoutColumn; readonly bin?: undefined }
  | { readonly bin: BinFact; readonly column?: undefined }
);

/** The fields the parent's `fieldsFor` gives `item`. */
function fieldDefsOf(state: WorkspaceState, item: LayoutItem): readonly FieldDef[] {
  const schema = cardFieldSchema(state.tree, item.id);
  return schema ? fieldsOfSchema(schema) : [];
}

export function isTitleColumn(column: LayoutColumn): boolean {
  return "meta" in column.ref && column.ref.meta === "title";
}

/**
 * `columns` with the title column first when they name none: the title cell is a row's mouse Open.
 */
export function withTitleColumn(columns: readonly LayoutColumn[]): LayoutColumn[] {
  return columns.some(isTitleColumn) ? [...columns] : [{ ref: { meta: "title" } }, ...columns];
}

/**
 * The table's columns (spec 03-views §3.1): `options.columns`, else the title, the runtime fields
 * of the items (children sources) and up to 6 facts they publish, in first-seen order; then, for a
 * bin's items, its facts.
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

function columnValue(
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

/** The editor kind a schema implies. */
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
 * runtime field edits through `workspace.card.setData`, a column with `edit` through the item
 * type's action with `{ value }`, when the type has it and it can be called now.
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

/** An editor's typed input as the value it writes; text that is no number is given as typed. */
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

/** The registry call a cell edit makes; an empty runtime field is removed. */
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

/** `data` with runtime field `name` set to `value` (removed when undefined). */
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

/** A board lane; `value` is `null` for "None". */
interface BoardLane {
  readonly key: string;
  readonly value: JsonValue;
  readonly label: string;
  readonly items: readonly LayoutItem[];
}

/**
 * The board's lanes (spec 03-views §3.1): `options.lanes` in order, then the other values of `by`
 * found, sorted, then a "None" lane when it has cards.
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

function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** A month (`YYYY-MM`) shifted by `by` months. */
export function shiftMonth(month: string, by: number): string {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  return dayOf(new Date(Date.UTC(y, m - 1 + by, 1))).slice(0, 7);
}

/** The items a calendar day shows before "+N more". */
const CALENDAR_DAY_ITEMS = 3;

interface CalendarDay {
  readonly day: string;
  /** The day of the month, 1–31. */
  readonly date: number;
  readonly inMonth: boolean;
  readonly today: boolean;
  readonly items: readonly LayoutItem[];
  /** The items the day draws. */
  readonly shown: readonly LayoutItem[];
  /** How many of `items` the day does not draw ("+N more"); 0 when all fit. */
  readonly more: number;
}

/** A calendar month: weeks Monday to Sunday, and the count of items with no date. */
interface CalendarMonth {
  readonly month: string;
  /** "October 2026" in the page's locale. */
  readonly label: string;
  /** Short weekday names in the page's locale, Monday first. */
  readonly weekdays: readonly string[];
  readonly weeks: readonly (readonly CalendarDay[])[];
  readonly undated: number;
}

/** `YYYY-MM-DD` of `now` by the local clock. */
export function todayOf(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * The month grid of `month` (`YYYY-MM`, spec 03-views §3.1): six weeks from the Monday on or before
 * the 1st, each item on the day its `date` value starts with; items without one are counted, not
 * shown.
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

/** A timeline bar; `left` and `width` in percent of the range. */
interface TimelineBar {
  readonly item: LayoutItem;
  readonly start: string;
  readonly end: string;
  readonly left: number;
  readonly width: number;
}

/** The timeline: its first and last day, and a bar per item with a start. */
interface Timeline {
  readonly from: string;
  readonly to: string;
  readonly bars: readonly TimelineBar[];
  readonly undated: number;
}

const DAY_MS = 86_400_000;

/**
 * The timeline of `items` (spec 03-views §3.1): a bar from each item's `start` day to its `end` day
 * (missing or earlier `end`: one day); items without a `start` are counted, not shown.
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
 * The ids of `source` in the order `spec`'s layout draws them (spec 03-views §3.3), which a
 * Shift-click range and ↑/↓ follow: per group, a grid's tiles before its leaf rows; a calendar by
 * date, the undated last. `sort` is the header sort of the layout's table.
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
        ...ids(items.filter((i) => !i.leaf && !source.leftOut?.has(i.id))),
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
 * The registry call a drop of `item` on a lane or day makes: the item type's `dropAction` with `{
 * value }`; undefined without one.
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

/** The month (`YYYY-MM`) a calendar opens on, by the local clock. */
export function currentMonth(now: Date = new Date()): string {
  return todayOf(now).slice(0, 7);
}

/** The layouts a container's layout picker offers, in order. */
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
 * The layouts a query card offers: `tabs` and `canvas` show and place a container's own children.
 */
export const QUERY_LAYOUT_CHOICES: readonly LayoutName[] = LAYOUT_CHOICES.filter(
  (l) => l !== "tabs" && l !== "canvas",
);

/** `items` sorted by `column`: missing values last in both directions, ties in their order. */
function sortItems(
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

/** A table's header sort; every group of the layout sorts by it. */
export interface TableSort {
  readonly key: string;
  readonly dir: "asc" | "desc";
}

/** The sort after a press on the header of column `key`: ascending, descending, then none. */
export function nextTableSort(current: TableSort | null, key: string): TableSort | null {
  if (current?.key !== key) return { key, dir: "asc" };
  return current.dir === "asc" ? { key, dir: "desc" } : null;
}

/** A table's rows: `items` in `sort`, or as they are without one or when its column is gone. */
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
 * error notice. Resolves whether it ran.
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
