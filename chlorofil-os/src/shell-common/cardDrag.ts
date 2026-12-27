/**
 * Drag and drop of cards (spec 03-views §4), the DOM side every shell shares: the drag data type,
 * the spring-loading delay of crumbs (decision 192), the shape of the drag events the drag
 * controller's handlers read (a DOM `DragEvent` or a framework's wrapper of one) and `listenDrag`
 * for shells without a framework's event props. The drag session itself, its drop rules and what
 * a shell highlights from it are the drag controller's (shell-common/dragController.ts).
 */
import type { CardId } from "@/core";

export type { ZoomTo } from "./dragReturn";

/** The drag data type carrying the card's UUID (spec 03-views §4). */
export const CARD_MIME = "application/x-chlorofil-card";

/**
 * How long a card drag rests on a spring-loaded crumb before the shell zooms there (decision 192).
 */
export const SPRING_MS = 700;

/**
 * Whether the crumb of `id` is spring-loaded while `focusId` is on the stage (spec 05-shell §2.2,
 * decision 192): ancestor and forward-trail crumbs are, the current card's crumb is not.
 */
export function crumbSprings(id: CardId, focusId: CardId | undefined): boolean {
  return id !== focusId;
}

/**
 * What the handlers read of a drag event: a DOM `DragEvent` and a framework's wrapper of one (the
 * React shell's synthetic event) both fit.
 */
export interface DragLike {
  readonly currentTarget: EventTarget | null;
  readonly relatedTarget: EventTarget | null;
  readonly dataTransfer: DataTransfer | null;
  readonly altKey: boolean;
  readonly clientX: number;
  readonly clientY: number;
  preventDefault(): void;
  stopPropagation(): void;
}

/**
 * The card a drag over a board lane or a calendar day carries (spec 03-views §3.2): its own data,
 * readable on the drop only, until then `dragged`, the card whose drag started in the layout; null
 * for a drag without a card.
 */
export function carriedCard(event: DragEvent, dragged: CardId | null): CardId | null {
  const data = event.dataTransfer;
  if (!data?.types.includes(CARD_MIME)) return null;
  return data.getData(CARD_MIME) || dragged;
}

/**
 * Runs `end` once the drag that `event` (its `dragstart`) starts is over, listening on the source
 * itself: a source that left the page mid-drag gets its `dragend` alone, no ancestor hears it, and
 * a prevented `dragstart` has none.
 */
export function whenDragEnds(event: DragEvent, end: () => void): void {
  event.target?.addEventListener("dragend", end, { once: true });
  setTimeout(() => {
    if (event.defaultPrevented) end();
  });
}

/** Drag handlers for one element. */
export interface DragProps {
  readonly onDragEnter: (e: DragLike) => void;
  readonly onDragOver: (e: DragLike) => void;
  readonly onDragLeave: (e: DragLike) => void;
  readonly onDrop: (e: DragLike) => void;
}

/** What `onDragEnd` reads of a `dragend`: its `dropEffect` ("none" = no drop). */
export interface DragEndLike {
  readonly dataTransfer: DataTransfer | null;
}

export interface SourceProps {
  readonly onDragStart: (e: DragLike) => void;
  /**
   * The drag's end. A `dragend` whose `dropEffect` is "none" (Escape, or released where no target
   * accepts it) cancels the drag: its tile snaps back (decision 193); without an event it just
   * ends.
   */
  readonly onDragEnd: (e?: DragEndLike) => void;
}

/** The events of `DragProps` and `SourceProps`, by DOM event name. */
const EVENT_NAMES = {
  onDragEnter: "dragenter",
  onDragOver: "dragover",
  onDragLeave: "dragleave",
  onDrop: "drop",
  onDragStart: "dragstart",
  onDragEnd: "dragend",
} as const;

/**
 * Adds `props` (drag or source handlers) to `el` as DOM listeners; returns the function that
 * removes them. For shells without a framework's event props.
 */
export function listenDrag(el: HTMLElement, props: Partial<DragProps & SourceProps>): () => void {
  const added: [string, (e: Event) => void][] = [];
  for (const [key, name] of Object.entries(EVENT_NAMES)) {
    const handler = props[key as keyof typeof EVENT_NAMES];
    if (!handler) continue;
    const listener = (e: Event) => {
      if (e instanceof DragEvent) handler(e);
    };
    el.addEventListener(name, listener);
    added.push([name, listener]);
  }
  return () => {
    for (const [name, listener] of added) el.removeEventListener(name, listener);
  };
}
