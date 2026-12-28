/** Lit bindings for a layout's selection and drop targets (spec 03-views §3.2, §3.3). */
import type { ReactiveControllerHost } from "lit";
import type { CardId, CardLayoutOptions, JsonValue, WorkspaceState } from "@/core";
import { ControllerStart, ControllerState } from "@/bindings/lit";
import {
  createLayoutDrop,
  type LayoutDropController,
  type SelectionEvents,
  selectionEvents,
} from "@/shell-common/layoutEvents";
import { nextTableSort, type TableSort } from "@/shell-common/layouts";
import {
  createSelectionController,
  type SelectionSnapshot,
  selectionView,
} from "@/shell-common/selectionController";
import type { LitShell } from "./shell";

/** Selection in a layout over its items in display order (`ordered`, read at each use). */
export class LayoutSelection {
  readonly events: SelectionEvents;
  private readonly snapshot: ControllerState<SelectionSnapshot>;
  private readonly host: ReactiveControllerHost;
  ordered: readonly CardId[] = [];
  /** The layout's table sort, which `ordered` follows. */
  sort: TableSort | null = null;

  constructor(host: ReactiveControllerHost, shell: LitShell) {
    this.host = host;
    const controller = createSelectionController(shell.context);
    new ControllerStart(host, controller);
    this.snapshot = new ControllerState(host, controller);
    this.events = selectionEvents(controller, () => this.ordered);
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
}

/** A capture-phase listener for a template. */
interface CaptureListener {
  readonly capture: true;
  readonly handleEvent: (event: DragEvent) => void;
}

const capture = (handleEvent: (event: DragEvent) => void): CaptureListener => ({
  capture: true,
  handleEvent,
});

/** One drop target's handlers, and whether it is lit. */
interface DropTarget {
  readonly over: boolean;
  readonly dragover: CaptureListener;
  readonly dragleave: (event: DragEvent) => void;
  readonly drop: CaptureListener;
}

/**
 * The drop targets of a board or a calendar (shell-common/layoutEvents.ts `createLayoutDrop`) over
 * the `state` and `options` the host last drew; the host updates when the lit target changes.
 */
export class LayoutDrop {
  state: WorkspaceState | undefined;
  options: CardLayoutOptions | undefined;
  readonly dragstart: LayoutDropController["dragstart"];
  readonly end: () => void;
  readonly capture: CaptureListener;
  private readonly drop: LayoutDropController;
  private readonly over: ControllerState<string | null>;

  constructor(host: ReactiveControllerHost, shell: LitShell) {
    this.drop = createLayoutDrop(
      shell.context,
      () => this.state,
      () => this.options,
    );
    this.over = new ControllerState(host, this.drop);
    this.dragstart = this.drop.dragstart;
    this.end = this.drop.end;
    this.capture = capture(this.drop.capture);
  }

  /** The target of lane or day `key`, whose drop sets `value`. */
  target(key: string, value: JsonValue): DropTarget {
    const { dragover, dragleave, drop } = this.drop.target(key, value);
    return {
      over: this.over.value === key,
      dragover: capture(dragover),
      dragleave,
      drop: capture(drop),
    };
  }
}
