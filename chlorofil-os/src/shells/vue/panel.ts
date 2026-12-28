/** Vue bindings for the navigation panel; the rules are shell-common's panelPage and navTree. */
import {
  computed,
  type ComputedRef,
  nextTick,
  onBeforeUnmount,
  onMounted,
  type Ref,
  ref,
  type ShallowRef,
  watch,
} from "vue";
import type { CardId, PanelSection, TreeRow } from "@/core";
import { useControllerSnapshot, useControllerWatch, useWorkspace } from "@/bindings/vue";
import type { Stop } from "@/shell-common/controller";
import { createNavTree, type NavRow, type NavTree } from "@/shell-common/navTree";
import type { PanelSnapshot } from "@/shell-common/panelController";
import { attachPanelResize, panelPage } from "@/shell-common/panelPage";
import type { VueShell } from "./shell";

/** The panel frame on `container`: the controller's snapshot, its page events and focus moves. */
export function usePanelFrame(
  shell: VueShell,
  container: Readonly<Ref<HTMLElement | null>>,
): Readonly<ShallowRef<PanelSnapshot>> {
  const { panel } = shell;
  const page = panelPage(shell, () => container.value);
  const snapshot = useControllerSnapshot(panel);
  useControllerWatch(panel, (now) => now.view.visible, page.hiding);
  watch(
    () => snapshot.value.view,
    () => panel.settle(page.focus),
    { flush: "post" },
  );
  let stop: Stop | undefined;
  onMounted(() => {
    panel.settle();
    stop = page.listen();
  });
  onBeforeUnmount(() => stop?.());
  return snapshot;
}

/** The panel's width handle on `el` while it is rendered. */
export function usePanelResize(shell: VueShell, el: Readonly<Ref<HTMLElement | null>>): void {
  let detach: Stop | undefined;
  watch(
    el,
    (handle) => {
      detach?.();
      detach = handle ? attachPanelResize(shell.panel, handle) : undefined;
    },
    { flush: "post", immediate: true },
  );
  onBeforeUnmount(() => detach?.());
}

/** What `useNavTree` gives the template. */
interface NavTreeState extends NavTree {
  readonly rows: ComputedRef<readonly NavRow[]>;
  readonly focusRow: (id: CardId) => void;
}

/**
 * One tree of the panel on `list`. The last active row has the tab stop, reset to the focused
 * card's row when focus moves, which is then revealed.
 */
export function useNavTree(
  shell: VueShell,
  section: PanelSection,
  list: Readonly<Ref<HTMLElement | null>>,
  source: () => readonly TreeRow[],
  activate: (id: CardId) => void,
): NavTreeState {
  const { store } = shell.context;
  const tree = useWorkspace(store, (state) => state.tree);
  const focusId = useWorkspace(store, (state) => state.ui.focusId);
  const selection = useWorkspace(store, (state) => state.ui.selection);
  const activeId = ref<CardId>(focusId.value);
  const focusRow = (id: CardId) => {
    activeId.value = id;
  };
  const nav = createNavTree(shell, {
    section,
    rows: source,
    list: () => list.value,
    setActive: focusRow,
    activate,
    rendered: () => nextTick(),
  });
  watch(focusId, focusRow);
  watch(focusId, nav.reveal, { flush: "post" });
  const rows = computed(() =>
    nav.view({
      tree: tree.value,
      focusId: focusId.value,
      activeId: activeId.value,
      selection: nav.multiselect ? selection.value : undefined,
    }),
  );
  let stop: Stop | undefined;
  onMounted(() => {
    if (list.value) stop = nav.attach(list.value);
    nav.reveal(focusId.value);
  });
  onBeforeUnmount(() => stop?.());
  return { ...nav, rows, focusRow };
}
