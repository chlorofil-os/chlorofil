/**
 * The text of a reference token's inline tile (spec 03-views §1.6, decision 168) that does not
 * resolve: "In trash", "Target deleted" or "No access" in the shell's wording; the target's title
 * when it does. Framework-free; each shell draws the tile.
 */
import type { RefRead } from "@/core";
import type { ShellStrings } from "./strings";

export function inlineTileText(strings: ShellStrings, read: RefRead): string {
  switch (read.state) {
    case "ok":
      return read.card.meta.title;
    case "inBin":
      return strings.inTrash;
    case "missing":
      return strings.linkBroken;
    case "noAccess":
      return strings.linkNoAccess;
  }
}
