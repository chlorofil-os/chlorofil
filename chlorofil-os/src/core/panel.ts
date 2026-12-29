/**
 * Navigation panel state (spec 05-shell §2.3). The persisted part is `ui.panelVisible` in the
 * workspace store; the `classic` overlay below 1024px and the hover peek are shell-local. No DOM:
 * core/browser/panel.ts drives `setWide` and the peek from browser events.
 */
import type { LayoutOptions } from "./model";
import { selectPanelOpen, selectShellLayout } from "./selectors";
import { createValue, watch } from "./store";
import type { WorkspaceStore } from "./workspace";

export type PanelMode = "overlay" | "docked";

export interface PanelView {
  readonly mode: PanelMode;
  readonly open: boolean;
  /** Shown by hover peek while closed. */
  readonly peek: boolean;
  /** Open or peeking. */
  readonly visible: boolean;
  /** Drawn over the stage: an open overlay, or any peek. Escape closes it. */
  readonly floating: boolean;
  /** The viewport is ≥ 1024px wide; below it the dock overlays the stage too. */
  readonly wide: boolean;
}

/** The panel state the shell owns, which `ui.panel.toggle` changes instead of `ui.panelVisible`. */
export interface PanelHost {
  /** The shell-local open state while it applies; undefined = `ui.panelVisible` applies. */
  readonly localOpen: () => boolean | undefined;
  readonly setLocalOpen: (open: boolean) => void;
  readonly peeking: () => boolean;
  readonly endPeek: () => void;
}

export interface PanelState extends PanelHost {
  /** Same object while nothing changed (a `useSyncExternalStore` snapshot). */
  readonly get: () => PanelView;
  /**
   * The view at creation as on a wide viewport, frozen: what a server render shows, and so what
   * hydration starts from on any viewport.
   */
  readonly serverView: PanelView;
  readonly subscribe: (listener: () => void) => () => void;
  /** The viewport is ≥ 1024px wide. */
  readonly setWide: (wide: boolean) => void;
  /** Hover peek: shows the closed panel without opening it. */
  readonly startPeek: () => void;
}

interface Local {
  readonly wide: boolean;
  /** The `classic` overlay below 1024px; closed on load. */
  readonly open: boolean;
  readonly peek: boolean;
}

function panelViewOf(store: WorkspaceStore, layout: LayoutOptions, local: Local): PanelView {
  const state = store.getState();
  const classic = selectShellLayout(state, layout) === "classic";
  const mode: PanelMode = local.wide ? "docked" : "overlay";
  const open = classic && !local.wide ? local.open : selectPanelOpen(state, layout);
  const peek = local.peek && !open;
  return {
    mode,
    open,
    peek,
    visible: open || peek,
    floating: peek || (open && mode === "overlay"),
    wide: local.wide,
  };
}

export function createPanelState(
  store: WorkspaceStore,
  layout: LayoutOptions,
  wide: boolean,
): PanelState {
  const local = createValue<Local>({ wide, open: false, peek: false });
  const update = (patch: Partial<Local>) => {
    const current = local.get();
    const next = { ...current, ...patch };
    if (next.wide !== current.wide || next.open !== current.open || next.peek !== current.peek) {
      local.set(next);
    }
  };
  const isLocal = () =>
    selectShellLayout(store.getState(), layout) === "classic" && !local.get().wide;

  let view: PanelView | undefined;
  const get = (): PanelView => {
    const next = panelViewOf(store, layout, local.get());
    if (
      view?.mode === next.mode &&
      view.open === next.open &&
      view.peek === next.peek &&
      view.wide === next.wide
    ) {
      return view;
    }
    view = next;
    return view;
  };

  return {
    get,
    serverView: Object.freeze(panelViewOf(store, layout, { wide: true, open: false, peek: false })),
    subscribe: (listener) => {
      const offStore = watch(store, get, () => listener());
      const offLocal = local.subscribe(() => listener());
      return () => {
        offStore();
        offLocal();
      };
    },
    /** Narrowing below 1024px closes the shell-local overlay. */
    setWide: (next) => update(next ? { wide: true } : { wide: false, open: false }),
    startPeek: () => {
      if (!get().visible) update({ peek: true });
    },
    localOpen: () => (isLocal() ? local.get().open : undefined),
    setLocalOpen: (open) => update({ open }),
    peeking: () => get().peek,
    endPeek: () => update({ peek: false }),
  };
}
