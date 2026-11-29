/**
 * The History dialog's rules (spec 07-commands §7.3, decision 162), framework-free for every
 * shell: a card's history (`workspace.card.history`, the card alone or its subtree) as rows of
 * who, when, what and the fields changed, and Restore of the version an entry left
 * (`workspace.card.history.restore`), offered while the registry accepts it.
 */
import {
  CARD_HISTORY_OUTPUT,
  type CardHistoryEntry,
  type CardId,
  type CommandRegistry,
  conforms,
  isRefusal,
  type Refusal,
  refusalOfResult,
  refuse,
} from "@/core";
import { actorOf } from "./activity";
import { type ShellStrings } from "./strings";

/** One row of the dialog, newest first. */
export interface HistoryRow {
  readonly id: string;
  /** ISO time. */
  readonly at: string;
  /** The principal, else the caller's kind in the app's words. */
  readonly who: string;
  /** The tool's title (an operation's name for a backend version). */
  readonly what: string;
  /** "title, content" for the card; with the subtree "Card: title; Other: place". */
  readonly fields: string;
  /** Restore of the version this entry left is accepted now. */
  readonly restorable: boolean;
}

/** The fields of `change` in the app's words. */
function fieldText(strings: ShellStrings, fields: readonly string[]): string {
  return fields.map((f) => strings.historyFields[f] ?? f).join(", ");
}

/**
 * The rows of `entries` for card `cardId`: who (the principal unless the mount has none), the
 * tool's title, the fields changed (prefixed by each card's title when more than the card is
 * listed) and whether Restore applies (the entry left the card, `checkCall` accepts it).
 */
export function historyRows(
  registry: CommandRegistry,
  strings: ShellStrings,
  cardId: CardId,
  entries: readonly CardHistoryEntry[],
): HistoryRow[] {
  const titles = new Map(registry.listTools("ui").map((t) => [t.name, t.title]));
  return entries.map((entry) => {
    const titleOf = new Map(entry.cards.map((c) => [c.id, c.title]));
    const own = entry.changes.find((c) => c.cardId === cardId);
    const others = entry.changes.some((c) => c.cardId !== cardId);
    const fields = others
      ? entry.changes
          .map((c) => `${titleOf.get(c.cardId) ?? ""}: ${fieldText(strings, c.fields)}`)
          .join("; ")
      : fieldText(strings, own?.fields ?? []);
    const kind = actorOf(entry.caller).kind;
    const who =
      entry.by !== undefined && entry.by !== "local" ? entry.by : strings.activityActors[kind];
    const leftIt = !!own && !own.fields.includes("deleted");
    return {
      id: entry.id,
      at: entry.at,
      who,
      what: strings.commandTitles[entry.tool] ?? titles.get(entry.tool) ?? entry.tool,
      fields,
      restorable:
        leftIt &&
        registry.checkCall(
          "workspace.card.history.restore",
          { cardId, entryId: entry.id },
          "ui",
        ) === true,
    };
  });
}

/** The card's history (`subtree`: and the cards inside it), newest first; or the refusal. */
export async function loadHistory(
  registry: CommandRegistry,
  cardId: CardId,
  subtree: boolean,
): Promise<readonly CardHistoryEntry[] | Refusal> {
  const result = await registry.callTool(
    "workspace.card.history",
    { cardId, subtree, limit: 50 },
    "ui",
  );
  const refused = refusalOfResult(result);
  if (refused) return refused;
  const content = result.structuredContent;
  if (result.isError || !conforms(CARD_HISTORY_OUTPUT, content)) {
    return refuse("failed", result.content[0]?.text ?? "", {});
  }
  return content.entries.map((e) => ({
    ...e,
    caller: e.caller as CardHistoryEntry["caller"],
  }));
}

/** Writes the version entry `entryId` left back to the card (an undoable new version). */
export async function restoreVersion(
  registry: CommandRegistry,
  cardId: CardId,
  entryId: string,
): Promise<true | Refusal> {
  const result = await registry.callTool(
    "workspace.card.history.restore",
    { cardId, entryId },
    "ui",
  );
  const refused = refusalOfResult(result);
  return refused ?? (result.isError ? refuse("failed", result.content[0]?.text ?? "", {}) : true);
}

/** Whether `value` is a refusal rather than a history (for the dialogs). */
export const historyFailed = (value: readonly CardHistoryEntry[] | Refusal): value is Refusal =>
  isRefusal(value);
