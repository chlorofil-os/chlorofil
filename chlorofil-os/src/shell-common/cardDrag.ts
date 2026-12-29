/**
 * The DOM side of card drag and drop every shell shares (spec 03-views §4). The drag session and
 * its drop rules are in dragController.ts.
 */
import type { CardId } from "@/core";

export type { ZoomTo } from "./dragReturn";

/** The drag data type carrying the card's UUID. */
export const CARD_MIME = "application/x-chlorofil-card";

/** How long a card drag rests on a spring-loaded crumb before the shell zooms there. */
export const SPRING_MS = 700;

/**
 * Whether the crumb of `id` is spring-loaded while `focusId` is on the stage: all but the current
 * card's.
 */
export function crumbSprings(id: CardId, focusId: CardId | undefined): boolean {
  return id !== focusId;
}

/**
 * What the handlers read of a drag event: a DOM `DragEvent` and the React shell's synthetic event
 * both fit.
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
 * The card a drag over a board lane or a calendar day carries: its own data, readable on the drop
 * only, until then `dragged`, the card whose drag started in the layout; null for a drag without a
 * card.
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

export interface DragProps {
  readonly onDragEnter: (e: DragLike) => void;
  readonly onDragOver: (e: DragLike) => void;
  readonly onDragLeave: (e: DragLike) => void;
  readonly onDrop: (e: DragLike) => void;
}

export interface DragEndLike {
  readonly dataTransfer: DataTransfer | null;
}

export interface SourceProps {
  readonly onDragStart: (e: DragLike) => void;
  /**
   * A `dragend` whose `dropEffect` is "none" (Escape, or released where no target accepts it)
   * cancels the drag: its tile snaps back. Without an event it just ends.
   */
  readonly onDragEnd: (e?: DragEndLike) => void;
}

const EVENT_NAMES = {
  onDragEnter: "dragenter",
  onDragOver: "dragover",
  onDragLeave: "dragleave",
  onDrop: "drop",
  onDragStart: "dragstart",
  onDragEnd: "dragend",
} as const;

/**
 * Adds `props` to `el` as DOM listeners, for shells without a framework's event props; returns the
 * function that removes them.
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
