/** Svelte bindings for the navigation panel; the rules are shell-common's panelPage and navTree. */
import { onDestroy, onMount, tick, untrack } from "svelte";
import type { CardId, PanelSection, TreeRow } from "@/core";
import { controllerState, controllerWatch } from "@/bindings/svelte";
import { createNavTree, type NavRow, type NavTree } from "@/shell-common/navTree";
import type { PanelSnapshot } from "@/shell-common/panelController";
import { attachPanelResize, panelPage } from "@/shell-common/panelPage";
import { type Current, watch, watchPre, workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** The panel frame on `container`: the controller's snapshot, its page events and focus moves. */
export function usePanelFrame(
  shell: SvelteShell,
  container: () => HTMLElement | undefined,
): Current<PanelSnapshot> {
  const { panel } = shell;
  const page = panelPage(shell, container);
  const snapshot = controllerState(panel);
  onDestroy(controllerWatch(panel, (now) => now.view.visible, page.hiding));
  watch(
    () => snapshot.current.view,
    () => panel.settle(page.focus),
  );
  onMount(() => {
    panel.settle();
    return page.listen();
  });
  return snapshot;
}

/** The panel's width handle on `el` while it is rendered. */
export function usePanelResize(shell: SvelteShell, el: () => HTMLElement | undefined): void {
  $effect(() => {
    const handle = el();
    if (!handle) return;
    return untrack(() => attachPanelResize(shell.panel, handle));
  });
}

/** What `useNavTree` gives the template. */
interface NavTreeState extends NavTree {
  readonly rows: readonly NavRow[];
  readonly focusRow: (id: CardId) => void;
}

/**
 * One tree of the panel on `list`. The last active row has the tab stop, reset to the focused
 * card's row when focus moves, which is then revealed.
 */
export function useNavTree(
  shell: SvelteShell,
  section: PanelSection,
  list: () => HTMLElement | undefined,
  source: () => readonly TreeRow[],
  activate: (id: CardId) => void,
): NavTreeState {
  const { store } = shell.context;
  const tree = workspaceCurrent(store, (state) => state.tree);
  const focusId = workspaceCurrent(store, (state) => state.ui.focusId);
  const selection = workspaceCurrent(store, (state) => state.ui.selection);
  let activeId = $state<CardId>(store.getState().ui.focusId);
  const focusRow = (id: CardId) => {
    activeId = id;
  };
  const nav = createNavTree(shell, {
    section,
    rows: source,
    list,
    setActive: focusRow,
    activate,
    rendered: tick,
  });
  watchPre(() => focusId.current, focusRow);
  watch(() => focusId.current, nav.reveal);
  const rows = $derived(
    nav.view({
      tree: tree.current,
      focusId: focusId.current,
      activeId,
      selection: nav.multiselect ? selection.current : undefined,
    }),
  );
  onMount(() => {
    const el = list();
    const stop = el && nav.attach(el);
    nav.reveal(focusId.current);
    return stop;
  });
  return {
    ...nav,
    get rows() {
      return rows;
    },
    focusRow,
  };
}
