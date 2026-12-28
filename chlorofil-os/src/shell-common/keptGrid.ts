/** A tile grid that keeps its identity while nothing its tiles read changed. */
import type { TileGrid } from "@/core";
import { tileGridFor } from "./tiles";

/** The grid of `given` at `breakpoint` (`tileGridFor`): `previous` itself while it is the same. */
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
