/**
 * The icons the framework-free built-in views draw (decision 220), as inline lucide SVG bodies
 * (ISC licence) inside the 24×24 frame `iconElement` adds, so the built-ins need neither the
 * React shell's icon set nor the Web Components host's `iconResolver`.
 */
import type { IconRef } from "@/core";

/** An icon of the inner SVG markup `svg`. */
const icon = (svg: string): IconRef => ({ svg });

/** The icons by lucide name. */
export const BUILTIN_ICONS = {
  folder: icon(
    '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  ),
  layoutGrid: icon(
    '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  ),
  arrowUp: icon('<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>'),
  arrowDown: icon('<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>'),
  x: icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
} as const;
