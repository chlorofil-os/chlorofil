/**
 * Tile shape and responsive span fixture card types (test/e2e/tile-shapes-criteria.mjs,
 * tiles-responsive-criteria.mjs; decisions 257–260), served by the dev server and registered in
 * the page (every shell) through the page's own `@/core`:
 * - `fxts-shape`: takes every tile shape (`tileShapes`, default `circle`), sizes 1×1 to 2×2 and,
 *   with `tiles.breakpoints` configured, defaults to 2×2 at `lg`. Its thumbnail writes the latest
 *   `ctx.tile` as JSON into `data-shape-tile` and the shape as text, so a suite reads what the view
 *   was given.
 */
import type { CardTypeDef, CardView, FullContext, ThumbnailContext } from "@/core";

/** The thumbnail: the tile's shape as text, `ctx.tile` in `data-shape-tile`. */
const shapeThumbnail: CardView<ThumbnailContext> = {
  mount(container, ctx) {
    const text = container.ownerDocument.createElement("p");
    const render = (next: ThumbnailContext) => {
      text.textContent = next.tile?.shape ?? "none";
      text.setAttribute("data-shape-tile", JSON.stringify(next.tile ?? null));
    };
    render(ctx);
    container.append(text);
    return { update: render, unmount: () => text.remove() };
  },
};

/** The full view: the card's title. */
const shapeFull: CardView<FullContext> = {
  mount(container, ctx) {
    const text = container.ownerDocument.createElement("p");
    text.textContent = ctx.meta.title;
    container.append(text);
    return {
      update: (next) => void (text.textContent = next.meta.title),
      unmount: () => text.remove(),
    };
  },
};

/** The fixture types, in registration order. */
export const TILE_FIXTURE_TYPES: readonly CardTypeDef<object>[] = [
  {
    type: "fxts-shape",
    label: "Shape",
    icon: { name: "shapes" },
    defaultData: () => ({}),
    isValid: (data: unknown): data is object => typeof data === "object" && data !== null,
    acceptsChildren: false,
    tileShapes: ["circle", "rect", "pill", "hexagon"],
    tileSpan: { cols: 1, rows: 2, bp: { lg: { cols: 2, rows: 2 } } },
    tileSpans: { max: { cols: 2, rows: 2 } },
    summarize: () => ({ text: "Shape" }),
    views: { thumbnail: shapeThumbnail, full: shapeFull },
  },
];
