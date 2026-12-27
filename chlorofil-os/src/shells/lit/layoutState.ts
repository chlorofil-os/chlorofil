/**
 * The Lit shell's layout state (spec 03-views §3.2, §3.3, decision 157), for
 * `<chlorofil-lit-layout>` and its layout bodies, as the Solid shell's layouts.ts:
 * `LayoutSelection`, selection over a layout's items on the selection controller (started with its
 * host) with its key outcomes carried out on the layout's DOM; `rowHandlers`, a selectable row's
 * focus and keys (Enter opens), after the card menu's keys (toolbar.ts `cardMenuTriggers` on the
 * same row); and `LayoutDrop`, the drop targets of a board's lanes and a calendar's days: a target
 * over which the dragged card may drop (`dropAllowed`, the type's `dropAction` with `{ value }`) is
 * `data-drop="true"`, a drop is one registry call (`dropCall`), a refusal posts a notice. The rules
 * are shell-common's.
 */
import type { ReactiveControllerHost } from "lit";
import {
  type CardId,
  type CardLayoutOptions,
  type JsonValue,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { ControllerStart, ControllerState } from "@/bindings/lit";
import { CARD_MIME, carriedCard, whenDragEnds } from "@/shell-common/cardDrag";
import {
  dropAllowed,
  dropCall,
  nextTableSort,
  runLayoutCall,
  type TableSort,
} from "@/shell-common/layouts";
import {
  createSelectionController,
  type SelectionController,
  type SelectionSnapshot,
  selectionView,
} from "@/shell-common/selectionController";
import type { LitShell } from "./shell";

/** The DOM element of item `id` in the layout `root`. */
function itemElement(root: Element | null, id: CardId): HTMLElement | null {
  return root?.querySelector<HTMLElement>(`[data-layout-item="${CSS.escape(id)}"]`) ?? null;
}

/** Selection in a layout over its items in display order (`ordered`, read at each use). */
export class LayoutSelection {
  private readonly controller: SelectionController;
  private readonly snapshot: ControllerState<SelectionSnapshot>;
  private readonly host: ReactiveControllerHost;
  ordered: readonly CardId[] = [];
  /** The layout's table sort, which `ordered` follows. */
  sort: TableSort | null = null;

  constructor(host: ReactiveControllerHost, shell: LitShell) {
    this.host = host;
    this.controller = createSelectionController(shell.context);
    new ControllerStart(host, this.controller);
    this.snapshot = new ControllerState(host, this.controller);
  }

  /** The selected items and the one holding the roving tab stop. */
  view(): { readonly selected: readonly CardId[]; readonly active: CardId | undefined } {
    return selectionView(this.snapshot.value, this.ordered);
  }

  /** A press on the table header of column `key`; the host draws the new order. */
  readonly cycleSort = (key: string) => {
    this.sort = nextTableSort(this.sort, key);
    this.host.requestUpdate();
  };

  readonly setActive = (id: CardId) => {
    this.controller.setActive(id);
  };

  /** Ctrl/Cmd-click toggles, Shift-click extends; a plain click is the caller's. True = handled. */
  onItemClick(event: MouseEvent, id: CardId): boolean {
    if (!this.controller.press(this.ordered, id, event)) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  /** ↑/↓, Shift+↑/↓, Space, Escape; `open` on Enter. True = handled. */
  onItemKey(event: KeyboardEvent, id: CardId, open: () => void): boolean {
    if (event.target !== event.currentTarget) return false;
    const outcome = this.controller.key(this.ordered, id, event);
    if (outcome?.kind === "focus") {
      const item = event.currentTarget instanceof Element ? event.currentTarget : null;
      itemElement(item?.closest("[data-layout]") ?? null, outcome.id)?.focus();
    } else if (outcome?.kind === "open") {
      open();
    }
    return outcome !== undefined;
  }
}

/** A selectable row's focus and key handlers. */
export function rowHandlers(
  selection: LayoutSelection,
  id: CardId,
  open: () => void,
): {
  readonly focus: (event: FocusEvent) => void;
  readonly keydown: (event: KeyboardEvent) => void;
} {
  return {
    focus: (event) => {
      if (event.target === event.currentTarget) selection.setActive(id);
    },
    keydown: (event) => {
      if (event.defaultPrevented) return;
      if (selection.onItemKey(event, id, open)) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}

/** One drop target's handlers. */
export interface DropTarget {
  readonly over: boolean;
  readonly dragover: { readonly capture: true; readonly handleEvent: (event: DragEvent) => void };
  readonly dragleave: (event: DragEvent) => void;
  readonly drop: { readonly capture: true; readonly handleEvent: (event: DragEvent) => void };
}

/** The drop targets of a board or a calendar; the host updates when the lit target changes. */
export class LayoutDrop {
  private dragged: CardId | null = null;
  private overKey: string | null = null;
  private readonly host: ReactiveControllerHost;
  private readonly shell: LitShell;
  state: WorkspaceState | undefined;
  options: CardLayoutOptions | undefined;

  constructor(host: ReactiveControllerHost, shell: LitShell) {
    this.host = host;
    this.shell = shell;
  }

  private setOver(key: string | null): void {
    if (this.overKey === key) return;
    this.overKey = key;
    this.host.requestUpdate();
  }

  private idOf(event: DragEvent): string | null {
    return carriedCard(event, this.dragged);
  }

  /** A drag starts on item `id` (a calendar item). */
  readonly start = (event: DragEvent, id: CardId) => {
    this.dragged = id;
    whenDragEnds(event, this.end);
    event.dataTransfer?.setData(CARD_MIME, id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  };

  /** A drag starts inside the layout: the item under it is the dragged card (a board's tile). */
  readonly capture = {
    capture: true as const,
    handleEvent: (event: DragEvent) => {
      const item =
        event.target instanceof Element ? event.target.closest("[data-layout-item]") : null;
      const id = item?.getAttribute("data-layout-item");
      if (!id) return;
      this.dragged = id;
      whenDragEnds(event, this.end);
    },
  };

  readonly end = () => {
    this.dragged = null;
    this.setOver(null);
  };

  /** The target of lane or day `key`, whose drop sets `value`. */
  target(key: string, value: JsonValue): DropTarget {
    const { registry, config } = this.shell.context;
    return {
      over: this.overKey === key,
      dragover: {
        capture: true,
        handleEvent: (event) => {
          const id = this.idOf(event);
          const state = this.state;
          if (!id || !state) return;
          event.stopPropagation();
          if (dropAllowed(registry, state, id, this.options, value)) {
            event.preventDefault();
            if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
            this.setOver(key);
          } else if (event.dataTransfer) {
            event.dataTransfer.dropEffect = "none";
          }
        },
      },
      dragleave: (event) => {
        const target = event.currentTarget;
        const next = event.relatedTarget;
        if (!(target instanceof Node && next instanceof Node && target.contains(next))) {
          if (this.overKey === key) this.setOver(null);
        }
      },
      drop: {
        capture: true,
        handleEvent: (event) => {
          const id = this.idOf(event);
          this.dragged = null;
          this.setOver(null);
          const state = this.state;
          if (!id || !state) return;
          event.preventDefault();
          event.stopPropagation();
          const node = selectNode(state.tree, id);
          const call = node && dropCall({ id, node }, this.options, value);
          if (call) void runLayoutCall(registry, config.strings, call);
        },
      },
    };
  }
}
