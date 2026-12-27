/**
 * The Vue shell's navigation panel (spec 05-shell §2.3, 10-shell-conformance §3.4), for
 * `NavPanel.vue`, `NavContent.vue` and `NavTree.vue`: the panel controller's snapshot and the page
 * events it takes (a press outside, focus entering and leaving, the hover peek, the exit copy of a
 * hiding overlay, `settle` with the shell's focus moves once Vue has rendered a new view), the
 * width handle, and one tree's rows, roving tab stop and keys. The rules are the panel
 * controller's, shell-common/tree.ts's and the selection controller's.
 */
import {
  computed,
  type ComputedRef,
  onBeforeUnmount,
  nextTick,
  onMounted,
  type Ref,
  ref,
  type ShallowRef,
  watch,
} from "vue";
import {
  type CardId,
  type IconRef,
  type PanelSection,
  PANEL_WIDTH,
  selectHomePath,
  selectInBin,
  selectSummary,
  type TreeRow,
} from "@/core";
import { createHoverPeek } from "@/core/browser/panel";
import { useControllerSnapshot, useControllerWatch, useWorkspace } from "@/bindings/vue";
import {
  activeFocusTarget,
  isContextMenuKey,
  keepsNativeContextMenu,
  nothingFocused,
} from "@/lib/dom";
import { cardMotion } from "@/shell-common/cardMotion";
import { treeRow } from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import { typeIconRef } from "@/shell-common/icons";
import { captureExit } from "@/shell-common/overlays";
import type { PanelFocus, PanelSnapshot } from "@/shell-common/panelController";
import { attachResizeHandle } from "@/shell-common/resizeHandle";
import { extendRowSelection, selectRow } from "@/shell-common/selectionController";
import { focusStageHeading } from "@/shell-common/stageHeading";
import {
  binLabel,
  NAV_TREE_IDS,
  PANEL_TOGGLE_ATTR,
  PEEK_BLOCKERS,
  tabbableRowId,
  treeKeyAction,
  treeRowIndent,
} from "@/shell-common/tree";
import { treeLongPress } from "@/shell-common/treeLongPress";
import { badgeOf } from "@/shell-common/typeEntries";
import type { VueShell } from "./shell";

/** What can be pressed without closing a floating panel besides the panel itself. */
const NOT_OUTSIDE = `[${PANEL_TOGGLE_ATTR}], [aria-modal="true"], [data-panel-scrim]`;

/** The target is inside the panel `container` or a menu it opened. */
function insidePanel(container: HTMLElement | null, target: Element): boolean {
  return !!container?.contains(target) || !!target.closest("[data-menu-popup]");
}

/**
 * The panel frame on `container`: the controller's snapshot, the hover peek, the press outside a
 * floating panel, the exit copy an overlay leaves as it hides (taken before Vue renders it hidden),
 * and `settle` after each render of a new view with the focus moves of spec 05-shell §2.3 "Focus"
 * (a card menu whose opener left with the panel closes with it).
 */
export function usePanelFrame(
  shell: VueShell,
  container: Readonly<Ref<HTMLElement | null>>,
): Readonly<ShallowRef<PanelSnapshot>> {
  const { panel } = shell;
  const snapshot = useControllerSnapshot(panel);
  useControllerWatch(
    panel,
    (now) => now.view.visible,
    (visible, shown) => {
      const frame = container.value;
      if (shown && !visible && frame?.dataset["panelMode"] === "overlay") {
        captureExit(frame, false)?.();
      }
    },
  );
  const focus: PanelFocus = {
    capture: activeFocusTarget,
    intoPanel: () => {
      const frame = container.value;
      const cards = `#${NAV_TREE_IDS.cards}`;
      const target =
        frame?.querySelector<HTMLElement>(`${cards} [aria-current="page"]`) ??
        frame?.querySelector<HTMLElement>(`${cards} [tabindex="0"]`) ??
        frame?.querySelector<HTMLElement>(`${cards}-heading`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest" });
    },
    toStage: (nextFrame) => {
      if (nextFrame) requestAnimationFrame(() => focusStageHeading());
      else focusStageHeading();
    },
    restore: (captured) => {
      if (!(captured instanceof HTMLElement || captured instanceof SVGElement)) return false;
      if (!captured.isConnected || captured === document.body) return false;
      captured.focus();
      return true;
    },
    lost: nothingFocused,
    closeOrphanMenu: () => {
      const menu = shell.cardMenu.snapshot().request;
      if (!menu || menu.opener.isConnected) return false;
      shell.cardMenu.close();
      return true;
    },
  };
  watch(
    () => snapshot.value.view,
    () => panel.settle(focus),
    { flush: "post" },
  );
  const onPointerDown = (event: PointerEvent) => {
    if (!panel.state.get().floating) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (insidePanel(container.value, target) || target.closest(NOT_OUTSIDE)) return;
    panel.pressOutside();
  };
  let stopPeek: (() => void) | undefined;
  onMounted(() => {
    panel.settle();
    document.addEventListener("pointerdown", onPointerDown, true);
    stopPeek = createHoverPeek(panel.state, {
      isInside: (target) => insidePanel(container.value, target),
      hasFocus: panel.hasFocus,
      blocked: () => !!document.querySelector(PEEK_BLOCKERS),
    });
  });
  onBeforeUnmount(() => {
    document.removeEventListener("pointerdown", onPointerDown, true);
    stopPeek?.();
  });
  return snapshot;
}

/** Focus left the panel `event.currentTarget` (not for a move between its own elements). */
export function focusLeft(event: FocusEvent): boolean {
  const frame = event.currentTarget;
  const next = event.relatedTarget;
  return !(frame instanceof Node && next instanceof Node && frame.contains(next));
}

/**
 * The panel's width handle on `el` (decision 206): shell-common's `attachResizeHandle` while it
 * is rendered, a drag previewing through the controller's draft and saving once on release.
 */
export function usePanelResize(shell: VueShell, el: Readonly<Ref<HTMLElement | null>>): void {
  const { panel } = shell;
  let detach: (() => void) | undefined;
  watch(
    el,
    (handle) => {
      detach?.();
      detach = handle
        ? attachResizeHandle(handle, {
            range: PANEL_WIDTH,
            edge: "right",
            width: () => panel.snapshot().width,
            draft: panel.draftWidth,
            commit: panel.commitWidth,
          })
        : undefined;
    },
    { flush: "post", immediate: true },
  );
  onBeforeUnmount(() => detach?.());
}

/** One tree row as the template draws it. */
export interface NavRowView {
  readonly row: TreeRow;
  readonly id: CardId;
  readonly title: string;
  /** The home path, the row's tooltip. */
  readonly homePath: string;
  /** "In trash" / "Archived" on a pinned card in a bin, else undefined. */
  readonly inBin: string | undefined;
  readonly current: "page" | undefined;
  readonly tabindex: 0 | -1;
  readonly expanded: "true" | "false" | undefined;
  readonly selected: "true" | "false" | undefined;
  /** The chevron toggles the row (Cards, a container below the root). */
  readonly toggles: boolean;
  readonly open: boolean;
  readonly icon: IconRef;
  readonly badge: ReturnType<typeof badgeOf>;
  readonly className: string;
  readonly indent: string;
}

/** What `useNavTree` gives the template. */
export interface NavTreeState {
  readonly rows: ComputedRef<readonly NavRowView[]>;
  readonly multiselect: boolean;
  readonly onClick: (event: MouseEvent, id: CardId) => void;
  readonly onKeydown: (event: KeyboardEvent, id: CardId) => void;
  /** A right-click on a row: its card menu at the pointer (spec 05-shell §3). */
  readonly onContextmenu: (event: MouseEvent, id: CardId) => void;
  readonly onFocusRow: (id: CardId) => void;
  readonly onChevron: (id: CardId) => void;
  /** A click on a row's hover `⋮`: its card menu, the row as opener. */
  readonly onDots: (event: MouseEvent, id: CardId) => void;
}

const plain = (e: KeyboardEvent) => !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;

/**
 * One tree of the panel (spec 05-shell §2.3, WAI-ARIA APG tree view) on `list`: one tab stop with
 * a roving tabindex (the last active row, reset to the focused card's row when focus moves; a row
 * not shown hands it to its nearest shown ancestor), the focused card's row auto-revealed and
 * `aria-current="page"`, the card moves animated (`cardMotion`). Cards toggles rows (chevron,
 * → / ←) and is multi-selectable among one parent's rows (Ctrl/Cmd/Shift+click, Space, Shift+↑/↓;
 * decision 157); Pinned shows a card in a bin muted with its suffix and reorders with
 * Alt+Shift+↑/↓ (`ui.pins.move`). A right-click, a long-press, the hover `⋮`, Shift+F10 or the
 * ContextMenu key on a row opens its card menu (on a Pinned row with Move up / Move down, spec
 * 05-shell §3). Plain keys are consumed (spec 05-shell §2.4 rule 1); other chords are left to the
 * shell.
 */
export function useNavTree(
  shell: VueShell,
  section: PanelSection,
  list: Readonly<Ref<HTMLElement | null>>,
  source: () => readonly TreeRow[],
  activate: (id: CardId) => void,
): NavTreeState {
  const { store } = shell.context;
  const { strings } = shell.context.config;
  const multiselect = section === "cards";
  const pinned = section === "pinned";
  const tree = useWorkspace(store, (state) => state.tree);
  const focusId = useWorkspace(store, (state) => state.ui.focusId);
  const selection = useWorkspace(store, (state) => state.ui.selection);
  const activeId = ref<CardId>(focusId.value);
  const rowElement = (id: CardId) =>
    list.value?.querySelector<HTMLElement>(`[data-tree-id="${CSS.escape(id)}"]`) ?? null;
  const reveal = () => rowElement(focusId.value)?.scrollIntoView({ block: "nearest" });
  watch(focusId, (id) => {
    activeId.value = id;
  });
  watch(focusId, reveal, { flush: "post" });

  const rows = computed<readonly NavRowView[]>(() => {
    const shown = source();
    const root = tree.value;
    const tabbable = tabbableRowId(shown, root, activeId.value);
    return shown.map((row) => {
      const { node, level, expanded } = row;
      const inBin = pinned
        ? binLabel(selectInBin(root, node.id), strings.inTrash, strings.inArchive)
        : undefined;
      const current = node.id === focusId.value;
      const selected = multiselect ? (selection.value?.includes(node.id) ?? false) : undefined;
      return {
        row,
        id: node.id,
        title: node.title,
        homePath: selectHomePath(root, node.id),
        inBin,
        current: current ? "page" : undefined,
        tabindex: node.id === tabbable ? 0 : -1,
        expanded: expanded === undefined ? undefined : expanded ? "true" : "false",
        selected: selected === undefined ? undefined : selected ? "true" : "false",
        toggles: multiselect && expanded !== undefined && row.parentId !== undefined,
        open: expanded ?? false,
        icon: typeIconRef(node),
        badge: badgeOf(selectSummary(root, node.id)),
        className: treeRow(current, selected),
        indent: `${String(treeRowIndent(level))}px`,
      };
    });
  });

  const rowOf = (id: CardId) => source().find((r) => r.node.id === id);
  const toggle = (id: CardId, expanded: boolean) =>
    void callUi(shell.context, "ui.tree.setExpanded", { cardId: id, expanded });
  const selectionShell = { store, registry: shell.context.registry };
  const moveTo = (id: CardId | undefined) => {
    if (id === undefined) return;
    activeId.value = id;
    rowElement(id)?.focus();
  };

  const openMenu = (opener: HTMLElement, id: CardId, at?: { x: number; y: number }) =>
    shell.actions.openMenu({
      cardId: id,
      opener,
      trigger: "context",
      ...(pinned ? { pinned: true } : {}),
      ...(at ? { at } : {}),
    });

  const onContextmenu = (event: MouseEvent, id: CardId) => {
    if (keepsNativeContextMenu(event.target) || !(event.currentTarget instanceof HTMLElement)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const at = event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined;
    openMenu(event.currentTarget, id, at);
  };

  const onKeydown = (event: KeyboardEvent, id: CardId) => {
    const row = rowOf(id);
    if (!row) return;
    if (isContextMenuKey(event) && event.currentTarget instanceof HTMLElement) {
      event.preventDefault();
      event.stopPropagation();
      openMenu(event.currentTarget, id);
      return;
    }
    const { key } = event;
    const vertical = key === "ArrowUp" || key === "ArrowDown";
    const shiftOnly = event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey;
    if (pinned && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey) {
      if (!vertical) return;
      const index = source().indexOf(row) + (key === "ArrowUp" ? -1 : 1);
      if (index >= 0) {
        void callUi(shell.context, "ui.pins.move", { cardId: id, index })
          .then(() => nextTick())
          .then(() => rowElement(id)?.focus());
      }
    } else if (multiselect && shiftOnly && vertical) {
      extendRowSelection(selectionShell, source(), row, key === "ArrowUp" ? -1 : 1, moveTo);
    } else if (!plain(event)) {
      return;
    } else {
      const action = treeKeyAction(source(), row, key, multiselect);
      if (!action) return;
      if (action.kind === "move") moveTo(action.id);
      else if (action.kind === "toggle") toggle(action.id, action.expanded);
      else if (action.kind === "select") selectRow(selectionShell, source(), action.id, "toggle");
      else activate(action.id);
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const onClick = (event: MouseEvent, id: CardId) => {
    const modified = event.ctrlKey || event.metaKey || event.shiftKey;
    if (multiselect && modified && rowOf(id)?.parentId !== undefined) {
      event.preventDefault();
      selectRow(selectionShell, source(), id, event.shiftKey ? "range" : "toggle");
      return;
    }
    activate(id);
  };

  const onChevron = (id: CardId) => {
    const expanded = rowOf(id)?.expanded;
    if (expanded !== undefined) toggle(id, !expanded);
  };

  const onDots = (event: MouseEvent, id: CardId) => {
    event.stopPropagation();
    const row = rowElement(id);
    if (row) openMenu(row, id);
  };

  let stopMotion: (() => void) | undefined;
  let stopPress: (() => void) | undefined;
  onMounted(() => {
    if (list.value) {
      stopMotion = cardMotion(list.value);
      stopPress = treeLongPress(list.value, openMenu);
    }
    reveal();
  });
  onBeforeUnmount(() => {
    stopMotion?.();
    stopPress?.();
  });

  return {
    rows,
    multiselect,
    onClick,
    onKeydown,
    onContextmenu,
    onFocusRow: (id) => {
      activeId.value = id;
    },
    onChevron,
    onDots,
  };
}
