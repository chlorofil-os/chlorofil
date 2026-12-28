/** A layout's DOM events (spec 03-views §3.2, §3.3): selection, rows and the drop targets. */
import {
  type CardId,
  type CardLayoutOptions,
  type JsonValue,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { CARD_MIME, carriedCard, whenDragEnds } from "./cardDrag";
import { type Controller, createController, type ShellContext } from "./controller";
import { dropAllowed, dropCall, runLayoutCall } from "./layouts";
import type { SelectionController } from "./selectionController";

/** The selection of a layout's items, over its page events. */
export interface SelectionEvents {
  readonly setActive: (id: CardId) => void;
  /** Ctrl/Cmd-click toggles, Shift-click extends; a plain click is the caller's. True = handled. */
  readonly onItemClick: (event: MouseEvent, id: CardId) => boolean;
  /**
   * ↑/↓ move the tab stop, Shift+↑/↓ extend the selection, Space toggles, Escape clears a
   * selection; `open` runs on Enter. True = handled.
   */
  readonly onItemKey: (event: KeyboardEvent, id: CardId, open: () => void) => boolean;
}

const claim = (event: Event) => {
  event.preventDefault();
  event.stopPropagation();
};

/** The events of `controller` over the layout's items `ordered` in display order. */
export function selectionEvents(
  controller: SelectionController,
  ordered: () => readonly CardId[],
): SelectionEvents {
  return {
    setActive: controller.setActive,
    onItemClick: (event, id) => {
      if (!controller.press(ordered(), id, event)) return false;
      claim(event);
      return true;
    },
    onItemKey: (event, id, open) => {
      const { target, currentTarget } = event;
      if (target !== currentTarget) return false;
      const outcome = controller.key(ordered(), id, event);
      if (outcome?.kind === "open") open();
      if (outcome?.kind === "focus" && currentTarget instanceof Element) {
        currentTarget
          .closest("[data-layout]")
          ?.querySelector<HTMLElement>(`[data-layout-item="${CSS.escape(outcome.id)}"]`)
          ?.focus();
      }
      return outcome !== undefined;
    },
  };
}

/** A selectable row's own events; `keydown` runs after the card menu's. */
interface RowEvents {
  readonly focus: (event: FocusEvent) => void;
  readonly keydown: (event: KeyboardEvent) => void;
}

/** The tab stop on focus and the selection's keys of the row of card `id()` (Enter: `open`). */
export function selectableRow(
  selection: SelectionEvents,
  id: () => CardId,
  open: () => void,
): RowEvents {
  return {
    focus: (event) => {
      if (event.target === event.currentTarget) selection.setActive(id());
    },
    keydown: (event) => {
      if (!event.defaultPrevented && selection.onItemKey(event, id(), open)) claim(event);
    },
  };
}

/** One drop target's handlers: `dragover` and `drop` for the capture phase. */
interface DropTarget {
  readonly dragover: (event: DragEvent) => void;
  readonly dragleave: (event: DragEvent) => void;
  readonly drop: (event: DragEvent) => void;
}

/** The drop targets of a board or a calendar; the snapshot is the key of the lit one. */
export interface LayoutDropController extends Controller<string | null> {
  /** A drag starts on item `id` (a calendar item). */
  readonly dragstart: (event: DragEvent, id: CardId) => void;
  /** A drag starts inside the layout: the item under it is the dragged card (a board's tile). */
  readonly capture: (event: DragEvent) => void;
  /** The target of lane or day `key`, whose drop sets `value`. */
  readonly target: (key: string, value: JsonValue) => DropTarget;
  readonly end: () => void;
}

/**
 * The drop targets of a layout with `options` in `state`: a target over which the dragged card may
 * drop (`dropAllowed`, the type's `dropAction` with `{ value }`) is lit; a drop is one registry
 * call (`dropCall`), a refusal posts a notice.
 */
export function createLayoutDrop(
  { registry, config }: Pick<ShellContext, "registry" | "config">,
  state: () => WorkspaceState | undefined,
  options: () => CardLayoutOptions | undefined,
): LayoutDropController {
  const over = createController<string | null>(null);
  let dragged: CardId | null = null;
  const end = () => {
    dragged = null;
    over.state.set(null);
  };
  const drag = (event: DragEvent, id: CardId) => {
    dragged = id;
    whenDragEnds(event, end);
  };
  return {
    ...over.controller,
    dragstart: (event, id) => {
      drag(event, id);
      if (!event.dataTransfer) return;
      event.dataTransfer.setData(CARD_MIME, id);
      event.dataTransfer.effectAllowed = "move";
    },
    capture: (event) => {
      const { target } = event;
      const item = target instanceof Element ? target.closest("[data-layout-item]") : null;
      const id = item?.getAttribute("data-layout-item");
      if (id) drag(event, id);
    },
    target: (key, value) => ({
      dragover: (event) => {
        const id = carriedCard(event, dragged);
        const now = state();
        if (!id || !now) return;
        event.stopPropagation();
        const allowed = dropAllowed(registry, now, id, options(), value);
        if (event.dataTransfer) event.dataTransfer.dropEffect = allowed ? "move" : "none";
        if (!allowed) return;
        event.preventDefault();
        over.state.set(key);
      },
      dragleave: ({ currentTarget: target, relatedTarget: next }) => {
        if (target instanceof Node && next instanceof Node && target.contains(next)) return;
        over.state.update((lit) => (lit === key ? null : lit));
      },
      drop: (event) => {
        const id = carriedCard(event, dragged);
        const now = state();
        end();
        if (!id || !now) return;
        claim(event);
        const node = selectNode(now.tree, id);
        const call = node && dropCall({ id, node }, options(), value);
        if (call) void runLayoutCall(registry, config.strings, call);
      },
    }),
    end,
  };
}
