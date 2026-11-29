import {
  CARD_ATTR,
  type CardId,
  type CardNode,
  liveChildren,
  liveIndexOf,
  selectParent,
  selectPath,
} from "@/core";

export const STAGE_HEADING_ID = "chlorofil-stage-title";

/**
 * Keyboard focus to the stage card's H1 (spec 05-shell §2.1); never while a modal dialog is open,
 * which owns focus (a navigation that settles late must not pull focus out from under it). `root`
 * is where the heading is: the document (React shell), or the shadow root of the stage card (Web
 * Components shell, spec 09-architecture §5).
 */
export function focusStageHeading(root: Document | ShadowRoot = document): void {
  if (document.querySelector('[aria-modal="true"]')) return;
  root.getElementById(STAGE_HEADING_ID)?.focus({ preventScroll: true });
}

/** How long a zoom out waits for the tile of the card left to show before focusing the H1. */
export const TILE_FOCUS_WAIT_MS = 1000;

/**
 * Keyboard focus to the element `find` returns under `root` (spec 05-shell §2.1, the tile of the
 * card left after a zoom out): at once when it is there, else on the first DOM change under `root`
 * that shows it, which may come frames or tasks after the focus change (a layout or a
 * framework-free view mounts its tiles later); `fallback` when it has not shown within `wait` ms.
 * Stops without focusing once `current()` is false (the focus moved on) and never takes focus from
 * a modal dialog.
 */
export function focusWhenShown(
  root: Node,
  find: () => HTMLElement | null,
  {
    current,
    fallback,
    wait = TILE_FOCUS_WAIT_MS,
  }: { readonly current: () => boolean; readonly fallback: () => void; readonly wait?: number },
): void {
  const now = find();
  if (now) {
    now.focus();
    return;
  }
  const free = () => current() && !document.querySelector('[aria-modal="true"]');
  const observer = new MutationObserver(() => {
    if (!free()) {
      stop();
      return;
    }
    const shown = find();
    if (!shown) return;
    stop();
    shown.focus();
  });
  const timer = setTimeout(() => {
    stop();
    if (current()) fallback();
  }, wait);
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
  };
  observer.observe(root, { childList: true, subtree: true });
}

/**
 * The keyboard focus target after a zoom from `left` to `focusId` (spec 05-shell §2.1): when the
 * zoom went out one or two levels the card just left still shows as a tile, `left` itself (a
 * thumbnail, or an icon inside one), and `thumbnail` is the stage's tile on its path. `null` for
 * any other navigation, where focus goes to the stage H1.
 */
export function zoomOutTile(
  tree: CardNode,
  focusId: string,
  left: string,
): { readonly left: string; readonly thumbnail: string } | null {
  const leftPath = selectPath(tree, left).map((n) => n.id);
  const at = leftPath.indexOf(focusId);
  const levelsOut = at === -1 ? 0 : leftPath.length - 1 - at;
  if (levelsOut !== 1 && levelsOut !== 2) return null;
  return { left, thumbnail: leftPath[at + 1] ?? left };
}

/**
 * Which way the stage zoomed from `left` to `focusId` (spec 02-card-types §1 "Motion"): `out` when
 * the new focus is an ancestor of the card left, `in` for any other change (a zoom in or a jump),
 * `null` when the focus did not change.
 */
export function zoomDirection(tree: CardNode, focusId: string, left: string): "in" | "out" | null {
  if (focusId === left) return null;
  return selectPath(tree, left).some((n) => n.id === focusId) ? "out" : "in";
}

/** A thumbnail's grid cell: the 288×320 tile plus the grid's 24px gap. */
export const TILE_CELL = { width: 312, height: 344 } as const;

/**
 * Thumbnails mounted in the render that paints a zoom (spec 05-shell §10): the rows of tile cells
 * that fit a `width` × `height` viewport plus one (at least 4, at most 24).
 */
export function firstPaintTiles(width: number, height: number): number {
  const columns = Math.max(1, Math.floor(width / TILE_CELL.width));
  const rows = Math.ceil(height / TILE_CELL.height) + 1;
  return Math.min(24, Math.max(4, columns * rows));
}

/**
 * How many of `node`'s children the first render of a zoom from `left` mounts (spec 05-shell §10,
 * §2.1): all of them when they fit `firstPaint`, else `firstPaint`, stretched to include the tile
 * on the path of the card just left (the focus target after a zoom out). The rest mount after the
 * paint.
 */
export function firstRenderTiles(
  tree: CardNode,
  node: CardNode,
  left: string,
  firstPaint: number,
): number {
  const count = liveChildren(node).length;
  if (count <= firstPaint) return count;
  const leftTile = selectPath(tree, left).find((n) => selectParent(tree, n.id) === node);
  return Math.max(firstPaint, leftTile ? liveIndexOf(node, leftTile) + 1 : 0);
}

/**
 * The selector of card `id`'s frame in a grid (spec 05-shell §2.1, §4.2): `tile` its thumbnail tile
 * (an `<article>`), `icon` its icon button inside a parent's tile, `any` either. Each shell queries
 * it in its own root (the document, or a shadow root).
 */
export function tileSelector(id: CardId, scope: "tile" | "icon" | "any" = "tile"): string {
  const element =
    scope === "tile" ? "article" : scope === "icon" ? "button" : ":is(article, button)";
  return `${element}[${CARD_ATTR}="${CSS.escape(id)}"]`;
}
