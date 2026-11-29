/**
 * Auto-titles of the built-in types (spec 02-card-types §6), shared by all shells' built-ins.
 */
import type { NamingContext } from "@/core";

/**
 * The auto-title "<prefix> <k>" of a new card of `type` (spec 02-card-types §6): k starts at the
 * number of siblings of that type plus one and skips any k whose title a sibling already has, so a
 * title is never repeated after a rename, a move or a copy.
 */
export function numberedTitle({ siblings }: NamingContext, type: string, prefix: string): string {
  const taken = new Set(siblings.map((s) => s.title));
  let k = siblings.filter((s) => s.type === type).length + 1;
  while (taken.has(`${prefix} ${k}`)) k += 1;
  return `${prefix} ${k}`;
}
