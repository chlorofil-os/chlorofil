/**
 * Drag and drop in the Svelte shell (spec 03-views §4, plan decisions 94, 95, 192–194, 210), for
 * `CardThumbnail.svelte`, `DockedTile.svelte`, `CardIconCell.svelte`, `PreviewRow.svelte`,
 * `Stage.svelte`, `DockedCard.svelte`, `Breadcrumb.svelte` and `ReorderLine.svelte`: the drag
 * controller's handlers (shell-common dragController.ts) as Svelte event attributes to spread on
 * an element, and what an element highlights from its snapshot. The session, the drop rules, the
 * reorder line's place and the snap-back are the controller's.
 */
import { type CardId, selectDockSlot } from "@/core";
import { controllerState } from "@/bindings/svelte";
import type { DragProps, SourceProps } from "@/shell-common/cardDrag";
import { dropMark } from "@/shell-common/dragController";
import type { DropAxis, DropTarget } from "@/shell-common/drop";
import { cardTypesCurrent, type Current, workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** Event attributes to spread on an element (`ondragenter`, `onpointerdowncapture`, …). */
export type Listeners = Record<string, (event: never) => void>;

/** The Svelte event attribute of each drag handler. */
const LISTENER_KEYS = {
  onDragEnter: "ondragenter",
  onDragOver: "ondragover",
  onDragLeave: "ondragleave",
  onDrop: "ondrop",
  onDragStart: "ondragstart",
  onDragEnd: "ondragend",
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
  shell: SvelteShell,
  id: () => CardId | undefined,
): Current<"nest" | "trash" | null> {
  const drag = controllerState(shell.drag);
  const mark = $derived.by(() => {
    const card = id();
    return card === undefined ? null : dropMark(drag.current, card);
  });
  return {
    get current() {
      return mark;
    },
  };
}

/** A crumb, the stage body or the dock body of `id`: appends into it (`intoProps`). */
export function intoListeners(
  shell: SvelteShell,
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
  shell: SvelteShell,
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
  shell: SvelteShell,
  id: () => CardId,
  { axis = "x", source = true }: { axis?: DropAxis; source?: boolean } = {},
): TileDrag {
  const { drag } = shell;
  const revision = cardTypesCurrent();
  const state = workspaceCurrent(shell.context.store, (now) => now);
  const docked = $derived(selectDockSlot(state.current, id()) !== undefined);
  const movable = $derived.by(() => {
    void revision.current;
    void state.current;
    return source && !docked && drag.canDrag(id());
  });
  const movableNow = () => movable;
  const dragged = controllerState(drag, (now) => now.source);
  const mark = useDropMark(shell, id);
  let pressOnNoDrag = false;
  const listeners = $derived.by((): Listeners => {
    const card = id();
    const target = dragListeners(drag.tileProps(card, axis));
    if (docked && source) {
      return {
        ...target,
        ondragstart: (event: DragEvent) => {
          event.stopPropagation();
          event.preventDefault();
        },
      };
    }
    if (!movable) return target;
    const handlers = drag.sourceProps(card);
    return {
      ...target,
      onpointerdowncapture: (event: PointerEvent) => {
        const at = event.composedPath()[0];
        pressOnNoDrag = at instanceof Element && at.closest("input, [data-no-drag]") !== null;
      },
      ondragstart: (event: DragEvent) => {
        if (pressOnNoDrag || !movableNow()) {
          event.preventDefault();
          return;
        }
        handlers.onDragStart(event);
      },
      ondragend: (event: DragEvent) => handlers.onDragEnd(event),
    };
  });
  return {
    get movable() {
      return movable;
    },
    get dragging() {
      return dragged.current === id();
    },
    get nesting() {
      return mark.current === "nest";
    },
    get trashing() {
      return mark.current === "trash";
    },
    get listeners() {
      return listeners;
    },
  };
}
