/** The History dialog's rules for every shell (spec 07-commands §7.3). */
import {
  CARD_HISTORY_OUTPUT,
  type CardHistoryEntry,
  type CardId,
  type CommandRegistry,
  conforms,
  isRefusal,
  type Refusal,
  refuse,
} from "@/core";
import { resultOutcome } from "@/core/refusal";
import { actorOf } from "./activity";
import { type ShellStrings } from "./strings";

/** One row of the dialog, newest first. */
interface HistoryRow {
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

function fieldText(strings: ShellStrings, fields: readonly string[]): string {
  return fields.map((f) => strings.historyFields[f] ?? f).join(", ");
}

/**
 * The rows of `entries` for card `cardId`; the fields are prefixed by each card's title when an entry changed other
 * cards too.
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
  const outcome = resultOutcome(result);
  if (outcome !== true) return outcome;
  const content = result.structuredContent;
  if (!conforms(CARD_HISTORY_OUTPUT, content)) {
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
  return resultOutcome(
    await registry.callTool("workspace.card.history.restore", { cardId, entryId }, "ui"),
  );
}

export const historyFailed = (value: readonly CardHistoryEntry[] | Refusal): value is Refusal =>
  isRefusal(value);
