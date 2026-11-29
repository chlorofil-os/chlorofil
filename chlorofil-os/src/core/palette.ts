/**
 * Command palette entries (spec 05-shell §7): the tools caller `ui` may call now, for the focused
 * card, matched and ranked by title like card titles. Each names the arguments it binds and the
 * form fields (spec 07-commands §10 primitive subset) the user still has to fill in. Pure apart
 * from the registry's `checkCall`, which runs each tool's `canCall` on the current state.
 */
import type { CommandRegistry, ToolDescriptor } from "./commandTypes";
import type { JsonObject, JsonSchema } from "./jsonSchema";
import type { CardId, WorkspaceState } from "./model";
import { showsNumber } from "./registry";
import { matchText, type TextMatch } from "./search";
import { selectDisplayNumber, selectNode } from "./selectors";

/** Commands listed at most after a leading `>` and after cards (spec 05-shell §7). */
export const COMMAND_LIMIT = 30;
export const MIXED_COMMAND_LIMIT = 10;

export type FieldValue = string | number | boolean;

/** A required argument the palette asks for; `options` = an enum's values (a select). */
export interface PaletteField {
  readonly name: string;
  /** The schema's `title`, else the name capitalised ("Text"). */
  readonly label: string;
  readonly kind: "string" | "number" | "integer" | "boolean";
  readonly schema: JsonSchema;
  readonly options?: readonly FieldValue[];
}

export interface PaletteCommand {
  /** Unique among the entries. */
  readonly key: string;
  readonly tool: string;
  /** "Append to note", "Layout: Cards". */
  readonly title: string;
  /** "1.2 Misc": the focused card when an argument names it. */
  readonly target?: string;
  /** Bound arguments: the focused card (or the selection as `cardIds`), an enum value. */
  readonly args: JsonObject;
  readonly fields: readonly PaletteField[];
  readonly match?: TextMatch;
}

/**
 * How the shell presents commands (spec 05-shell §4.1, §1.2): `numbers: false` leaves the outline
 * number out of the target; `titles` renames tools in the app's words (tool name → title, a key
 * `<tool>:<type>` first for a focused card of that type: "Rename task") and `values` the enum
 * values of one-field tools (tool name → value → label, "Layout: Cards"); the query matches the
 * renamed title.
 */
export interface PaletteDisplay {
  readonly numbers?: boolean;
  readonly titles?: Readonly<Partial<Record<string, string>>>;
  readonly values?: Readonly<Partial<Record<string, Readonly<Partial<Record<string, string>>>>>>;
}

/**
 * Not commands a user picks: read tools whose result the palette cannot show, the palette itself
 * (it opens cards by search; "Open card" would name the card already open), and shell plumbing
 * behind other controls (panel sections, tree rows, the card menu, the in-place rename that
 * "Rename card" already starts, dismissing a suggestions strip, posting and dismissing notices),
 * and the trash purge, which runs by itself (spec 05-shell §4.6).
 */
const UNLISTED = new Set([
  "workspace.card.get",
  "workspace.card.list",
  "workspace.card.query",
  "workspace.search",
  "workspace.history.list",
  "ui.switcher.open",
  "workspace.nav.focus",
  "ui.panel.setSection",
  "ui.tree.setExpanded",
  "ui.cardMenu.open",
  "ui.card.beginRename",
  "ui.actions.dismiss",
  "workspace.trash.purge",
  "ui.notify",
  "ui.notify.dismiss",
  "ui.selection.set",
]);

/** Arguments the focused card fills: the card acted on, or the parent of a new card. */
const FOCUS_ARGS = ["cardId", "parentId"];

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The field for a required property, or undefined when a form cannot fill it in. */
function fieldOf(name: string, schema: JsonSchema): PaletteField | undefined {
  const label = schema.title ?? capitalise(name);
  const values = schema.enum;
  if (values) {
    const primitive = (v: unknown): v is FieldValue =>
      typeof v === "string" || typeof v === "number" || typeof v === "boolean";
    if (!values.every(primitive)) return undefined;
    const first = typeof values[0];
    const kind = first === "number" || first === "boolean" ? first : "string";
    return { name, label, kind, schema, options: values };
  }
  const { type } = schema;
  if (type === "boolean" || type === "number" || type === "integer") {
    return { name, label, kind: type, schema };
  }
  return type === "string" && !name.endsWith("Id")
    ? { name, label, kind: type, schema }
    : undefined;
}

/** A value `field` accepts, so `canCall` can judge the call before the form is filled in. */
function sampleOf({ kind, schema, options }: PaletteField): FieldValue {
  if (options?.[0] !== undefined) return options[0];
  if (kind === "boolean") return false;
  if (kind === "string") {
    return schema.format === "date" ? "2000-01-01" : "x".repeat(Math.max(1, schema.minLength ?? 1));
  }
  return Math.min(Math.max(0, Math.ceil(schema.minimum ?? 0)), schema.maximum ?? Infinity);
}

/**
 * The cards a command acts on (spec 05-shell §7): the multi-selection when there is one (bulk and
 * `batch` tools take it, decision 157), else the focused card.
 */
function actedOn(state: WorkspaceState): readonly CardId[] {
  const selection = state.ui.selection ?? [];
  return selection.length > 0 ? selection : [state.ui.focusId];
}

/** The commands `tool` offers for the focused card; none when a required argument is unfillable. */
function commandsOf(
  tool: ToolDescriptor,
  state: WorkspaceState,
  display: PaletteDisplay,
): PaletteCommand[] {
  const { name, inputSchema } = tool;
  const focusId = state.ui.focusId;
  const node = selectNode(state.tree, focusId);
  if (UNLISTED.has(name) || !node) return [];
  const cards = actedOn(state);
  const listType = selectNode(state.tree, cards[0] ?? focusId)?.type ?? node.type;
  const required = inputSchema.required ?? [];
  const props = inputSchema.properties;
  const idList = Object.hasOwn(props, "cardIds");
  const batch = idList && required.includes("cardIds");
  if (name.startsWith("card.") && !name.startsWith(`card.${batch ? listType : node.type}.`)) {
    return [];
  }
  const args: Record<string, FieldValue | readonly CardId[]> = {};
  const fields: PaletteField[] = [];
  let target: string | undefined;
  const named = (id: CardId) => {
    const card = selectNode(state.tree, id) ?? node;
    const numbered = display.numbers !== false && showsNumber(card.type);
    const number = numbered ? selectDisplayNumber(state.tree, card.id) : "";
    return `${number} ${card.title}`.trim();
  };
  const keys =
    idList && Object.hasOwn(props, "cardId") && !required.includes("cardId")
      ? ["cardId", ...required]
      : required;
  for (const key of keys) {
    const schema = props[key];
    if (key === "cardIds" || (key === "cardId" && idList && cards.length > 1)) {
      args["cardIds"] = cards;
      target =
        cards.length > 1 ? `${cards.length} × ${named(cards[0] ?? focusId)}` : named(focusId);
      continue;
    }
    if (FOCUS_ARGS.includes(key)) {
      args[key] = focusId;
      target = named(focusId);
      continue;
    }
    const field = schema && fieldOf(key, schema);
    if (!field) return [];
    fields.push(field);
  }
  const toolTitle =
    display.titles?.[`${name}:${node.type}`] ?? display.titles?.[name] ?? tool.title;
  const base = { tool: name, title: toolTitle, ...(target ? { target } : {}) };
  const only = fields.length === 1 ? fields[0] : undefined;
  if (typeof only?.options?.[0] === "string") {
    const title = capitalise(toolTitle.replace(/^Set /, ""));
    return only.options.map((value) => ({
      ...base,
      key: `${name}:${String(value)}`,
      title: `${title}: ${display.values?.[name]?.[String(value)] ?? capitalise(String(value))}`,
      args: { ...args, [only.name]: value },
      fields: [],
    }));
  }
  return [{ ...base, key: name, args, fields }];
}

/**
 * Commands for `query` (spec 05-shell §7): every `ui` tool that `canCall` accepts for the focused
 * card (form fields given sample values) and `hide` does not reject (the shell hides values already
 * in effect, such as the current theme), `card.<type>.*` only for the focused card's type, ranked
 * by title like card titles, then in registration order (a stable sort). A tool whose one form
 * field is a string enum becomes one entry per value ("Set layout" → "Layout: Cards"). A blank
 * query lists them all.
 */
export function paletteCommands(
  registry: CommandRegistry,
  state: WorkspaceState,
  query: string,
  limit = COMMAND_LIMIT,
  hide: (command: PaletteCommand) => boolean = () => false,
  display: PaletteDisplay = {},
): PaletteCommand[] {
  const q = query.trim().toLowerCase();
  const hits: PaletteCommand[] = [];
  for (const tool of registry.listTools("ui")) {
    for (const command of commandsOf(tool, state, display)) {
      const match = q ? matchText(command.title, q) : undefined;
      if (q && !match) continue;
      const args = { ...command.args };
      for (const field of command.fields) args[field.name] = sampleOf(field);
      if (hide(command) || registry.checkCall(command.tool, args, "ui") !== true) continue;
      hits.push(match ? { ...command, match } : command);
    }
  }
  return hits.sort((a, b) => (a.match?.rank ?? 0) - (b.match?.rank ?? 0)).slice(0, limit);
}
