/**
 * Drag and drop in the Vue shell (spec 03-views §4, plan decisions 94, 95, 192–194, 210), for
 * `CardThumbnail.vue`, `DockedTile.vue`, `CardIconCell.vue`, `Stage.vue`, `DockedCard.vue`,
 * `Breadcrumb.vue` and `ReorderLine.vue`: the drag controller's handlers (shell-common
 * dragController.ts) as Vue listener objects, and what an element highlights from its snapshot.
 * The session, the drop rules, the reorder line's place and the snap-back are the controller's.
 */
import { computed, type ComputedRef } from "vue";
import { type CardId, selectDockSlot } from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/vue";
import type { DragProps, SourceProps } from "@/shell-common/cardDrag";
import { dropMark } from "@/shell-common/dragController";
import type { DropAxis, DropTarget } from "@/shell-common/drop";
import type { VueShell } from "./shell";
import { useCardTypesRevision } from "./tiles";

/** DOM listeners in Vue's `v-bind` form (`onDragenter`, `onPointerdownCapture`, …). */
export type Listeners = Record<string, (event: never) => void>;

/** The Vue listener key of each drag handler (Vue hyphenates the part after `on`). */
const LISTENER_KEYS = {
  onDragEnter: "onDragenter",
  onDragOver: "onDragover",
  onDragLeave: "onDragleave",
  onDrop: "onDrop",
  onDragStart: "onDragstart",
  onDragEnd: "onDragend",
} as const;

/** Drag or source handlers (`DragProps`, `SourceProps`) as listeners for `v-bind`. */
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
  shell: VueShell,
  id: () => CardId | undefined,
): ComputedRef<"nest" | "trash" | null> {
  const drag = useControllerSelect(shell.drag, (now) => now);
  return computed(() => {
    const card = id();
    return card === undefined ? null : dropMark(drag.value, card);
  });
}

/** A crumb, the stage body or the dock body of `id`: appends into it (`intoProps`). */
export function intoListeners(
  shell: VueShell,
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
  shell: VueShell,
  id: CardId,
  focusId: CardId | undefined,
): Listeners {
  return dragListeners(shell.drag.crumbProps(id, focusId, shell.actions.navigate));
}

/** A tile's drag wiring and state. */
export interface TileDrag {
  /** Whether it is a drag source now (`draggable`). */
  readonly movable: ComputedRef<boolean>;
  /** Whether it is the card being dragged (`data-dragging`). */
  readonly dragging: ComputedRef<boolean>;
  /** Whether a drop would nest into it. */
  readonly nesting: ComputedRef<boolean>;
  /** Whether a drop would move the dragged card to it, the trash. */
  readonly trashing: ComputedRef<boolean>;
  /** Its source and target listeners: a drop target always, a source while `movable`. */
  readonly listeners: ComputedRef<Listeners>;
}

/**
 * Card `id`'s thumbnail, icon cell or placeholder tile (spec 03-views §4): a drop target whose
 * edges along `axis` reorder and whose middle nests, and with `source` a drag source while
 * `checkCall` lets the card move or copy (re-read on every store change and type registration). A
 * press that begins on the title box or an input (`input, [data-no-drag]`) never starts a drag. The
 * docked card's tile is a target only: a drag started on it is stopped, so it drags no enclosing
 * tile either.
 */
export function useTileDrag(
  shell: VueShell,
  id: () => CardId,
  { axis = "x", source = true }: { axis?: DropAxis; source?: boolean } = {},
): TileDrag {
  const { drag } = shell;
  const revision = useCardTypesRevision();
  const state = useWorkspace(shell.context.store, (now) => now);
  const docked = computed(() => selectDockSlot(state.value, id()) !== undefined);
  const movable = computed(() => {
    void revision.value;
    void state.value;
    return source && !docked.value && drag.canDrag(id());
  });
  const dragged = useControllerSelect(drag, (now) => now.source);
  const mark = useDropMark(shell, id);
  let pressOnNoDrag = false;
  const listeners = computed<Listeners>(() => {
    const card = id();
    const target = dragListeners(drag.tileProps(card, axis));
    if (docked.value && source) {
      return {
        ...target,
        onDragstart: (event: DragEvent) => {
          event.stopPropagation();
          event.preventDefault();
        },
      };
    }
    if (!movable.value) return target;
    const handlers = drag.sourceProps(card);
    return {
      ...target,
      onPointerdownCapture: (event: PointerEvent) => {
        const at = event.composedPath()[0];
        pressOnNoDrag = at instanceof Element && at.closest("input, [data-no-drag]") !== null;
      },
      onDragstart: (event: DragEvent) => {
        if (pressOnNoDrag || !movable.value) {
          event.preventDefault();
          return;
        }
        handlers.onDragStart(event);
      },
      onDragend: (event: DragEvent) => handlers.onDragEnd(event),
    };
  });
  return {
    movable,
    dragging: computed(() => dragged.value === id()),
    nesting: computed(() => mark.value === "nest"),
    trashing: computed(() => mark.value === "trash"),
    listeners,
  };
}
