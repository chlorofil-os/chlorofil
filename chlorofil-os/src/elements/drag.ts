/**
 * Drag and drop in the Web Components shell (spec 03-views §4): the drag controller's handlers
 * added as listeners to the shell's elements, and the highlights drawn from its snapshot.
 */
import type { CardId } from "@/core";
import { listenDrag, type ZoomTo } from "@/shell-common/cardDrag";
import { type DragController, dropMark } from "@/shell-common/dragController";
import { dangerIcon, nestRing, trashTint } from "@/shell-common/classes";
import type { DropAxis, DropTarget } from "@/shell-common/drop";
import { paintLine, REORDER_LINE_ATTR, reorderLineClass } from "@/shell-common/reorderLine";
import { h } from "@/shell-common/dom";

/** Adds or removes every class of the space-separated `classes`. */
function toggleClasses(el: Element, classes: string, on: boolean): void {
  for (const name of classes.split(" ")) if (name) el.classList.toggle(name, on);
}

/** Where a drop target shows its highlights. */
export interface DropHighlight {
  /** Carries the `accent` ring while a drop would nest here; null = no ring (the stage body). */
  readonly ring: Element | null;
  /** Default `nestRing`. */
  readonly ringClasses?: string;
  /** Carries `trashClasses` while a drop would move the card to the trash. */
  readonly trash: Element;
  /** A ring, with `relative` when `trash` is not positioned. */
  readonly trashClasses: string;
  /** The card's icon, in `danger` while the trash highlight shows. */
  readonly icon?: Element | undefined;
  /** Gets the tint (and its status text) while the trash highlight shows. */
  readonly tint: Element;
  readonly tintLabel: string;
}

/**
 * Shows the highlights of `id` from the drag's `dropMark`, redrawn only when the mark changes.
 * The two rings share a class, so the one that goes is taken off first. Returns the stop.
 */
function highlight(drag: DragController, id: CardId, where: DropHighlight): () => void {
  let tint: HTMLElement | null = null;
  let drawn: ReturnType<typeof dropMark> | undefined;
  const draw = () => {
    const mark = dropMark(drag.snapshot(), id);
    if (mark === drawn) return;
    drawn = mark;
    const nesting = mark === "nest";
    const trashing = mark === "trash";
    if (!trashing) toggleClasses(where.trash, where.trashClasses, false);
    if (where.ring) toggleClasses(where.ring, where.ringClasses ?? nestRing, nesting);
    if (trashing) toggleClasses(where.trash, where.trashClasses, true);
    if (where.icon) toggleClasses(where.icon, dangerIcon, trashing);
    if (trashing && !tint) {
      tint = h("span", { role: "status", class: trashTint }, h("span", { class: "sr-only" }));
      tint.firstElementChild?.append(where.tintLabel);
      where.tint.append(tint);
    } else if (!trashing && tint) {
      tint.remove();
      tint = null;
    }
  };
  draw();
  const off = drag.subscribe(draw);
  return () => {
    off();
    tint?.remove();
  };
}

/**
 * A drop target that appends into card `id`: a crumb, the stage's body or the dock's body; the
 * trash's body soft-deletes. Returns the stop.
 */
export function dropInto(
  drag: DragController,
  el: HTMLElement,
  id: CardId,
  target: Exclude<DropTarget, "tile">,
  where: DropHighlight,
): () => void {
  const off = listenDrag(el, drag.intoProps(id, target));
  const offHighlight = highlight(drag, id, where);
  return () => {
    off();
    offHighlight();
  };
}

/**
 * Crumb `el` of card `id`: appends into `id`; unless `id` is `focusId`, the stage's card, a card
 * drag resting on it calls `open`, the shell's zoom. Returns the stop.
 */
export function dropOnCrumb(
  drag: DragController,
  el: HTMLElement,
  id: CardId,
  focusId: CardId,
  open: ZoomTo,
): () => void {
  const off = listenDrag(el, drag.crumbProps(id, focusId, open));
  const offHighlight = highlight(drag, id, {
    ring: el,
    trash: el,
    trashClasses: "",
    tint: h("span"),
    tintLabel: "",
  });
  return () => {
    off();
    offHighlight();
  };
}

interface TileDragOptions {
  /** Its ring and trash highlight go on the tile itself. */
  readonly where: DropHighlight;
  /**
   * Whether the card is docked: its placeholder and icon are drop targets only, and a drag started
   * on its icon is cancelled rather than dragging the enclosing tile.
   */
  readonly docked: () => boolean;
  /** The edge zones' axis: `x` (default) for tiles and icon cells, `y` for preview rows. */
  readonly axis?: DropAxis;
}

/**
 * Card `id`'s thumbnail or icon tile `el`: a drop target (edges reorder, middle nests) and, while
 * the card may move or copy, a drag source. A press that begins on the title or an input never
 * starts a drag. Call `refresh` on every store or type change.
 */
export function tileDrag(
  drag: DragController,
  el: HTMLElement,
  id: CardId,
  { where, docked, axis = "x" }: TileDragOptions,
): { readonly refresh: () => void; readonly dispose: () => void } {
  let pressOnNoDrag = false;
  const refresh = () => {
    const movable = String(!docked() && drag.canDrag(id));
    if (el.getAttribute("draggable") !== movable) el.setAttribute("draggable", movable);
  };
  const source = drag.sourceProps(id);
  const onPointerDown = (event: PointerEvent) => {
    const target = event.composedPath()[0];
    pressOnNoDrag = target instanceof Element && target.closest("input, [data-no-drag]") !== null;
  };
  const onDragStart = (event: DragEvent) => {
    if (docked()) {
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    if (pressOnNoDrag || !el.draggable) {
      event.preventDefault();
      return;
    }
    source.onDragStart(event);
  };
  el.addEventListener("pointerdown", onPointerDown, true);
  el.addEventListener("dragstart", onDragStart);
  el.addEventListener("dragend", source.onDragEnd);
  const offTarget = listenDrag(el, drag.tileProps(id, axis));
  const offHighlight = highlight(drag, id, where);
  const drawSource = () => {
    const dragging = drag.snapshot().source === id ? "true" : "false";
    if (el.getAttribute("data-dragging") !== dragging) el.setAttribute("data-dragging", dragging);
  };
  drawSource();
  const offSource = drag.subscribe(drawSource);
  refresh();
  return {
    refresh,
    dispose: () => {
      el.removeEventListener("pointerdown", onPointerDown, true);
      el.removeEventListener("dragstart", onDragStart);
      el.removeEventListener("dragend", source.onDragEnd);
      offTarget();
      offHighlight();
      offSource();
    },
  };
}

/**
 * The shell's one reorder line: a manual-popover overlay painted from the drag controller's `line`.
 * Append the element to the shell.
 */
export function reorderLine(drag: DragController): {
  readonly element: HTMLElement;
  readonly dispose: () => void;
} {
  const element = h("div", {
    popover: "manual",
    "aria-hidden": "true",
    [REORDER_LINE_ATTR]: "",
    class: reorderLineClass,
  });
  let painted = drag.snapshot().line;
  const off = drag.subscribe(() => {
    const { line } = drag.snapshot();
    if (line === painted) return;
    painted = line;
    paintLine(element, line);
  });
  return {
    element,
    dispose: () => {
      off();
      paintLine(element, null);
    },
  };
}
