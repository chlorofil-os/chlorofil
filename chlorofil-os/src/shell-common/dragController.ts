/**
 * The drag controller (spec 03-views §4, plan decisions 222, 229), one drag session of cards for
 * every shell: the drop rules (shell-common/drop.ts) on DOM drag events, as handlers the React
 * shell spreads as props and the Web Components shell adds as listeners (cardDrag.ts
 * `listenDrag`). Its snapshot is what a shell highlights: the dragged card (its tile at 30%
 * opacity), the card a drop would nest into or the trash it would move the card to (`dropMark`),
 * and the reorder line. Tiles `checkCall` lets move or copy are the sources; a tile's left or
 * right quarter (a row's top or bottom one) reorders before or after it (into that tile's parent,
 * so across parents too), shown by the reorder line in the gap (decision 210), its middle half
 * nests into it, a crumb, the stage's empty grid area or the dock's body (plan decision 94)
 * appends to that card. With Alt (Option) held the drop copies instead (`dropEffect` "copy").
 * Every drop is the registry call a Move picker would make, and a target whose call `canCall`
 * refuses shows no-drop. The trash's tile, stage body and dock body are one zone: a soft delete,
 * shown by the destructive highlight. A dragged card of a multi-selection drags the selection:
 * one call with `cardIds` (spec 03-views §3.3). Only drags that started in this window count.
 * Crumbs other than the current card's are spring-loaded (decision 192): a card drag resting on
 * one for `SPRING_MS` zooms to its card and the drag goes on there. A drag that ends without a
 * drop returns to the stage it started on and snaps back to its tile (decision 193,
 * dragReturn.ts).
 */
import { type CardId, selectNode } from "@/core";
import { historyPosition, type HistoryPosition } from "@/core/browser/history";
import {
  CARD_MIME,
  crumbSprings,
  type DragEndLike,
  type DragLike,
  type DragProps,
  SPRING_MS,
  type SourceProps,
} from "./cardDrag";
import { dragPreview } from "./classes";
import { type Controller, createController, type ShellContext } from "./controller";
import { dragSource } from "./controls";
import { returnFromSprings, snapBack, type SpringHop, type ZoomTo } from "./dragReturn";
import {
  type DropAxis,
  type DropPlan,
  type DropTarget,
  type DropZone,
  dropAllowed,
  dropLine,
  dropPlan,
  dropRing,
  dropZone,
  type NestTarget,
  selectionPlan,
} from "./drop";
import { measureLine, type ReorderLine, sameLine } from "./reorderLine";

/** What a drag shows right now. */
export interface DragSnapshot {
  /** The card dragged from this window (its tile shows at 30% opacity), or null. */
  readonly source: CardId | null;
  /**
   * The card a drop would nest into right now (or the trash it would move the card to), or null.
   */
  readonly nest: NestTarget | null;
  /**
   * The reorder line a drop would land at right now (spec 03-views §4, decision 210), or null: set
   * only while the pointer is over a tile's edge zone and the drop is allowed. One at a time.
   */
  readonly line: ReorderLine | null;
}

/** No drag. */
const IDLE: DragSnapshot = { source: null, nest: null, line: null };

/**
 * What the drop target of card `id` shows of `drag` (spec 03-views §4, DS §3.11): the `accent`
 * ring while a drop would nest into it (`nest`), the destructive highlight while it would move the
 * card to the trash `id` (`trash`), nothing otherwise.
 */
export function dropMark(drag: DragSnapshot, id: CardId): "nest" | "trash" | null {
  const target = drag.nest;
  if (target?.id !== id) return null;
  return target.trash === true ? "trash" : "nest";
}

export interface DragController extends Controller<DragSnapshot> {
  /**
   * Whether the tile of `id` is a source (shell-common/controls `dragSource`: it may move or copy).
   */
  readonly canDrag: (id: CardId) => boolean;
  /** For a tile of `id` that `canDrag`. */
  readonly sourceProps: (id: CardId) => SourceProps;
  /**
   * For a thumbnail, icon tile or row of `id`: reorder at its edges, nest in its middle; its edge
   * zones split along `axis` (default `x`: left and right quarters; `y` for rows: top and bottom).
   */
  readonly tileProps: (id: CardId, axis?: DropAxis) => DragProps;
  /**
   * For a crumb of `id`, the stage's body (`id` = the focused card) or the dock's body (`id` = the
   * docked card): append into it; the trash's stage or dock body moves the card to the trash.
   */
  readonly intoProps: (id: CardId, target: Exclude<DropTarget, "tile">) => DragProps;
  /**
   * For a crumb of `id` while `focusId` is on the stage: `intoProps(id, "crumb")`, and when the
   * crumb springs (`crumbSprings`) a card drag resting on it for `SPRING_MS` calls `open(id)`, the
   * shell's zoom (decision 192), whether or not a drop there would be allowed. Leaving the crumb,
   * a drop and the drag's end (Escape included) cancel the wait.
   */
  readonly crumbProps: (id: CardId, focusId: CardId | undefined, open: ZoomTo) => DragProps;
}

function zoneOf(e: DragLike, axis: DropAxis): DropZone {
  const box = e.currentTarget;
  if (!(box instanceof Element)) return "nest";
  const rect = box.getBoundingClientRect();
  return axis === "x"
    ? dropZone(e.clientX, rect.left, rect.width)
    : dropZone(e.clientY, rect.top, rect.height);
}

/**
 * Gives the dragged tile the drag-preview styling (spec 03-views §4, DS §3.3) for the browser's
 * snapshot, taken when `dragstart` returns; returns the function that takes it off again, a frame
 * later, when the source fades to `--chlorofil-drag-source-opacity` (decision 191). Only the
 * classes it added are removed.
 */
function preview(tile: HTMLElement): () => void {
  const added = dragPreview.split(" ").filter((c) => !tile.classList.contains(c));
  tile.classList.add(...added);
  return () => {
    tile.classList.remove(...added);
    added.length = 0;
  };
}

/**
 * One drag from this window: its card and tile, where on it the pointer took it, and the pointer's
 * last viewport position seen during the drag (`drag` and `dragover`; `dragend`'s own is not
 * reliable across platforms), unknown until one arrives; the stage card and history position it
 * started at, the spring zooms it made (`hops`, each recorded when its focus change lands;
 * `pending` the one on its way) and the last spring crumb's zoom.
 */
interface Session {
  readonly id: CardId;
  readonly origin: CardId;
  readonly start: HistoryPosition;
  readonly hops: SpringHop[];
  pending: CardId | null;
  zoom: ZoomTo | null;
  readonly tile: HTMLElement | null;
  readonly grabX: number;
  readonly grabY: number;
  at: { x: number; y: number } | null;
  readonly stop: () => void;
}

/** Follows the pointer of `session`'s drag on `win`; returns the stop. */
function followPointer(win: Window, session: () => Session | null): () => void {
  const seen = (e: Event) => {
    const now = session();
    if (!now || !(e instanceof DragEvent) || (e.clientX === 0 && e.clientY === 0)) return;
    now.at = { x: e.clientX, y: e.clientY };
  };
  win.addEventListener("drag", seen, true);
  win.addEventListener("dragover", seen, true);
  return () => {
    win.removeEventListener("drag", seen, true);
    win.removeEventListener("dragover", seen, true);
  };
}

/**
 * The drag controller of one shell. The dragged card is known synchronously from `dragstart`; the
 * snapshot's `source` (which fades the tile) follows a frame later, so the drag image is taken from
 * the tile in its drag-preview styling (`preview`), unfaded, and the dragged element does not
 * change while the browser starts the drag. A spring zoom (decision 192) can take the source tile
 * out of the page mid-drag: Chromium keeps the drag going but fires `dragend` only on the detached
 * tile, past any delegated or removed listener, so `dragstart` also puts a one-off `dragend`
 * listener of its own on the tile (a fresh function, not `onDragEnd`: a shell that listens with
 * `onDragEnd` removes that listener with the tile, and the same function is never added twice). One
 * crumb waits to spring at a time; a `dragover` anywhere outside it cancels the wait. A drag ending
 * without a drop (a `dragend` with `dropEffect` "none", or a drop no call accepts) snaps back
 * (`snapBack`, decision 193), after a spring zoom first returning to its origin stage
 * (`returnFromSprings`, decision 194): `source`, the tile's fade, stays until the copy lands; a
 * drop, and a cancel with nothing to play, end it at once. A new drag ends a return or snap-back at
 * once. The drag needs nothing attached between drags; the stop ends a drag, a return or a
 * snap-back under way at once, without a drop.
 */
export function createDragController(
  shell: Pick<ShellContext, "store" | "registry">,
): DragController {
  const { store, registry } = shell;
  let stopAll: () => void = () => undefined;
  const { controller, state } = createController<DragSnapshot>(IDLE, () => () => stopAll());
  const source = {
    get: () => state.get().source,
    set: (next: CardId | null) =>
      state.update((now) => (now.source === next ? now : { ...now, source: next })),
  };
  const nest = {
    get: () => state.get().nest,
    set: (next: NestTarget | null) =>
      state.update((now) => (now.nest === next ? now : { ...now, nest: next })),
  };
  const line = {
    get: () => state.get().line,
    set: (next: ReorderLine | null) =>
      state.update((now) => (now.line === next ? now : { ...now, line: next })),
  };
  let dragging: CardId | null = null;
  let session: Session | null = null;
  let returning: (() => void) | null = null;
  let styled = 0;
  let unstyle = (): void => undefined;
  let spring: { id: CardId; el: Element; timer: ReturnType<typeof setTimeout> } | null = null;
  const away = (e: Event) => {
    if (spring && !e.composedPath().includes(spring.el)) unspring();
  };
  const unspring = () => {
    if (!spring) return;
    clearTimeout(spring.timer);
    spring.el.ownerDocument.removeEventListener("dragover", away, true);
    spring = null;
  };
  const arm = (id: CardId, e: DragLike, open: ZoomTo) => {
    const el = e.currentTarget;
    if (!(el instanceof Element)) return;
    if (spring?.id === id) {
      spring.el = el;
      return;
    }
    unspring();
    const timer = setTimeout(() => {
      unspring();
      if (session) {
        session.pending = id;
        session.zoom = open;
      }
      open(id);
    }, SPRING_MS);
    spring = { id, el, timer };
    el.ownerDocument.addEventListener("dragover", away, true);
  };
  const end = (cancelled: boolean) => {
    const was = session;
    session = null;
    was?.stop();
    dragging = null;
    unspring();
    cancelAnimationFrame(styled);
    unstyle();
    nest.set(null);
    line.set(null);
    if (!was) return;
    const from = was.at && { x: was.at.x - was.grabX, y: was.at.y - was.grabY };
    if (cancelled && was.tile && was.zoom && was.hops.length > 0) {
      const { origin, start, hops, zoom, tile, id } = was;
      returning = returnFromSprings(
        { store, registry, origin, start, hops, zoom, cardId: id, tile, from },
        () => {
          returning = null;
          source.set(null);
        },
      );
      return;
    }
    if (cancelled && was.tile && from && source.get() !== null) {
      const land = () => {
        returning = null;
        source.set(null);
      };
      const stop = snapBack(was.tile, from.x, from.y, land);
      if (stop) {
        returning = stop;
        return;
      }
    }
    source.set(null);
  };
  const endOn = (e?: DragEndLike) => end(e?.dataTransfer?.dropEffect === "none");
  const tree = () => store.getState().tree;

  /** The dragged card, if this drag started here and carries a card (other windows: none). */
  const dragged = (e: DragLike): CardId | undefined => {
    const id = dragging;
    if (id === null || !e.dataTransfer?.types.includes(CARD_MIME)) return undefined;
    return selectNode(tree(), id) ? id : undefined;
  };

  const allowed = (plan: DropPlan | undefined): plan is DropPlan => dropAllowed(registry, plan);

  /**
   * Drag-enter, drag-over and drop handlers: `plan` for the dragged card, `ring` when it nests,
   * `lineFor` the reorder line when it lands beside a tile. Enter and over both accept
   * (`preventDefault`) wherever the drop would be allowed, on the element and every child the
   * pointer crosses, so the browser keeps it as the drop target. A leave without a related target
   * (Chrome sends none while crossing children) keeps the ring and line; the next target's
   * drag-over or the drag's end clears them.
   */
  const handlers = (
    planFor: (cardId: CardId, e: DragLike) => DropPlan | undefined,
    ringFor: (e: DragLike) => NestTarget | undefined,
    lineFor: (e: DragLike) => ReorderLine | undefined = () => undefined,
  ): DragProps => {
    const planOf = (cardId: CardId, e: DragLike) =>
      selectionPlan(planFor(cardId, e), store.getState().ui.selection, cardId);
    const accept = (e: DragLike) => {
      e.stopPropagation();
      const cardId = dragged(e);
      const plan = cardId === undefined ? undefined : planOf(cardId, e);
      if (!allowed(plan)) {
        if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
        nest.set(null);
        line.set(null);
        return;
      }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = e.altKey ? "copy" : "move";
      const ring = ringFor(e);
      const now = nest.get();
      if (now?.id !== ring?.id || now?.trash !== ring?.trash) nest.set(ring ?? null);
      const next = lineFor(e) ?? null;
      if (!sameLine(line.get(), next)) line.set(next);
    };
    return {
      onDragEnter: accept,
      onDragOver: accept,
      onDragLeave: (e) => {
        const next = e.relatedTarget;
        const box = e.currentTarget;
        if (!(next instanceof Node) || (box instanceof Node && box.contains(next))) return;
        nest.set(null);
        line.set(null);
      },
      onDrop: (e) => {
        e.stopPropagation();
        e.preventDefault();
        const cardId = dragged(e);
        const plan = cardId === undefined ? undefined : planOf(cardId, e);
        const ok = allowed(plan);
        end(!ok);
        if (ok) void registry.callTool(plan.tool, plan.args, "ui");
      },
    };
  };

  const intoProps = (id: CardId, target: Exclude<DropTarget, "tile">): DragProps =>
    handlers(
      (cardId, e) => dropPlan(tree(), cardId, id, target, "nest", e.altKey),
      () => dropRing(tree(), id, target, "nest"),
    );

  stopAll = () => {
    const back = returning;
    returning = null;
    back?.();
    end(false);
    state.set(IDLE);
  };

  return {
    ...controller,
    canDrag: (id) => dragSource(registry, store.getState(), id),
    sourceProps: (id) => ({
      onDragStart: (e) => {
        e.stopPropagation();
        e.dataTransfer?.setData(CARD_MIME, id);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = "copyMove";
        returning?.();
        session?.stop();
        dragging = id;
        cancelAnimationFrame(styled);
        unstyle();
        const tile = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
        const box = tile?.getBoundingClientRect();
        const grab = (at: number, from: number, size: number) =>
          Math.min(Math.max(at - from, 0), size);
        const win = tile?.ownerDocument.defaultView;
        const unfollow = win ? followPointer(win, () => session) : () => undefined;
        const unwatch = store.subscribe((state) => {
          const now = session;
          if (!now?.pending || state.ui.focusId !== now.pending) return;
          now.hops.push({ id: now.pending, at: historyPosition() });
          now.pending = null;
        });
        session = {
          id,
          origin: store.getState().ui.focusId,
          start: historyPosition(),
          hops: [],
          pending: null,
          zoom: null,
          tile,
          grabX: box ? grab(e.clientX, box.left, box.width) : 0,
          grabY: box ? grab(e.clientY, box.top, box.height) : 0,
          at: null,
          stop: () => {
            unfollow();
            unwatch();
          },
        };
        if (tile) {
          unstyle = preview(tile);
          tile.addEventListener("dragend", (ev) => endOn(ev), { once: true });
        }
        styled = requestAnimationFrame(() => {
          unstyle();
          source.set(dragging);
        });
      },
      onDragEnd: endOn,
    }),
    tileProps: (id, axis = "x") =>
      handlers(
        (cardId, e) => dropPlan(tree(), cardId, id, "tile", zoneOf(e, axis), e.altKey),
        (e) => dropRing(tree(), id, "tile", zoneOf(e, axis)),
        (e) => {
          const side = dropLine(tree(), id, "tile", zoneOf(e, axis));
          const el = e.currentTarget;
          return side && el instanceof Element ? measureLine(el, id, side, axis) : undefined;
        },
      ),
    intoProps,
    crumbProps: (id, focusId, open) => {
      const base = intoProps(id, "crumb");
      if (!crumbSprings(id, focusId)) return base;
      const rest = (e: DragLike) => {
        if (dragged(e) !== undefined) arm(id, e, open);
      };
      return {
        onDragEnter: (e) => {
          rest(e);
          base.onDragEnter(e);
        },
        onDragOver: (e) => {
          rest(e);
          base.onDragOver(e);
        },
        onDragLeave: (e) => {
          base.onDragLeave(e);
          const next = e.relatedTarget;
          const box = e.currentTarget;
          if (spring?.id !== id || !(next instanceof Node)) return;
          if (!(box instanceof Node && box.contains(next))) unspring();
        },
        onDrop: base.onDrop,
      };
    },
  };
}
