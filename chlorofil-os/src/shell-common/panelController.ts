/**
 * The navigation panel's controller (spec 05-shell §2.3, plan decisions 222, 229, 230), for every
 * shell: the panel view of core/panel.ts with the width the frame shows (the device's
 * `ui.panelWidth`, or the draft of a resize drag), why the panel last hid, whether keyboard focus
 * is inside it, and where focus goes when it opens or hides. A shell renders the snapshot, forwards
 * its events (a row chosen, a press outside, focus entering and leaving, the resize handle) and
 * calls `settle` once it has rendered a snapshot.
 */
import {
  type CardId,
  createPanelState,
  PANEL_WIDTH,
  type PanelState,
  type PanelView,
} from "@/core";
import {
  callUi,
  type Controller,
  createController,
  follow,
  type ShellContext,
  type Stop,
} from "./controller";

/** What the panel's frame shows. */
export interface PanelSnapshot {
  readonly view: PanelView;
  /** The frame's width in px: the draft of a resize drag, else the device's `ui.panelWidth`. */
  readonly width: number;
}

/**
 * The shell's keyboard-focus moves around the panel (spec 05-shell §2.3 "Focus"), given to
 * `settle`. A shell without `capture` / `restore` sends focus to the stage instead of back where
 * it was; without `lost`, focus counts as lost when it was inside the panel as it hid.
 */
export interface PanelFocus {
  /** Into the opened panel: the focused card's row in Cards, else the Cards heading. */
  readonly intoPanel: () => void;
  /** To the stage card's heading; `nextFrame`: after the navigation the chosen row started. */
  readonly toStage: (nextFrame: boolean) => void;
  /** Where focus is as the panel opens; the value goes back to `restore`. */
  readonly capture?: () => unknown;
  /** Focus back to what `capture` returned; false when that is gone. */
  readonly restore?: (captured: unknown) => boolean;
  /** Keyboard focus is nowhere (the hidden panel took it along). */
  readonly lost?: () => boolean;
  /** Closes a card menu whose opener left with the panel; true when there was one. */
  readonly closeOrphanMenu?: () => boolean;
}

export interface PanelOptions {
  /** The viewport is ≥ 1024px wide as the shell mounts (core/browser/panel.ts `isWideViewport`). */
  readonly wide: boolean;
  /**
   * Keeps the state's `setWide` in step with the viewport while started (`connectPanelViewport`).
   */
  readonly connectViewport?: (state: PanelState) => Stop;
}

export interface PanelController extends Controller<PanelSnapshot> {
  /** The panel state the panel tools, the key controller and the hover peek work with. */
  readonly state: PanelState;
  /** What a server render shows (the frozen wide view), for a hydrating shell. */
  readonly serverSnapshot: () => PanelSnapshot;
  /** `ui.panel.toggle`: opens, closes, or toggles without `open`. */
  readonly toggle: (open?: boolean) => void;
  /**
   * A row was chosen (click, Enter): focuses its card through `navigate` (the shell's zoom), else
   * `workspace.nav.focus`; a floating panel then closes and focus goes to the stage heading.
   */
  readonly activate: (id: CardId, navigate?: (id: CardId) => void) => void;
  /**
   * A pointer went down outside a floating panel: it closes and focus stays where the press put it.
   */
  readonly pressOutside: () => void;
  readonly focusIn: () => void;
  readonly focusOut: () => void;
  /** Keyboard focus is inside the panel: a hover peek stays while it is. */
  readonly hasFocus: () => boolean;
  /** The width a resize drag previews; null ends the preview. */
  readonly draftWidth: (width: number | null) => void;
  /** Saves the width once, on release (`ui.panel.setWidth`). */
  readonly commitWidth: (width: number) => void;
  /**
   * The shell has rendered the current snapshot: moves keyboard focus for the change of view since
   * the last call (spec 05-shell §2.3 "Focus"). Opening from hidden (not a peek, not peek → open)
   * focuses into the panel. Hiding: nothing after a press outside, or after a peek focus never
   * entered; the stage heading after a row was chosen; else, when focus was lost with the panel,
   * back where it was before a floating panel opened, or the stage heading. Without `focus` (a
   * panel that just mounted) the view is taken as rendered and nothing moves.
   */
  readonly settle: (focus?: PanelFocus) => void;
}

/** Why the panel last hid. */
type HideReason = "row" | "outside";

export function createPanelController(shell: ShellContext, options: PanelOptions): PanelController {
  const panel = createPanelState(shell.store, shell.layout, options.wide);
  const stored = () => shell.store.getState().ui.panelWidth ?? PANEL_WIDTH.initial;
  let draft: number | null = null;
  let hideReason: HideReason | null = null;
  let focusInside = false;
  let captured: unknown;

  const { controller, state } = createController<PanelSnapshot>(
    { view: panel.get(), width: stored() },
    () => {
      const stops = [
        follow(shell.store, (workspace) => workspace.ui.panelWidth, refresh),
        panel.subscribe(refresh),
      ];
      const offViewport = options.connectViewport?.(panel);
      return offViewport ? [...stops, offViewport] : stops;
    },
  );
  let settled = state.get().view;

  function refresh(): void {
    const view = panel.get();
    const width = draft ?? stored();
    state.update((current) =>
      current.view === view && current.width === width ? current : { view, width },
    );
  }

  let server: PanelSnapshot | undefined;
  const serverSnapshot = (): PanelSnapshot => {
    const { width } = state.get();
    if (server?.width !== width) server = { view: panel.serverView, width };
    return server;
  };

  const toggle = (open?: boolean) =>
    void callUi(shell, "ui.panel.toggle", open === undefined ? {} : { open });

  const settle = (focus?: PanelFocus): void => {
    const previous = settled;
    const { view } = state.get();
    settled = view;
    if (previous === view || !focus) return;
    if (!previous.visible && view.open) {
      captured = focus.capture?.();
      focus.intoPanel();
      return;
    }
    if (!previous.visible || view.visible) return;
    const reason = hideReason;
    const target = captured;
    const wasInside = focusInside;
    hideReason = null;
    captured = undefined;
    focusInside = false;
    const orphanMenu = focus.closeOrphanMenu?.() ?? false;
    if (reason === "outside") return;
    if (previous.peek && !wasInside && !orphanMenu) return;
    if (reason === "row") {
      focus.toStage(true);
      return;
    }
    if (!orphanMenu && !(focus.lost ? focus.lost() : wasInside)) return;
    if (previous.floating && focus.restore?.(target)) return;
    focus.toStage(false);
  };

  return {
    ...controller,
    state: panel,
    serverSnapshot,
    toggle,
    activate: (id, navigate) => {
      if (navigate) navigate(id);
      else void callUi(shell, "workspace.nav.focus", { cardId: id });
      if (!panel.get().floating) return;
      hideReason = "row";
      toggle(false);
    },
    pressOutside: () => {
      if (!panel.get().floating) return;
      hideReason = "outside";
      toggle(false);
    },
    focusIn: () => {
      focusInside = true;
    },
    focusOut: () => {
      focusInside = false;
    },
    hasFocus: () => focusInside,
    draftWidth: (width) => {
      draft = width;
      refresh();
    },
    commitWidth: (width) => void callUi(shell, "ui.panel.setWidth", { width }),
    settle,
  };
}
