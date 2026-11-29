/**
 * A dock slot's controller (spec 05-shell §1.4, plan decisions 222, 229, 239), for every shell: one
 * for the side slot, and in a shell with the bottom slot a second for it (`position`). Which card
 * the slot shows (`ui.dockedCardId` or `ui.bottomDockedCardId`, while that card exists), how wide
 * or, at the bottom, how high its frame is (the device's `ui.dockWidth` and `ui.dockHeight`, or
 * the draft of a resize drag) and whether it overlays the stage (the side slot below 1024px); the
 * resize save, Undock, and keyboard focus around the docks after a `ui` call
 * (shell-common/dockFocus.ts), which one controller watches for both slots.
 */
import {
  type CardId,
  DOCK_HEIGHT,
  DOCK_WIDTH,
  type DockPosition,
  linkTargetId,
  type PanelState,
  selectDockLinks,
  selectDocked,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { callUi, type Controller, createController, follow, type ShellContext } from "./controller";
import { watchDockFocus } from "./dockFocus";

/** What the dock's frame shows. */
export interface DockSnapshot {
  /** The docked card; undefined while nothing is docked: no dock shows. */
  readonly cardId: CardId | undefined;
  /** The frame's width in px: the draft of a resize drag, else the device's `ui.dockWidth`. */
  readonly width: number;
  /**
   * Drawn over the stage card's body (below 1024px) instead of beside the stage; never at the
   * bottom.
   */
  readonly overlay: boolean;
  /** Where the frame sits: beside the stage, or under the navigation panel and the stage. */
  readonly position: DockPosition;
  /**
   * A bottom frame's height in px: the draft of a resize drag, else the device's `ui.dockHeight`.
   */
  readonly height: number;
}

/** The shell's keyboard-focus moves around the dock (spec 05-shell §1.4). */
export interface DockFocus {
  /**
   * Into the dock showing card `id` (shell-common `focusDock` on the shell's root); any dock
   * without one.
   */
  readonly intoDock: (id?: CardId) => void;
  /** To the tile of the undocked card on the stage (`focusStageTile` with the shell's lookup). */
  readonly toTile: (id: CardId) => void;
}

export interface DockOptions {
  /** The panel state: its `wide` decides beside or overlay. */
  readonly panel: Pick<PanelState, "get" | "subscribe">;
  /** Absent: the controller moves no focus. */
  readonly focus?: DockFocus;
  /** The slot this controller is for; default `side`. */
  readonly position?: DockPosition;
}

export interface DockController extends Controller<DockSnapshot> {
  /** The width a resize drag previews; null ends the preview. */
  readonly draftWidth: (width: number | null) => void;
  /** Saves the width once, on release (`ui.dock.setWidth`). */
  readonly commitWidth: (width: number) => void;
  /** The height a resize drag of the bottom dock previews; null ends the preview. */
  readonly draftHeight: (height: number | null) => void;
  /** Saves the bottom dock's height once, on release (`ui.dock.setHeight`). */
  readonly commitHeight: (height: number) => void;
  /** `ui.card.undock`. */
  readonly undock: () => void;
}

/** The CSS width of the dock's frame: the device's width, held to half the row beside the stage. */
export function dockFrameWidth(width: number, overlay: boolean): string {
  return overlay ? `min(${String(width)}px, calc(100% - 1rem))` : `min(${String(width)}px, 50%)`;
}

/** The CSS height of the bottom dock's frame: the device's height, held to half the page. */
export function dockFrameHeight(height: number): string {
  return `min(${String(height)}px, 50%)`;
}

/**
 * Every card docked in either slot (spec 05-shell §1.4, decision 247), joined by a line break: the
 * targets of both dock cards' links, then the cards the slots show; "" while nothing is docked. A
 * native shell's key for redrawing the placeholder tiles (`selectDockSlot` on the state says
 * which).
 */
export function dockedKey(state: WorkspaceState): string {
  const targets = (["side", "bottom"] as const).flatMap((position) =>
    selectDockLinks(state.tree, position).map((link) => linkTargetId(link) ?? ""),
  );
  return [...targets, state.ui.dockedCardId ?? "", state.ui.bottomDockedCardId ?? ""].join("\n");
}

/** The id of the card docked in `position` while that card is in the tree. */
function dockedIn(state: WorkspaceState, position: DockPosition): CardId | undefined {
  const id = selectDocked(state.ui, position);
  return id !== undefined && selectNode(state.tree, id) ? id : undefined;
}

export function createDockController(shell: ShellContext, options: DockOptions): DockController {
  const { panel, focus } = options;
  const position = options.position ?? "side";
  const docked = (state: WorkspaceState) => dockedIn(state, position);
  let draft: number | null = null;
  let draftHeight: number | null = null;
  const read = (): DockSnapshot => {
    const workspace = shell.store.getState();
    return {
      cardId: docked(workspace),
      width: draft ?? workspace.ui.dockWidth ?? DOCK_WIDTH.initial,
      overlay: position === "side" && !panel.get().wide,
      position,
      height: draftHeight ?? workspace.ui.dockHeight ?? DOCK_HEIGHT.initial,
    };
  };

  const { controller, state } = createController<DockSnapshot>(read(), () => {
    const stops = [
      follow(shell.store, docked, refresh),
      follow(shell.store, (workspace) => workspace.ui.dockWidth, refresh),
      follow(shell.store, (workspace) => workspace.ui.dockHeight, refresh),
      panel.subscribe(refresh),
    ];
    if (!focus) return stops;
    return [...stops, watchDockFocus(shell.registry, focus.intoDock, focus.toTile)];
  });

  function refresh(): void {
    const next = read();
    state.update((current) =>
      current.cardId === next.cardId &&
      current.width === next.width &&
      current.overlay === next.overlay &&
      current.height === next.height
        ? current
        : next,
    );
  }

  return {
    ...controller,
    draftWidth: (width) => {
      draft = width;
      refresh();
    },
    commitWidth: (width) => void callUi(shell, "ui.dock.setWidth", { width }),
    draftHeight: (height) => {
      draftHeight = height;
      refresh();
    },
    commitHeight: (height) => void callUi(shell, "ui.dock.setHeight", { height }),
    undock: () =>
      void callUi(shell, "ui.card.undock", position === "bottom" ? { position } : undefined),
  };
}
