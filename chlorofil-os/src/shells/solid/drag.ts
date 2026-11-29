/**
 * Drag and drop in the Solid shell (spec 03-views §4, plan decisions 94, 95, 192–194, 210), for
 * `CardThumbnail.tsx`, `DockedTile.tsx`, `CardIconCell.tsx`, `PreviewRow.tsx`, `Stage.tsx`,
 * `DockedCard.tsx`, `Breadcrumb.tsx` and `ReorderLine.tsx`: the drag controller's handlers
 * (shell-common dragController.ts) as Solid event attributes to spread on an element, and what an
 * element highlights from its snapshot. The session, the drop rules, the reorder line's place and
 * the snap-back are the controller's.
 */
import { type Accessor, createMemo } from "solid-js";
import { type CardId, selectDockSlot } from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/solid";
import type { DragProps, SourceProps } from "@/shell-common/cardDrag";
import { dropMark } from "@/shell-common/dragController";
import type { DropAxis, DropTarget } from "@/shell-common/drop";
import { cardTypesAccessor } from "./reactive";
import type { SolidShell } from "./shell";

/** Event attributes to spread on an element (`on:dragenter`, `oncapture:pointerdown`, …). */
export type Listeners = Record<string, (event: never) => void>;

/** The Solid event attribute of each drag handler. */
const LISTENER_KEYS = {
  onDragEnter: "on:dragenter",
  onDragOver: "on:dragover",
  onDragLeave: "on:dragleave",
  onDrop: "on:drop",
  onDragStart: "on:dragstart",
  onDragEnd: "on:dragend",
} as const;

/** Drag or source handlers (`DragProps`, `SourceProps`) as event attributes. */
export function dragListeners(props: Partial<DragProps & SourceProps>): Listeners {
  const out: Record<string, (event: DragEvent) => void> = {};
  for (const [key, name] of Object.entries(LISTENER_KEYS)) {
    const handler = props[key as keyof typeof LISTENER_KEYS];
    if (handler) out[name] = (event: DragEvent) => handler(event);
  }
  return out;
}

/** What a drop target of `id` shows (`dropMark`): `nest`, `trash` or null. */
export function useDropMark(
  shell: SolidShell,
  id: () => CardId | undefined,
): Accessor<"nest" | "trash" | null> {
  const drag = useControllerSelect(shell.drag, (now) => now);
  return createMemo(() => {
    const card = id();
    return card === undefined ? null : dropMark(drag(), card);
  });
}

/** A crumb, the stage body or the dock body of `id`: appends into it (`intoProps`). */
export function intoListeners(
  shell: SolidShell,
  id: CardId,
  target: Exclude<DropTarget, "tile">,
): Listeners {
  return dragListeners(shell.drag.intoProps(id, target));
}

/**
 * The crumb of `id` while `focusId` is on the stage: appends into it and, unless it is the
 * stage's card, springs to it after a rest (decision 192) through the shell's zoom.
 */
export function crumbListeners(
  shell: SolidShell,
  id: CardId,
  focusId: CardId | undefined,
): Listeners {
  return dragListeners(shell.drag.crumbProps(id, focusId, shell.actions.navigate));
}

/** A tile's drag wiring and state. */
export interface TileDrag {
  /** Whether it is a drag source now (`draggable`). */
  readonly movable: boolean;
  /** Whether it is the card being dragged (`data-dragging`). */
  readonly dragging: boolean;
  /** Whether a drop would nest into it. */
  readonly nesting: boolean;
  /** Whether a drop would move the dragged card to it, the trash. */
  readonly trashing: boolean;
  /** Its source and target listeners: a drop target always, a source while `movable`. */
  readonly listeners: Listeners;
}

/**
 * Card `id`'s thumbnail, icon cell or placeholder tile (spec 03-views §4): a drop target whose
 * edges along `axis` reorder and whose middle nests, and with `source` a drag source while
 * `checkCall` lets the card move or copy (re-read on every store change and type registration). A
 * press that begins on the title box or an input (`input, [data-no-drag]`) never starts a drag.
 * The docked card's tile is a target only: a drag started on it is stopped, so it drags no
 * enclosing tile either.
 */
export function useTileDrag(
  shell: SolidShell,
  id: () => CardId,
  { axis = "x", source = true }: { axis?: DropAxis; source?: boolean } = {},
): TileDrag {
  const { drag } = shell;
  const revision = cardTypesAccessor();
  const state = useWorkspace(shell.context.store, (now) => now);
  const docked = createMemo(() => selectDockSlot(state(), id()) !== undefined);
  const movable = createMemo(() => {
    revision();
    state();
    return source && !docked() && drag.canDrag(id());
  });
  const dragged = useControllerSelect(drag, (now) => now.source);
  const mark = useDropMark(shell, id);
  let pressOnNoDrag = false;
  const listeners = createMemo((): Listeners => {
    const card = id();
    const target = dragListeners(drag.tileProps(card, axis));
    if (docked() && source) {
      return {
        ...target,
        "on:dragstart": (event: DragEvent) => {
          event.stopPropagation();
          event.preventDefault();
        },
      };
    }
    if (!movable()) return target;
    const handlers = drag.sourceProps(card);
    return {
      ...target,
      "oncapture:pointerdown": (event: PointerEvent) => {
        const at = event.composedPath()[0];
        pressOnNoDrag = at instanceof Element && at.closest("input, [data-no-drag]") !== null;
      },
      "on:dragstart": (event: DragEvent) => {
        if (pressOnNoDrag || !movable()) {
          event.preventDefault();
          return;
        }
        handlers.onDragStart(event);
      },
      "on:dragend": (event: DragEvent) => handlers.onDragEnd(event),
    };
  });
  return {
    get movable() {
      return movable();
    },
    get dragging() {
      return dragged() === id();
    },
    get nesting() {
      return mark() === "nest";
    },
    get trashing() {
      return mark() === "trash";
    },
    get listeners() {
      return listeners();
    },
  };
}
