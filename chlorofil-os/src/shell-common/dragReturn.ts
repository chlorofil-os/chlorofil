/**
 * Snap-back of a cancelled card drag (spec 03-views §4): a copy of the source tile appears where
 * the drag image was, glides back onto the tile and goes; the tile fades back in from the drag
 * opacity. The copy is a manual popover in the top layer, so nothing clips it, in the tile's own
 * tree (the document's body, or the shadow root the tile lives in, so that root's adopted styles
 * and inherited tokens apply). It carries no card ids, roles or drag attributes (`inertCopy`), so
 * no card motion, query or drop target takes it for a tile.
 *
 * A drag that spring-zoomed first returns to the stage it started on (`returnFromSprings`); then
 * the copy snaps onto the tile there.
 */
import { CARD_ATTR, type CardId, type CommandRegistry, type WorkspaceStore } from "@/core";
import { goBack, type HistoryPosition, historyPosition } from "@/core/browser/history";
import { ENTER_EASE, ENTER_MS } from "./cardMotion";
import { dragPreview, dragReturnLayer } from "./classes";
import { inertCopy } from "./inertCopy";
import { motionAllowed, motionScale } from "./motion";
import { DRAG_OPACITY } from "./strings";
import { ZOOM_EASE, ZOOM_MS, zoomSettled } from "./zoomTransition";

/** Marks the snap-back layer, so checks for tiles and overlays can tell it apart. */
const DRAG_RETURN_ATTR = "data-drag-return";

/**
 * The snap-back plus a margin, before the motion scale, for an animation whose `finish` never comes
 * (its layer removed).
 */
const RETURN_LIMIT_MS = ZOOM_MS + 100;

function inViewport(rect: DOMRect, win: Window): boolean {
  return (
    rect.right > 0 && rect.bottom > 0 && rect.left < win.innerWidth && rect.top < win.innerHeight
  );
}

/** A numeric custom property of `el`, or `fallback` when unset. */
function numberProp(el: Element, name: string, fallback: number): number {
  const raw = getComputedStyle(el).getPropertyValue(name).trim();
  const value = raw === "" ? NaN : Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Plays the snap-back of the dragged `tile`: its copy starts with its top-left corner at viewport
 * point (`x`, `y`), where the drag image was, and glides to the tile's box; `landed` runs when it
 * lands (the shell ends the tile's fade there). Returns the function that lands it at once (a new
 * drag starting), or null, `landed` not called, when there is nothing to play: motion off, or the
 * tile gone, hidden or off-screen.
 */
export function snapBack(
  tile: HTMLElement,
  x: number,
  y: number,
  landed: () => void,
): (() => void) | null {
  const doc = tile.ownerDocument;
  const win = doc.defaultView;
  if (!win || !tile.isConnected || !motionAllowed(tile)) return null;
  if (typeof tile.checkVisibility === "function" && !tile.checkVisibility()) return null;
  const rect = tile.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0 || !inViewport(rect, win)) return null;
  const [copy] = inertCopy(tile, doc);
  if (!(copy instanceof HTMLElement)) return null;
  const root = tile.getRootNode();
  const host = root instanceof ShadowRoot ? root : doc.body;
  const opacity = numberProp(tile, "--chlorofil-drag-opacity", DRAG_OPACITY);
  const scale = motionScale(tile);
  copy.classList.add(...dragPreview.split(" "));
  copy.style.width = "100%";
  copy.style.height = "100%";
  copy.style.margin = "0";
  const layer = doc.createElement("div");
  layer.className = dragReturnLayer;
  layer.setAttribute(DRAG_RETURN_ATTR, "");
  layer.setAttribute("aria-hidden", "true");
  layer.inert = true;
  layer.style.setProperty("--chlorofil-drag-opacity", String(opacity));
  layer.style.left = `${rect.left}px`;
  layer.style.top = `${rect.top}px`;
  layer.style.right = "auto";
  layer.style.bottom = "auto";
  layer.style.width = `${rect.width}px`;
  layer.style.height = `${rect.height}px`;
  layer.append(copy);
  const topLayer = typeof layer.showPopover === "function";
  if (topLayer) layer.popover = "manual";
  host.append(layer);
  if (topLayer) layer.showPopover();
  const animation = layer.animate(
    [
      { transform: `translate(${x - rect.left}px, ${y - rect.top}px)` },
      { transform: "translate(0, 0)" },
    ],
    { duration: ZOOM_MS * scale, easing: ZOOM_EASE },
  );
  let done = false;
  const land = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    animation.cancel();
    layer.remove();
    landed();
    if (tile.isConnected && motionAllowed(tile)) {
      tile.animate([{ opacity }, { opacity: 1 }], {
        duration: ENTER_MS * scale,
        easing: ENTER_EASE,
      });
    }
  };
  const timer = setTimeout(land, RETURN_LIMIT_MS * scale);
  animation.addEventListener("finish", land);
  return land;
}

/**
 * The element now showing card `id` as `like` did, searched through the document and its open
 * shadow roots; null when none. After a return from a spring zoom the source tile is a new element
 * on the origin stage.
 */
function findTile(like: Element, id: string): HTMLElement | null {
  const selector = `${like.localName}[${CARD_ATTR}="${CSS.escape(id)}"]`;
  const roots: (Document | ShadowRoot)[] = [like.ownerDocument];
  for (const root of roots) {
    for (const el of root.querySelectorAll(selector)) {
      if (!(el instanceof HTMLElement) || !el.draggable || el.closest(`[${DRAG_RETURN_ATTR}]`)) {
        continue;
      }
      if (typeof el.checkVisibility !== "function" || el.checkVisibility()) return el;
    }
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
  }
  return null;
}

/** How long a return waits for the origin card to be focused. */
const ARRIVE_MS = 1500;

/** How long a return waits for the source tile to show on the origin stage. */
const TILE_WAIT_MS = 500;

/**
 * A shell's zoom to card `id`; with `update`, that runs as the zoom's change instead of the shell's
 * `workspace.nav.focus`, and the zoom waits for it.
 */
export type ZoomTo = (id: CardId, update?: () => Promise<void>) => void;

/** One spring zoom of a drag: the card it zoomed to, the history position after it. */
export interface SpringHop {
  readonly id: CardId;
  readonly at: HistoryPosition;
}

/**
 * How many history entries the spring zooms `hops` pushed after `start`, when the history is still
 * at the last of them. Otherwise 0: the history moved meanwhile, or focus changes push no entries
 * (no hash routing).
 */
function springEntries(
  start: HistoryPosition,
  hops: readonly SpringHop[],
  now: HistoryPosition,
  focusId: CardId,
): number {
  let previous = start;
  for (const hop of hops) {
    if (hop.at.hash === previous.hash) return 0;
    if (hop.at.index !== undefined && previous.index !== undefined) {
      if (hop.at.index !== previous.index + 1) return 0;
    }
    previous = hop.at;
  }
  const last = hops.at(-1);
  if (last?.id !== focusId) return 0;
  return now.hash === previous.hash && now.index === previous.index ? hops.length : 0;
}

/** Resolves true once `store` focuses `id`, false after `ms`. */
function focused(store: WorkspaceStore, id: CardId, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (store.getState().ui.focusId === id) {
      resolve(true);
      return;
    }
    const stop = store.subscribe((state) => {
      if (state.ui.focusId !== id) return;
      clearTimeout(timer);
      stop();
      resolve(true);
    });
    const timer = setTimeout(() => {
      stop();
      resolve(false);
    }, ms);
  });
}

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** A cancelled drag that spring-zoomed, on its way back. */
interface SpringReturn {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  /** The card on the stage when the drag started, and the history position then. */
  readonly origin: CardId;
  readonly start: HistoryPosition;
  readonly hops: readonly SpringHop[];
  /** The zoom of the last spring's crumb. */
  readonly zoom: ZoomTo;
  /** The dragged card and its tile when the drag started (detached since). */
  readonly cardId: CardId;
  readonly tile: HTMLElement;
  /** Where the copy starts (`snapBack`), or null: no copy. */
  readonly from: { readonly x: number; readonly y: number } | null;
}

/**
 * Takes the stage back to `origin` after a cancelled drag that spring-zoomed: back through the
 * entries its zooms pushed when the history is still at the last of them, else by
 * `workspace.nav.focus`; either as the change of a zoom, so the zoom view transition plays. Once it
 * has finished and the source tile shows on the origin stage, the copy snaps onto it. `landed` runs
 * once, when the copy lands or when there is none. Returns the function that ends it at once (a new
 * drag).
 */
export function returnFromSprings(r: SpringReturn, landed: () => void): () => void {
  let over = false;
  let stopSnap: (() => void) | null = null;
  const finish = () => {
    if (over) return;
    over = true;
    landed();
  };
  const { store, origin } = r;
  const back = springEntries(r.start, r.hops, historyPosition(), store.getState().ui.focusId);
  const change = async () => {
    const arrived = focused(store, origin, ARRIVE_MS);
    if (back > 0) goBack(back);
    else void r.registry.callTool("workspace.nav.focus", { cardId: origin }, "ui");
    await arrived;
  };
  const run = async () => {
    if (store.getState().ui.focusId !== origin) {
      const zoomed = new Promise<void>((resolve) => {
        r.zoom(origin, async () => {
          try {
            await change();
          } finally {
            resolve();
          }
        });
      });
      await Promise.race([zoomed, new Promise((resolve) => setTimeout(resolve, ARRIVE_MS))]);
    } else {
      goBack(back);
    }
    await zoomSettled();
    let tile: HTMLElement | null = null;
    const until = performance.now() + TILE_WAIT_MS;
    while (!over && !tile && performance.now() < until) {
      await frame();
      tile = findTile(r.tile, r.cardId);
    }
    if (over) return;
    stopSnap = tile && r.from ? snapBack(tile, r.from.x, r.from.y, finish) : null;
    if (!stopSnap) finish();
  };
  void run();
  return () => {
    stopSnap?.();
    finish();
  };
}
