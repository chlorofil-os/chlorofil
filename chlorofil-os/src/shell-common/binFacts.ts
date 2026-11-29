/**
 * A bin item's facts as every bin view words them (DS §3.11, spec 05-shell §4.6, §4.7, decision
 * 198): where Restore puts it ("From …"), when it entered the bin and when purge removes it. The
 * bin's own list and its layouts (the list's line, the grid's caption, the table's columns) read
 * them here, so all shells and the Items view word and format them alike.
 */
import type { BinItem, JsonValue } from "@/core";
import { counted, fill, localDate, type ShellStrings } from "./strings";

const DAY_MS = 86_400_000;

/** One fact of a bin item as a table column (decision 198). */
export type BinFact = "from" | "binned" | "purge";

/** The bin facts in column order. */
export const BIN_FACTS: readonly BinFact[] = ["from", "binned", "purge"];

/**
 * "Deleted today / 1 day ago / N days ago" for an item trashed at `at`; "Archived …" for one
 * archived then; days counted to `now`.
 */
export function binAgoText(
  strings: ShellStrings,
  at: string,
  archive: boolean,
  now: number = Date.now(),
): string {
  const days = Math.floor((now - Date.parse(at)) / DAY_MS);
  if (!(days > 0)) return archive ? strings.archivedToday : strings.trashedToday;
  return archive
    ? counted(days, strings.archivedAgoOne, strings.archivedAgo)
    : counted(days, strings.trashedAgoOne, strings.trashedAgo);
}

/**
 * The details line of `item` as the bin's own list shows it: `trashedFrom`, its age and `purgeIn`
 * joined by " · ", each left out when the item has none (no origin to restore to, no purge in an
 * archive).
 */
export function binDetails(
  strings: ShellStrings,
  item: BinItem,
  archive: boolean,
  now: number = Date.now(),
): string {
  const purge = localDate(item.purgeAt);
  return [
    item.location ? fill(strings.trashedFrom, { path: item.location }) : "",
    item.at ? binAgoText(strings, item.at, archive, now) : "",
    purge ? fill(strings.purgeIn, { date: purge }) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A bin fact column's header; the entry date is "Archived" in an archive. */
export function binFactLabel(strings: ShellStrings, fact: BinFact, archive: boolean): string {
  if (fact === "from") return strings.binFromColumn;
  if (fact === "purge") return strings.binPurgeColumn;
  return archive ? strings.binArchivedColumn : strings.binDeletedColumn;
}

/** A bin fact's value for sorting: the origin path or an ISO time; undefined when it has none. */
export function binFactValue(item: BinItem, fact: BinFact): JsonValue | undefined {
  const value = fact === "from" ? item.location : fact === "binned" ? item.at : item.purgeAt;
  return value || undefined;
}

/** A bin fact as a table cell shows it: the origin path, or a date in the `{date}` style. */
export function binFactText(item: BinItem, fact: BinFact): string {
  if (fact === "from") return item.location;
  return localDate(fact === "binned" ? item.at : item.purgeAt);
}
