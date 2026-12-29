/**
 * Type-defined entries (spec 02-card-types §2.7, 05-shell §4.11) as every shell shows them: the
 * card-menu, toolbar and palette entries a card's type and the app declare, and the summary
 * `badge`.
 */
import {
  type CardNode,
  type CommandEntries,
  commandEntriesOf,
  type CommandEntry,
  commandEntryCall,
  type CommandEntryRead,
  type CommandRegistry,
  getCardType,
  type IconRef,
  jsonEqual,
  type JsonObject,
  type PaletteCommand,
  selectFirstOfType,
  selectSummary,
  type Summary,
  type SummaryTone,
} from "@/core";
import { refusalText, type ShellStrings } from "./strings";

/** One resolved entry: what it shows and the `ui` call it makes. */
interface TypeEntry {
  readonly key: string;
  readonly label: string;
  readonly icon: IconRef;
  readonly tool: string;
  readonly args: JsonObject;
  /** The call's `canCall` reason in the app's words, or null. */
  readonly disabledReason: string | null;
}

const ENTRY_ICON: IconRef = { name: "zap" };

/** What an entry's `when`, `icon` and `label` read: its `from` card's data and summary, or its card's. */
interface EntrySource {
  readonly data: unknown;
  readonly summary: Summary;
}

/** `value` itself, or what it returns for `source` and the card the entry is shown for. */
function readOf<T>(value: T | CommandEntryRead<T>, source: EntrySource, node: CardNode): T {
  return typeof value === "function"
    ? (value as CommandEntryRead<T>)(source.data, source.summary, { id: node.id, type: node.type })
    : value;
}

/** The label of `entry`: its own, else its action's title, else its tool's. */
function labelOf(
  registry: CommandRegistry,
  node: CardNode,
  entry: CommandEntry,
  source: EntrySource,
): string {
  const own = entry.label === undefined ? undefined : readOf(entry.label, source, node);
  if (own) return own;
  if (entry.action !== undefined) {
    return getCardType(node.type)?.actions?.[entry.action]?.title ?? entry.action;
  }
  const name = entry.tool.name;
  return registry.listTools("ui").find((t) => t.name === name)?.title ?? name;
}

/**
 * The source of `entry` shown on `node`: the first live card of its `from` type, undefined while
 * there is none; else `node` with `summary`.
 */
function sourceOf(
  tree: CardNode,
  node: CardNode,
  summary: Summary,
  entry: CommandEntry,
): EntrySource | undefined {
  if (entry.from === undefined) return { data: node.data, summary };
  const card = selectFirstOfType(tree, entry.from);
  return card ? { data: card.data, summary: selectSummary(tree, card.id) } : undefined;
}

/**
 * The entries of `place` for `node` (spec 05-shell §4.11): the type's then the app's, those whose
 * `when` holds, whose `from` card exists and whose tool is registered. A `when`, `icon` or `label`
 * that throws hides its entry.
 */
export function typeEntries(
  registry: CommandRegistry,
  strings: ShellStrings,
  tree: CardNode,
  node: CardNode,
  summary: Summary,
  place: keyof CommandEntries,
): TypeEntry[] {
  return commandEntriesOf(node.type, place).flatMap((entry, i): TypeEntry[] => {
    const source = sourceOf(tree, node, summary, entry);
    if (!source) return [];
    let label: string;
    let icon: IconRef;
    try {
      if (
        entry.when &&
        !entry.when(source.data, source.summary, { id: node.id, type: node.type })
      ) {
        return [];
      }
      label = labelOf(registry, node, entry, source);
      icon = entry.icon === undefined ? ENTRY_ICON : readOf(entry.icon, source, node);
    } catch (error) {
      console.error(error);
      return [];
    }
    const { tool, args } = commandEntryCall(node, entry);
    const allowed = registry.checkCall(tool, args, "ui");
    if (allowed !== true && allowed.code === "unknownTool") return [];
    return [
      {
        key: `${place}:${i}:${tool}`,
        label,
        icon,
        tool,
        args,
        disabledReason: allowed === true ? null : refusalText(strings, allowed),
      },
    ];
  });
}

const lastSources = new Map<string, readonly (CardNode | undefined)[]>();

/**
 * The `from` cards the entries of `place` on a card of `type` read in `tree`, the same array while
 * none of them changed: a shell that redraws its entries only on its own card's changes subscribes
 * to this as well. Empty without `from`.
 */
export function entrySources(
  tree: CardNode,
  type: string,
  place: keyof CommandEntries,
): readonly (CardNode | undefined)[] {
  const key = `${type}\u0000${place}`;
  const next = commandEntriesOf(type, place).flatMap((entry) =>
    entry.from === undefined ? [] : [selectFirstOfType(tree, entry.from)],
  );
  const last = lastSources.get(key);
  if (last?.length === next.length && last.every((card, i) => card === next[i])) return last;
  lastSources.set(key, next);
  return next;
}

/**
 * The toolbar's type entries: at most 3 on a full frame, the first on a tile; `rest` go to the card
 * menu after its own type entries.
 */
export function toolbarEntries(
  registry: CommandRegistry,
  strings: ShellStrings,
  tree: CardNode,
  node: CardNode,
  summary: Summary,
  size: "thumbnail" | "full",
): { readonly shown: TypeEntry[]; readonly rest: TypeEntry[] } {
  const all = typeEntries(registry, strings, tree, node, summary, "toolbar");
  const max = size === "full" ? 3 : 1;
  return { shown: all.slice(0, max), rest: all.slice(max) };
}

/**
 * The card menu's type entries: the menu entries, then toolbar entries past the cap, less those
 * whose call a menu entry already makes.
 */
export function menuEntries(
  registry: CommandRegistry,
  strings: ShellStrings,
  tree: CardNode,
  node: CardNode,
  summary: Summary,
): TypeEntry[] {
  const own = typeEntries(registry, strings, tree, node, summary, "menu");
  const { rest } = toolbarEntries(registry, strings, tree, node, summary, "thumbnail");
  const listed = (r: TypeEntry) => own.some((o) => o.tool === r.tool && jsonEqual(o.args, r.args));
  return [...own, ...rest.filter((r) => !listed(r))];
}

/**
 * The palette's type entries for the focused card, enabled only: a command the palette lists is one
 * `canCall` takes.
 */
export function paletteEntries(
  registry: CommandRegistry,
  strings: ShellStrings,
  tree: CardNode,
  node: CardNode,
  target: string,
): PaletteCommand[] {
  return typeEntries(registry, strings, tree, node, selectSummary(tree, node.id), "palette")
    .filter((entry) => entry.disabledReason === null)
    .map((entry) => ({
      key: `entry:${entry.key}`,
      tool: entry.tool,
      title: entry.label,
      ...(target ? { target } : {}),
      args: entry.args,
      fields: [],
    }));
}

/** A summary badge as shown, or undefined without one. */
export function badgeOf(
  summary: Summary,
): { readonly text: string; readonly tone: SummaryTone } | undefined {
  const badge = summary.badge;
  if (!badge) return undefined;
  const text = String(badge.value);
  return text ? { text, tone: badge.tone ?? "neutral" } : undefined;
}
