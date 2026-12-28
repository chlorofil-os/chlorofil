/** Solid bindings for the navigation panel; the rules are shell-common's panelPage and navTree. */
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  untrack,
} from "solid-js";
import type { CardId, PanelSection, TreeRow } from "@/core";
import { useControllerSnapshot, useControllerWatch, useWorkspace } from "@/bindings/solid";
import { createNavTree, type NavRow, type NavTree } from "@/shell-common/navTree";
import type { PanelSnapshot } from "@/shell-common/panelController";
import { attachPanelResize, panelPage } from "@/shell-common/panelPage";
import { watch, watchPre } from "./reactive";
import type { SolidShell } from "./shell";

/** The panel frame on `container`: the controller's snapshot, its page events and focus moves. */
export function usePanelFrame(
  shell: SolidShell,
  container: () => HTMLElement | undefined,
): Accessor<PanelSnapshot> {
  const { panel } = shell;
  const page = panelPage(shell, container);
  const snapshot = useControllerSnapshot(panel);
  useControllerWatch(panel, (now) => now.view.visible, page.hiding);
  watch(
    () => snapshot().view,
    () => panel.settle(page.focus),
  );
  onMount(() => {
    panel.settle();
    onCleanup(page.listen());
  });
  return snapshot;
}

/** The panel's width handle on `el` while it is rendered. */
export function usePanelResize(shell: SolidShell, el: () => HTMLElement | undefined): void {
  createEffect(() => {
    const handle = el();
    if (handle) onCleanup(untrack(() => attachPanelResize(shell.panel, handle)));
  });
}

/** What `useNavTree` gives the component. */
interface NavTreeState extends NavTree {
  readonly rows: Accessor<readonly NavRow[]>;
  readonly focusRow: (id: CardId) => void;
}

/**
 * One tree of the panel on `list`. The last active row has the tab stop, reset to the focused
 * card's row when focus moves, which is then revealed.
 */
export function useNavTree(
  shell: SolidShell,
  section: PanelSection,
  list: () => HTMLElement | undefined,
  source: () => readonly TreeRow[],
  activate: (id: CardId) => void,
): NavTreeState {
  const { store } = shell.context;
  const tree = useWorkspace(store, (state) => state.tree);
  const focusId = useWorkspace(store, (state) => state.ui.focusId);
  const selection = useWorkspace(store, (state) => state.ui.selection);
  const [activeId, setActiveId] = createSignal<CardId>(store.getState().ui.focusId);
  const focusRow = (id: CardId) => void setActiveId(id);
  const nav = createNavTree(shell, { section, rows: source, list, setActive: focusRow, activate });
  watchPre(focusId, focusRow);
  watch(focusId, nav.reveal);
  const rows = createMemo(() =>
    nav.view({
      tree: tree(),
      focusId: focusId(),
      activeId: activeId(),
      selection: nav.multiselect ? selection() : undefined,
    }),
  );
  onMount(() => {
    const el = list();
    const stop = el && nav.attach(el);
    nav.reveal(focusId());
    if (stop) onCleanup(stop);
  });
  return { ...nav, rows, focusRow };
}
