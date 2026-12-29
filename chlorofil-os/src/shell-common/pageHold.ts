/**
 * The shells' side of page holds (spec 05-shell §1.5): the indicator's text and the `beforeunload`
 * guard. The browser's own leave dialog cannot be replaced or worded; the guard only asks for it.
 */
import type { HoldEntry, PageHolds } from "@/core";
import { fill, type ShellStrings } from "./strings";

/**
 * The indicator's text: the newest hold's reason, with how many more there are; "" while nothing
 * holds the page.
 */
export function pageHoldText(strings: ShellStrings, holds: readonly HoldEntry[]): string {
  const newest = holds.at(-1);
  if (!newest) return "";
  if (holds.length === 1) return newest.reason;
  return fill(strings.pageHeldMore, { reason: newest.reason, n: holds.length - 1 });
}

/**
 * Keeps a `beforeunload` listener on `target` while `holds` has any, so the browser asks before the
 * page goes. Returns the function that stops the guard.
 */
export function guardUnload(holds: PageHolds, target: Window = window): () => void {
  let on = false;
  const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
  const sync = () => {
    const held = holds.get().length > 0;
    if (held === on) return;
    on = held;
    if (held) target.addEventListener("beforeunload", onBeforeUnload);
    else target.removeEventListener("beforeunload", onBeforeUnload);
  };
  sync();
  const off = holds.subscribe(sync);
  return () => {
    off();
    if (on) target.removeEventListener("beforeunload", onBeforeUnload);
    on = false;
  };
}
