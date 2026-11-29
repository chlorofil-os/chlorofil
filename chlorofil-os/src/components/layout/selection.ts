import { type KeyboardEvent, type MouseEvent, useMemo } from "react";
import type { CardId } from "@/core";
import {
  useCommandRegistry,
  useControllerSnapshot,
  useControllerStart,
  useWorkspaceStore,
} from "@/bindings/react";
import { createSelectionController, selectionView } from "@/shell-common/selectionController";

/** What a layout's items share for selection and keyboard moves (spec 03-views §3.3). */
export interface LayoutSelection {
  readonly selected: readonly CardId[];
  /** The item holding the roving tab stop. */
  readonly active: CardId | undefined;
  readonly setActive: (id: CardId) => void;
  /** Ctrl/Cmd-click toggles, Shift-click extends; a plain click is the caller's. True = handled. */
  readonly onItemClick: (e: MouseEvent<HTMLElement>, id: CardId) => boolean;
  /**
   * ↑/↓ move the tab stop, Shift+↑/↓ extend the selection, Space toggles, Escape clears a
   * selection; `open` runs on Enter. True = handled.
   */
  readonly onItemKey: (e: KeyboardEvent<HTMLElement>, id: CardId, open: () => void) => boolean;
}

/** The DOM element of item `id` in the layout `root`. */
function itemElement(root: Element | null, id: CardId): HTMLElement | null {
  return root?.querySelector<HTMLElement>(`[data-layout-item="${CSS.escape(id)}"]`) ?? null;
}

/**
 * Selection in a layout (spec 03-views §3.3, decision 157) over its items `ordered` in display
 * order: the selection controller (shell-common/selectionController.ts) rendered, its key outcomes
 * carried out on the layout's DOM.
 */
export function useLayoutSelection(ordered: readonly CardId[]): LayoutSelection {
  const registry = useCommandRegistry();
  const store = useWorkspaceStore();
  const controller = useMemo(
    () => createSelectionController({ store, registry }),
    [store, registry],
  );
  useControllerStart(controller);
  const snapshot = useControllerSnapshot(controller);
  const { selected, active } = useMemo(() => selectionView(snapshot, ordered), [snapshot, ordered]);
  return useMemo<LayoutSelection>(
    () => ({
      selected,
      active,
      setActive: controller.setActive,
      onItemClick: (e, id) => {
        if (!controller.press(ordered, id, e)) return false;
        e.preventDefault();
        e.stopPropagation();
        return true;
      },
      onItemKey: (e, id, open) => {
        if (e.target !== e.currentTarget) return false;
        const outcome = controller.key(ordered, id, e);
        if (outcome?.kind === "focus") {
          itemElement(e.currentTarget.closest("[data-layout]"), outcome.id)?.focus();
        } else if (outcome?.kind === "open") {
          open();
        }
        return outcome !== undefined;
      },
    }),
    [controller, ordered, selected, active],
  );
}
