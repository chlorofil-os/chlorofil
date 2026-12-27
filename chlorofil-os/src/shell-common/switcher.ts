/**
 * Quick switcher and command palette rules (spec 05-shell §2.7, §7): framework-free parts every
 * shell shares. Command mode, command naming, the argument form's values and checks, which commands
 * are offered, and the groups of rows: Recent and Pinned for an empty query; title matches, "In
 * content" and commands for a query; commands only after a leading `>`.
 */
import {
  type CardNode,
  type CommandRegistry,
  COMMAND_LIMIT,
  conforms,
  CONTENT_LIMIT,
  type ControlAction,
  type FieldValue,
  type FromSchema,
  type LayoutOptions,
  MIXED_COMMAND_LIMIT,
  type PaletteCommand,
  type PaletteField,
  paletteCommands,
  SEARCH_OUTPUT,
  showsNumber,
  selectDisplayNumber,
  selectLocation,
  selectNode,
  selectShellLayout,
  selectSummary,
  type ToolResult,
  validate,
  type WorkspaceEntry,
  type WorkspaceId,
  type WorkspaceState,
} from "@/core";
import { matchText } from "@/core/search";
import { EMPTY_WATCHES, type WatchState } from "@/core/notifications";
import { isHidden, templateChoices } from "./controls";
import { fill, type ShellConfig, type ShellStrings } from "./strings";
import type { TenantChoice } from "./tenancy";
import { paletteEntries } from "./typeEntries";
import { WATCH_TOOL, watchCommands } from "./watches";

export interface Highlight {
  readonly start: number;
  readonly length: number;
}

/**
 * One row: a card by title (`card`), a card by content with its snippet (`content`), or a
 * command (spec 05-shell §7).
 */
export type Option =
  | {
      readonly kind: "card" | "content";
      readonly key: string;
      readonly node: CardNode;
      /** root..parent titles; "" for root. */
      readonly location: string;
      readonly current: boolean;
      /** Into the title (`card`) or the snippet (`content`). */
      readonly match?: Highlight;
      readonly snippet?: string;
    }
  | { readonly kind: "command"; readonly key: string; readonly command: PaletteCommand };

/** One `workspace.search` result, typed by the tool's output schema. */
export type Hits = FromSchema<typeof SEARCH_OUTPUT>;

export interface Group {
  readonly label: string;
  readonly options: readonly Option[];
}

/**
 * The command whose arguments are being filled in, the raw field values (each starting at what its
 * control shows: the first option, unticked, empty), the field messages and the tool's last error.
 */
export interface FormState {
  readonly command: PaletteCommand;
  readonly values: Readonly<Record<string, string | boolean>>;
  readonly invalid: Readonly<Record<string, string>>;
  readonly error: string | null;
}

/** A fresh form for `command`. */
export function formFor(command: PaletteCommand): FormState {
  const values = Object.fromEntries(
    command.fields.map((f) => [f.name, f.options ? "0" : f.kind === "boolean" ? false : ""]),
  );
  return { command, values, invalid: {}, error: null };
}

export const NO_HITS: Hits = { results: [], content: [] };

/** A `workspace.search` result read through the tool's output schema, without a cast. */
export function hitsOf(result: ToolResult): Hits {
  const content = result.structuredContent;
  return !result.isError && conforms(SEARCH_OUTPUT, content) ? content : NO_HITS;
}

/**
 * The control behind each card command (spec 02-card-types §2.1 `controls`): `never` leaves it out
 * here too.
 */
const CONTROL_OF_TOOL: Readonly<Partial<Record<string, ControlAction>>> = {
  "workspace.card.create": "add",
  "workspace.card.rename": "rename",
  "workspace.card.move": "move",
  "ui.movePicker.open": "move",
  "workspace.card.copy": "copy",
  "ui.copyPicker.open": "copy",
  "workspace.card.delete": "delete",
  "workspace.card.trash": "delete",
  "workspace.share.copyLink": "share",
  "ui.settings.open": "settings",
  "ui.pins.add": "pin",
  "ui.pins.remove": "pin",
  "ui.pins.move": "pin",
  "workspace.nav.zoomOut": "zoomOut",
};

/** The query after a leading `>` (command mode, spec 05-shell §7), else undefined. */
export function commandQuery(query: string): string | undefined {
  const trimmed = query.trimStart();
  return trimmed.startsWith(">") ? trimmed.slice(1) : undefined;
}

/** "Append to note · 1.2 Misc" (spec 05-shell §7). */
export function commandName({ title, target }: PaletteCommand): string {
  return target ? `${title} · ${target}` : title;
}

/**
 * The accessible name of a card's row (spec 05-shell §2.7), "<title>, in <parent path>[:
 * <snippet>][, current]" as `strings` word it: root has no location, and a display number is never
 * in it.
 */
export function cardOptionName(
  option: Extract<Option, { kind: "card" | "content" }>,
  strings: ShellStrings,
): string {
  const { node, location, current, snippet } = option;
  const { title } = node;
  const name = location ? fill(strings.switcherIn, { title, path: location }) : title;
  const label = snippet === undefined ? name : `${name}: ${snippet}`;
  return current ? fill(strings.switcherCurrentName, { title: label }) : label;
}

type FieldResult = { readonly value: FieldValue } | { readonly message: string };

/**
 * A field's value as the tool takes it, or the field-level message why there is none, worded by
 * `strings` (`fieldChoose`, `fieldMissing`, `fieldNotNumber`, `fieldProblem`).
 */
export function argOf(
  field: PaletteField,
  raw: string | boolean | undefined,
  strings: ShellStrings,
): FieldResult {
  const label = field.label;
  if (typeof raw === "boolean") return { value: raw };
  if (field.options) {
    const option = field.options[Number(raw)];
    return option === undefined
      ? { message: fill(strings.fieldChoose, { label }) }
      : { value: option };
  }
  if (raw === undefined || raw.trim() === "") {
    return { message: fill(strings.fieldMissing, { label }) };
  }
  const value = field.kind === "string" ? raw : Number(raw);
  if (typeof value === "number" && !Number.isFinite(value)) {
    return { message: fill(strings.fieldNotNumber, { label }) };
  }
  const problem = validate(field.schema, value)[0];
  return problem
    ? { message: fill(strings.fieldProblem, { label, problem: problem.message }) }
    : { value };
}

/**
 * The commands offered for `query` (`core/palette.ts`): all that match in command mode, a few
 * after the cards otherwise, none for an empty query. The theme and layout already in effect are
 * not offered, nor a control the focused card's type sets to `never` (spec 02-card-types §2.1);
 * titles and numbers follow the shell's `config`. The templates that may arrive under the focused
 * card follow the tools, then the focused card's Watch commands by `watches`
 * (shell-common/watches.ts; the tool's own entry is left out).
 */
export function switcherCommands(
  registry: CommandRegistry,
  state: WorkspaceState,
  query: string,
  layout: LayoutOptions,
  config: ShellConfig,
  watches: WatchState = EMPTY_WATCHES,
  workspaces?: {
    readonly directory?: readonly WorkspaceEntry[];
    readonly activeId?: WorkspaceId | null;
    readonly tenants?: readonly TenantChoice[] | null;
  },
): readonly PaletteCommand[] {
  const focused = selectNode(state.tree, state.ui.focusId);
  const never = (tool: string) => {
    const control = CONTROL_OF_TOOL[tool];
    return !!control && !!focused && isHidden(focused, control, null);
  };
  const hide = ({ tool, args }: PaletteCommand) =>
    (tool === "ui.theme.set" && args["mode"] === state.ui.theme) ||
    (tool === "ui.layout.set" && args["layout"] === selectShellLayout(state, layout)) ||
    tool === WATCH_TOOL ||
    never(tool);
  const display = {
    numbers: config.chrome.numbers,
    titles: config.strings.commandTitles,
    values: {
      "ui.theme.set": {
        dark: config.strings.themeDark,
        light: config.strings.themeLight,
        system: config.strings.themeSystem,
      },
      "ui.layout.set": {
        cards: config.strings.layoutCards,
        classic: config.strings.layoutClassic,
      },
    },
  };
  const inCommandMode = commandQuery(query);
  const text = inCommandMode ?? query;
  if (inCommandMode === undefined && !query.trim()) return [];
  const limit = inCommandMode === undefined ? MIXED_COMMAND_LIMIT : COMMAND_LIMIT;
  const tools = paletteCommands(registry, state, text, limit, hide, display);
  const numbered = !!focused && config.chrome.numbers && showsNumber(focused.type);
  const number = numbered ? selectDisplayNumber(state.tree, focused.id) : "";
  const target = `${number} ${focused?.title ?? ""}`.trim();
  const summary = focused ? selectSummary(state.tree, focused.id) : {};
  const entries = focused
    ? paletteEntries(registry, config.strings, state.tree, focused, summary, text, target)
    : [];
  return [
    ...entries,
    ...tools.filter((t) => !entries.some((e) => e.tool === t.tool)),
    ...templateCommands(registry, state, text, config.strings),
    ...watchCommands(registry, config.strings, focused, watches, text, target),
    ...workspaceCommands(workspaces?.directory, workspaces?.activeId, text, config.strings),
    ...tenantCommands(workspaces?.tenants ?? [], text, config.strings),
  ].slice(0, limit);
}

/**
 * "Switch to tenant ▸ <name>" for each of `tenants` (`tenantChoices`: none with one tenant) that is
 * not the active one (spec 07-commands §5.1), matched by title like the other commands.
 */
function tenantCommands(
  tenants: readonly TenantChoice[],
  query: string,
  strings: ShellStrings,
): PaletteCommand[] {
  const q = query.trim().toLowerCase();
  return tenants.flatMap((tenant) => {
    const title = fill(strings.switchToTenant, { name: tenant.label });
    const match = q ? matchText(title, q) : undefined;
    if (tenant.checked || (q && !match)) return [];
    return [
      {
        key: `tenant:switch:${tenant.id}`,
        tool: "workspace.tenant.open",
        title,
        args: { tenantId: tenant.id },
        fields: [],
        ...(match ? { match } : {}),
      },
    ];
  });
}

/**
 * Palette commands for multi-workspace (decision 108): "New workspace", "Switch to workspace ▸
 * <title>".
 */
export function workspaceCommands(
  directory: readonly WorkspaceEntry[] | undefined,
  activeId: WorkspaceId | null | undefined,
  query: string,
  strings: ShellStrings,
): PaletteCommand[] {
  if (!directory || directory.length === 0) return [];
  const q = query.trim().toLowerCase();
  const commands: PaletteCommand[] = [];

  const newTitle = strings.newWorkspace.replace(/…$/, "");
  const newMatch = q ? matchText(newTitle, q) : undefined;
  if (!q || newMatch) {
    commands.push({
      key: "workspace:new",
      tool: "workspace.directory.create",
      title: newTitle,
      args: { open: true },
      fields: [],
      ...(newMatch ? { match: newMatch } : {}),
    });
  }

  for (const entry of directory) {
    if (entry.id === activeId) continue;
    const title = fill(strings.switchToWorkspace, { title: entry.title });
    const match = q ? matchText(title, q) : undefined;
    if (!q || match) {
      commands.push({
        key: `workspace:switch:${entry.id}`,
        tool: "workspace.directory.open",
        title,
        args: { workspaceId: entry.id },
        fields: [],
        ...(match ? { match } : {}),
      });
    }
  }

  return commands;
}

/**
 * "New from template ▸ <title>" for each template `workspace.template.use` accepts under the
 * focused card (spec 05-shell §7, 02-card-types §4 `templates`), matched by title like the other
 * commands.
 */
function templateCommands(
  registry: CommandRegistry,
  state: WorkspaceState,
  query: string,
  strings: ShellStrings,
): PaletteCommand[] {
  const focused = selectNode(state.tree, state.ui.focusId);
  if (!focused) return [];
  const q = query.trim().toLowerCase();
  return templateChoices(registry, focused, state.tree).flatMap((template) => {
    const title = fill(strings.newFromTemplate, { title: template.title });
    const match = q ? matchText(title, q) : undefined;
    if (q && !match) return [];
    return [
      {
        key: `template:${template.id}`,
        tool: "workspace.template.use",
        title,
        args: { templateId: template.id, parentId: focused.id },
        fields: [],
        ...(match ? { match } : {}),
      },
    ];
  });
}

/** What the switcher's groups are built from: the query, its hits and commands, the workspace. */
export interface SwitcherInput {
  readonly query: string;
  readonly hits: Hits;
  readonly commands: readonly PaletteCommand[];
  readonly tree: WorkspaceState["tree"];
  readonly focusId: WorkspaceState["ui"]["focusId"];
  readonly recent: WorkspaceState["ui"]["recent"];
  readonly pinned: WorkspaceState["ui"]["pinned"];
  readonly strings: ShellStrings;
}

/**
 * The non-empty groups of rows (spec 05-shell §2.7, §7): Commands alone in command mode; Recent,
 * then Pinned (less the recent ones) for an empty query; otherwise the title matches, "In content"
 * with snippets (at most `CONTENT_LIMIT`), then Commands. A card deleted since the search is
 * skipped.
 */
export function switcherGroups({
  query,
  hits,
  commands,
  tree,
  focusId,
  recent,
  pinned,
  strings,
}: SwitcherInput): readonly Group[] {
  const option = (
    node: CardNode,
    kind: "card" | "content" = "card",
    match?: Highlight,
    snippet?: string,
  ): Option => ({
    kind,
    key: `${kind}:${node.id}`,
    node,
    location: selectLocation(tree, node.id),
    current: node.id === focusId,
    ...(match ? { match } : {}),
    ...(snippet === undefined ? {} : { snippet }),
  });
  const commandGroup: Group = {
    label: strings.commandsSection,
    options: commands.map((command) => ({ kind: "command", key: command.key, command })),
  };
  if (commandQuery(query) !== undefined) return [commandGroup];
  if (!query.trim()) {
    const recentNodes = recent.flatMap((id) => selectNode(tree, id) ?? []);
    const pinnedNodes = pinned
      .filter((id) => !recent.includes(id))
      .flatMap((id) => selectNode(tree, id) ?? []);
    return [
      { label: strings.recentSection, options: recentNodes.map((n) => option(n)) },
      { label: strings.pinnedSection, options: pinnedNodes.map((n) => option(n)) },
    ].filter((g) => g.options.length > 0);
  }
  const cards = hits.results.flatMap((hit) => {
    const node = selectNode(tree, hit.id);
    return node ? [option(node, "card", { start: hit.matchStart, length: hit.matchLength })] : [];
  });
  const content = (hits.content ?? []).slice(0, CONTENT_LIMIT).flatMap((hit) => {
    const node = selectNode(tree, hit.id);
    const match = { start: hit.matchStart, length: hit.matchLength };
    return node ? [option(node, "content", match, hit.snippet)] : [];
  });
  return [
    { label: strings.cardsSection, options: cards },
    { label: strings.contentSection, options: content },
    commandGroup,
  ].filter((g) => g.options.length > 0);
}
