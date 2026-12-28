/**
 * The layout picker's model (spec 05-shell §4.4, decision 202), one for all shells: the sources a card's
 * children offer, the drop actions, lanes and columns, and the options each control writes. Pure; each
 * shell renders it in its own DOM and writes the result with one `ctx.setData`.
 */
import {
  type CardLayoutOptions,
  type ChildSummary,
  fieldsOfSchema,
  getCardType,
  gridOptionsProblem,
  isBatchAction,
  jsonEqual,
  type JsonValue,
  type LayoutColumn,
  type LayoutField,
  type MetaField,
  type ObjectSchema,
} from "@/core";
import {
  compareValues,
  fieldName,
  fieldText,
  isoDay,
  isTitleColumn,
  parseFieldText,
  textOf,
  withTitleColumn,
} from "./layouts";
import { fill, type ShellStrings } from "./strings";

/** Where a source's value comes from: a fact, a meta field or a runtime field. */
export type SourceKind = "fact" | "meta" | "field";

/** One source a layout setting can read. */
export interface SourceOption {
  /** `fieldText` of `ref`: the value of its `<option>`. */
  readonly key: string;
  readonly ref: LayoutField;
  readonly label: string;
  readonly kind: SourceKind;
  /**
   * Its values are ISO dates: every fact value seen, `createdAt` / `updatedAt`, a `date` /
   * `date-time` field.
   */
  readonly date: boolean;
  /**
   * The values known: a fact's or meta field's among the children, sorted; a runtime field's
   * `enum`.
   */
  readonly values: readonly JsonValue[];
}

/** The sources of one kind, labelled (an `<optgroup>`). */
export interface SourceGroup {
  readonly kind: SourceKind;
  readonly label: string;
  readonly options: readonly SourceOption[];
}

/** What the picker reads: the card's children and the runtime field schemas it gives them. */
interface PickerInput {
  readonly children: readonly ChildSummary[];
  readonly fieldsFor?: Readonly<Record<string, ObjectSchema>> | undefined;
}

/** A layout setting that names a source. */
export type SourceSetting = "by" | "date" | "start" | "end";

/**
 * The `<option>` value of "Custom…": never a `fieldText` (`parseFieldText` refuses the meta field).
 */
export const CUSTOM_SOURCE = "meta:custom";

/** The meta fields offered as sources, in order. */
const META_SOURCES: readonly MetaField[] = [
  "title",
  "type",
  "number",
  "createdAt",
  "createdBy",
  "updatedAt",
  "updatedBy",
];

const DATE_META: ReadonlySet<MetaField> = new Set(["createdAt", "updatedAt"]);

/** The fact columns a table shows by default, as `tableColumns`. */
const DEFAULT_FACT_COLUMNS = 6;

/** `values` without repeats and without `null`, sorted as board lanes are. */
function distinctValues(values: readonly (JsonValue | undefined)[]): JsonValue[] {
  const out: JsonValue[] = [];
  for (const value of values) {
    if (value === undefined || value === null) continue;
    if (!out.some((v) => jsonEqual(v, value))) out.push(value);
  }
  return out.sort(compareValues);
}

/**
 * The sources the children offer, grouped (facts, card meta, runtime fields) and only the groups
 * with any: each fact key their summaries publish, in first-seen order; the meta fields; each field
 * of the `fieldsFor` schemas of the children's types (of every schema while there are no children).
 */
export function layoutSources(input: PickerInput, strings: ShellStrings): SourceGroup[] {
  const { children, fieldsFor } = input;
  const keys: string[] = [];
  for (const { summary } of children) {
    for (const key of Object.keys(summary.facts ?? {})) if (!keys.includes(key)) keys.push(key);
  }
  const facts = keys.map((fact): SourceOption => {
    const values = distinctValues(children.map((c) => c.summary.facts?.[fact]));
    return {
      key: fieldText({ fact }),
      ref: { fact },
      label: fact,
      kind: "fact",
      date: values.length > 0 && values.every((v) => isoDay(v) !== undefined),
      values,
    };
  });
  const meta = META_SOURCES.map(
    (field): SourceOption => ({
      key: fieldText({ meta: field }),
      ref: { meta: field },
      label: strings.layoutMetaNames[field],
      kind: "meta",
      date: DATE_META.has(field),
      values: distinctValues(
        children.map((c) => (c.meta as Readonly<Record<string, JsonValue | undefined>>)[field]),
      ),
    }),
  );
  const types = new Set(children.map((c) => c.meta.type));
  const fields: SourceOption[] = [];
  for (const [type, schema] of Object.entries(fieldsFor ?? {})) {
    if (types.size > 0 && !types.has(type)) continue;
    for (const def of fieldsOfSchema(schema)) {
      const key = fieldText({ field: def.name });
      if (fields.some((f) => f.key === key)) continue;
      fields.push({
        key,
        ref: { field: def.name },
        label: def.label,
        kind: "field",
        date: def.schema.format === "date" || def.schema.format === "date-time",
        values: def.options ?? [],
      });
    }
  }
  const groups: SourceGroup[] = [
    { kind: "fact", label: strings.layoutSourceGroups.fact, options: facts },
    { kind: "meta", label: strings.layoutSourceGroups.meta, options: meta },
    { kind: "field", label: strings.layoutSourceGroups.field, options: fields },
  ];
  return groups.filter((g) => g.options.length > 0);
}

/** The source of `ref` among `groups`, or undefined. */
export function findSource(
  groups: readonly SourceGroup[],
  ref: LayoutField,
): SourceOption | undefined {
  const key = fieldText(ref);
  for (const group of groups) {
    const found = group.options.find((o) => o.key === key);
    if (found) return found;
  }
  return undefined;
}

/** `groups` with the options `keep` takes, less the groups left empty. */
function filterSources(
  groups: readonly SourceGroup[],
  keep: (option: SourceOption) => boolean,
): SourceGroup[] {
  return groups
    .map((g) => ({ ...g, options: g.options.filter(keep) }))
    .filter((g) => g.options.length > 0);
}

/**
 * The select of `setting`: its groups (only date-valued sources for `date`, `start` and `end`) and
 * the value it shows: "" while unset, the source's key when listed, else `CUSTOM_SOURCE` (the set
 * value then shows in the text input, so nothing written by hand is lost).
 */
export function sourceChoice(
  groups: readonly SourceGroup[],
  setting: SourceSetting,
  current: LayoutField | undefined,
): { readonly groups: readonly SourceGroup[]; readonly selected: string } {
  const shown = setting === "by" ? groups : filterSources(groups, (o) => o.date);
  if (!current) return { groups: shown, selected: "" };
  return {
    groups: shown,
    selected: findSource(shown, current) ? fieldText(current) : CUSTOM_SOURCE,
  };
}

/**
 * A custom source's text as the source it names (`parseFieldText`: `<fact>`, `meta:<field>`,
 * `field:<name>`): `{ ref: undefined }` for blank text (unset), undefined for an unknown meta
 * field.
 */
export function customSource(text: string): { readonly ref: LayoutField | undefined } | undefined {
  const t = text.trim();
  if (!t) return { ref: undefined };
  const ref = parseFieldText(t);
  return ref ? { ref } : undefined;
}

/** `options` with `key` set to `value`, removed for undefined. */
export function withOption<K extends keyof CardLayoutOptions>(
  options: CardLayoutOptions,
  key: K,
  value: CardLayoutOptions[K] | undefined,
): CardLayoutOptions;
export function withOption(
  options: CardLayoutOptions,
  key: keyof CardLayoutOptions,
  value: unknown,
): CardLayoutOptions {
  const { [key]: _old, ...rest } = options;
  return value === undefined ? rest : { ...rest, [key]: value };
}

/**
 * `options` with `setting` reading `ref` (removed when undefined). A new `by` drops `lanes`: they
 * named the old source's values.
 */
export function withSource(
  options: CardLayoutOptions,
  setting: SourceSetting,
  ref: LayoutField | undefined,
): CardLayoutOptions {
  const old = options[setting];
  const same = !!old && !!ref && fieldText(old) === fieldText(ref);
  const kept = setting === "by" && !same ? withLanes(options, undefined) : options;
  return withOption(kept, setting, ref);
}

/** A drop action the picker offers: the action's name and its title. */
interface DropChoice {
  readonly value: string;
  readonly label: string;
}

/**
 * The actions a board or calendar drop can call (spec 03-views §3.2): each child type's non-batch
 * action that takes `{ value }` and the shell may call (`exposedTo` without `ui` excluded), by
 * name in first-seen order; a `current` name none of them has is kept as its own choice.
 */
export function dropChoices(
  children: readonly ChildSummary[],
  current: string | undefined,
): DropChoice[] {
  const out: DropChoice[] = [];
  for (const type of new Set(children.map((c) => c.meta.type))) {
    for (const [name, action] of Object.entries(getCardType(type)?.actions ?? {})) {
      if (isBatchAction(action) || !action.inputSchema.properties["value"]) continue;
      if (action.exposedTo && !action.exposedTo.includes("ui")) continue;
      if (!out.some((a) => a.value === name)) out.push({ value: name, label: action.title });
    }
  }
  if (current && !out.some((a) => a.value === current))
    out.push({ value: current, label: current });
  return out;
}

/**
 * The grid tile options the picker offers as selects (decisions 212, 217): row fit, packing, spans.
 */
export type GridSetting = "fit" | "packing" | "spans";

/** Each grid setting's values, in the order the picker lists them after "Default". */
export const GRID_SETTING_VALUES = {
  fit: ["row", "none"],
  packing: ["ordered", "dense"],
  spans: ["on", "off"],
} as const satisfies Readonly<Record<GridSetting, readonly string[]>>;

/** The grid tile options the picker offers as number fields (decision 212): geometry and limits. */
export type GridNumber = "column" | "row" | "gap" | "maxCols" | "maxRows";

/** The number fields in picker order, with their input bounds (`gridOptionsProblem` decides). */
export const GRID_NUMBERS: readonly {
  readonly key: GridNumber;
  readonly min: number;
  readonly max?: number;
}[] = [
  { key: "column", min: 1 },
  { key: "row", min: 1 },
  { key: "gap", min: 0 },
  { key: "maxCols", min: 1, max: 6 },
  { key: "maxRows", min: 1, max: 6 },
];

/**
 * `options` with number setting `key` from the field text `text`: removed for "" (the mount's
 * `tiles` value applies), set to the number when the grid options accept it, else undefined (the
 * field shows the problem and nothing is written).
 */
export function withGridNumber(
  options: CardLayoutOptions,
  key: GridNumber,
  text: string,
): CardLayoutOptions | undefined {
  if (text.trim() === "") return withOption(options, key, undefined);
  const value = Number(text);
  if (gridOptionsProblem({ [key]: value }) !== undefined) return undefined;
  return withOption(options, key, value);
}

/**
 * The board's lanes as the list editor shows them: `options.lanes`, else the values the `by`
 * source has among the children (a runtime field: its `enum`), sorted as the board sorts them.
 */
export function laneList(options: CardLayoutOptions, groups: readonly SourceGroup[]): JsonValue[] {
  if (options.lanes) return [...options.lanes];
  if (!options.by) return [];
  return [...(findSource(groups, options.by)?.values ?? [])];
}

/**
 * `lanes` with `text` added (`at` undefined) or as lane `at`: the known value whose text it is (a
 * lane's or the source's, so a number stays a number), else the text. Undefined for blank text
 * (no change); the problem when another lane has that value already.
 */
export function setLane(
  lanes: readonly JsonValue[],
  known: readonly JsonValue[],
  text: string,
  at: number | undefined,
  strings: ShellStrings,
): { readonly lanes: JsonValue[] } | { readonly problem: string } | undefined {
  const t = text.trim();
  if (!t) return undefined;
  const value = [...lanes, ...known].find((v) => textOf(v) === t) ?? t;
  if (lanes.some((v, i) => i !== at && jsonEqual(v, value))) {
    return { problem: fill(strings.layoutLaneTaken, { name: t }) };
  }
  const next = [...lanes];
  if (at === undefined) next.push(value);
  else next[at] = value;
  return { lanes: next };
}

/**
 * `options` with `lanes` (removed when undefined or empty: the board then shows the values found).
 */
export function withLanes(
  options: CardLayoutOptions,
  lanes: readonly JsonValue[] | undefined,
): CardLayoutOptions {
  return withOption(options, "lanes", lanes && lanes.length > 0 ? lanes : undefined);
}

/** A list edit of the lane and column editors: remove an entry, or move it one place. */
export type ListEdit =
  | { readonly op: "remove"; readonly at: number }
  | { readonly op: "move"; readonly at: number; readonly by: -1 | 1 };

/** `list` after `edit`; a move past either end changes nothing. */
export function editList<T>(list: readonly T[], edit: ListEdit): T[] {
  const next = [...list];
  if (edit.op === "remove") {
    next.splice(edit.at, 1);
    return next;
  }
  const to = edit.at + edit.by;
  const a = next[edit.at];
  const b = next[to];
  if (a === undefined || b === undefined) return next;
  next[edit.at] = b;
  next[to] = a;
  return next;
}

/**
 * The table's columns as the list editor shows them, as `tableColumns` draws them:
 * `options.columns` with the title first when they name none (decision 276), else the table's
 * default: the title, every runtime field, the first six facts.
 */
export function columnList(
  options: CardLayoutOptions,
  groups: readonly SourceGroup[],
): LayoutColumn[] {
  if (options.columns) return withTitleColumn(options.columns);
  const of = (kind: SourceKind) => groups.find((g) => g.kind === kind)?.options ?? [];
  return [
    { ref: { meta: "title" } },
    ...of("field").map((o) => ({ ref: o.ref })),
    ...of("fact")
      .slice(0, DEFAULT_FACT_COLUMNS)
      .map((o) => ({ ref: o.ref })),
  ];
}

/**
 * A column's name in the list editor: its label, the title's wording, its source's label, else its
 * name.
 */
export function columnLabel(
  column: LayoutColumn,
  groups: readonly SourceGroup[],
  strings: ShellStrings,
): string {
  if (column.label) return column.label;
  if (isTitleColumn(column)) return strings.layoutTitleColumn;
  return findSource(groups, column.ref)?.label ?? fieldName(column.ref);
}

/** The groups of the sources not yet a column (the add select's choices). */
export function addableColumns(
  columns: readonly LayoutColumn[],
  groups: readonly SourceGroup[],
): SourceGroup[] {
  const used = new Set(columns.map((c) => fieldText(c.ref)));
  return filterSources(groups, (o) => !used.has(o.key));
}

/**
 * The `data-focus-key` that takes focus after `edit` of a list of `count` entries whose controls
 * are keyed `<list>-up:<i>`, `<list>-down:<i>`, `<list>-remove:<i>` and `<list>-new`: a moved entry
 * keeps its button (the other one at an end), a removal moves to the next entry's remove (the new
 * entry's input once the list is empty), so keyboard reordering follows the entry.
 */
export function focusAfter(list: "lane" | "column", edit: ListEdit, count: number): string {
  if (edit.op === "remove") {
    const left = count - 1;
    return left > 0 ? `${list}-remove:${Math.min(edit.at, left - 1)}` : `${list}-new`;
  }
  const to = Math.max(0, Math.min(count - 1, edit.at + edit.by));
  const atEnd = edit.by < 0 ? to === 0 : to === count - 1;
  const dir = edit.by < 0 !== atEnd ? "up" : "down";
  return `${list}-${dir}:${to}`;
}
