import type { CardHistoryEntry, Refusal } from "@/core";
import { historyFailed } from "@/shell-common/history";
import { refusalText, type ShellStrings } from "@/shell-common/strings";

/** What the History dialog shows: the entries (null before the first read) and the last refusal. */
export interface HistoryRead {
  readonly entries: readonly CardHistoryEntry[] | null;
  readonly error: string;
}

/** `shown` after a read: its entries and no error, or its refusal over the entries still shown. */
export function afterRead(
  shown: HistoryRead,
  list: readonly CardHistoryEntry[] | Refusal,
  strings: ShellStrings,
): HistoryRead {
  return historyFailed(list)
    ? { ...shown, error: refusalText(strings, list) }
    : { entries: list, error: "" };
}
