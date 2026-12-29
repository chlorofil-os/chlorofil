import type { TileGrid } from "@/core";
import { tileGridFor } from "./tiles";

/** The tile grid at `breakpoint`: `previous` itself while nothing its tiles read changed. */
export function keptGrid(
  previous: TileGrid | undefined,
  { layout, options, docked }: TileGrid,
  breakpoint: string | undefined,
): TileGrid {
  const next = tileGridFor(layout, options, docked, breakpoint);
  const kept =
    previous?.layout === layout &&
    previous.options === options &&
    !!previous.docked === !!docked &&
    previous.breakpoint === next.breakpoint;
  return kept ? previous : next;
}
