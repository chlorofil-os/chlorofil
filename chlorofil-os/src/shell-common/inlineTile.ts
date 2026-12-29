/**
 * The text of a reference token's inline tile (spec 03-views §1.6): the target's title, or why it
 * does not resolve.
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
