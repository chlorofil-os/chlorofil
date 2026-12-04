/**
 * Type-defined entries (spec 02-card-types §2.7, 05-shell §4.11, decision 161) as every shell shows
 * them: the card-menu (group 5), toolbar and palette entries a card's type and the app declare,
 * each bound to a type action (`cardId` filled; label default the action's title) or a tool (its
 * `args` may be a function of the card's id, decision 199), shown
 * while its `when` holds and disabled with the `canCall` reason; and the summary `badge`.
 * Framework-free: each shell draws the entries and the badge in its own DOM.
 */
import {
  type CardNode,
  type CommandEntries,
  commandEntriesOf,
  type CommandEntry,
  commandEntryCall,
  type CommandRegistry,
  getCardType,
  type IconRef,
  type JsonObject,
  type PaletteCommand,
  type Summary,
  type SummaryTone,
} from "@/core";
import { matchText } from "@/core/search";
import { refusalText, type ShellStrings } from "./strings";

/** One resolved entry: what it shows and the `ui` call it makes. */
export interface TypeEntry {
  readonly key: string;
  readonly label: string;
  readonly icon: IconRef;
  readonly tool: string;
  readonly args: JsonObject;
  /** The call's `canCall` reason in the app's words, or null. */
  readonly disabledReason: string | null;
}

const ENTRY_ICON: IconRef = { name: "zap" };

/** The label of `entry`: its own, else its action's title, else its tool's. */
function labelOf(registry: CommandRegistry, node: CardNode, entry: CommandEntry): string {
  if (entry.label) return entry.label;
  if (entry.action !== undefined) {
    return getCardType(node.type)?.actions?.[entry.action]?.title ?? entry.action;
  }
  const name = entry.tool.name;
  return registry.listTools("ui").find((t) => t.name === name)?.title ?? name;
}

/**
 * The entries of `place` for `node` (spec 05-shell §4.11): the type's then the app's, those whose
 * `when` holds for its data, summary and id and type (decision 270; a throwing `when` hides its
 * entry) and whose tool is registered (decision 199), each with its call and `canCall` reason.
 */
export function typeEntries(
  registry: CommandRegistry,
  strings: ShellStrings,
  node: CardNode,
  summary: Summary,
  place: keyof CommandEntries,
): TypeEntry[] {
  return commandEntriesOf(node.type, place).flatMap((entry, i): TypeEntry[] => {
    try {
      if (entry.when && !entry.when(node.data, summary, { id: node.id, type: node.type })) {
        return [];
      }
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
        label: labelOf(registry, node, entry),
        icon: entry.icon ?? ENTRY_ICON,
        tool,
        args,
        disabledReason: allowed === true ? null : refusalText(strings, allowed),
      },
    ];
  });
}

/**
 * The toolbar's type entries (spec 05-shell §4.11): at most 3 on a full frame, the first on a tile;
 * `rest` go to the card menu after its own type entries.
 */
export function toolbarEntries(
  registry: CommandRegistry,
  strings: ShellStrings,
  node: CardNode,
  summary: Summary,
  size: "thumbnail" | "full",
): { readonly shown: TypeEntry[]; readonly rest: TypeEntry[] } {
  const all = typeEntries(registry, strings, node, summary, "toolbar");
  const max = size === "full" ? 3 : 1;
  return { shown: all.slice(0, max), rest: all.slice(max) };
}

/**
 * The card menu's group 5 (spec 05-shell §3.1): the menu entries, then toolbar entries past the
 * cap.
 */
export function menuEntries(
  registry: CommandRegistry,
  strings: ShellStrings,
  node: CardNode,
  summary: Summary,
): TypeEntry[] {
  const own = typeEntries(registry, strings, node, summary, "menu");
  const { rest } = toolbarEntries(registry, strings, node, summary, "thumbnail");
  return [...own, ...rest.filter((r) => !own.some((o) => o.tool === r.tool))];
}

/**
 * The palette's type entries for the focused card (spec 05-shell §7, §4.11) matching `query` (all
 * for an empty one), enabled only: a command the palette lists is one `canCall` takes.
 */
export function paletteEntries(
  registry: CommandRegistry,
  strings: ShellStrings,
  node: CardNode,
  summary: Summary,
  query: string,
  target: string,
): PaletteCommand[] {
  const q = query.trim().toLowerCase();
  return typeEntries(registry, strings, node, summary, "palette").flatMap((entry) => {
    if (entry.disabledReason !== null) return [];
    const match = q ? matchText(entry.label, q) : undefined;
    if (q && !match) return [];
    return [
      {
        key: `entry:${entry.key}`,
        tool: entry.tool,
        title: entry.label,
        ...(target ? { target } : {}),
        args: entry.args,
        fields: [],
        ...(match ? { match } : {}),
      },
    ];
  });
}

/** A summary badge as shown (spec 05-shell §4.11): its text and tone, or undefined without one. */
export function badgeOf(
  summary: Summary,
): { readonly text: string; readonly tone: SummaryTone } | undefined {
  const badge = summary.badge;
  if (!badge) return undefined;
  const text = String(badge.value);
  return text ? { text, tone: badge.tone ?? "neutral" } : undefined;
}
