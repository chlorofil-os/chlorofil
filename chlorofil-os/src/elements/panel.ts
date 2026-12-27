/**
 * The navigation panel of the Web Components shell (spec 05-shell §2.3) and its toggle, in vanilla
 * DOM on core: the panel state is core/panel.ts (persisted `ui.panelVisible`, shell-local `classic`
 * overlay below 1024px, hover peek), the rows are core's `selectPinnedRows`, `selectRecentRows` and
 * `selectVisibleTreeRows`, the roving tab stop and the keys are shell-common/tree.ts. Docked at ≥
 * 1024px (a card left of the stage card in `cards`), otherwise a non-modal overlay from the left
 * edge; a pointer-down outside an overlay closes it. Contents: the workspace header (the root's
 * title, opening the workspace menu) and the Hide button ("Keep panel open" during a peek), "Jump
 * to…" (`ui.switcher.open`), then the Pinned, Recent and Cards sections, each a collapsible tree
 * (Pinned and Recent hidden while empty). Opening focuses the stage card's row in Cards; hiding
 * with focus inside returns it to where it was before an overlay opened, else to the stage H1, and
 * closes a card menu one of its rows opened; a peek never moves focus. A row of any section
 * opens its card's menu (spec 05-shell §3) by right-click, Shift+F10 or the ContextMenu key,
 * long-press and its hover `⋮`; on a Pinned row the menu adds Move up / Move down. Every change is
 * a registry call with caller `ui`.
 */
import {
  type CardId,
  type CardNode,
  type CommandRegistry,
  type JsonObject,
  type LayoutOptions,
  type PanelSection,
  type PanelState,
  type PanelView,
  PANEL_WIDTH,
  selectHomePath,
  selectInBin,
  selectPinnedRows,
  selectRecentRows,
  selectShellLayout,
  selectSummary,
  selectVisibleTreeRows,
  type TreeRow,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/core";
import { createHoverPeek } from "@/core/browser/panel";
import { cn } from "@/lib/cn";
import { modKeyHint, modKeyShortcut, nothingFocused } from "@/lib/dom";
import { cardMotion } from "@/shell-common/cardMotion";
import {
  focusRing,
  navPanelFrame,
  navSectionHeading,
  PANEL_WIDTH_VAR,
  panelResizeHandle,
  scrollArea,
  summaryBadge,
  summaryBadgeTone,
  TREE_CONTROL_ICON,
  treeChevron,
  treeChevronSpace,
  treeList,
  treeRow,
  treeRowMenu,
} from "@/shell-common/classes";
import { deepActiveElement } from "@/shell-common/dialog";
import type { CardMenuController } from "@/shell-common/menuController";
import type { PanelController, PanelFocus } from "@/shell-common/panelController";
import { captureExit } from "@/shell-common/overlays";
import { attachResizeHandle } from "@/shell-common/resizeHandle";
import type { SelectGesture } from "@/shell-common/selection";
import { extendRowSelection, selectRow } from "@/shell-common/selectionController";
import { badgeOf } from "@/shell-common/typeEntries";
import { typeIconRef } from "@/shell-common/icons";
import type { ShellConfig } from "@/shell-common/strings";
import {
  NAV_PANEL_ID,
  NAV_TREE_IDS,
  PANEL_TOGGLE_ATTR,
  tabbableRowId,
  treeKeyAction,
  treeRowIndent,
} from "@/shell-common/tree";
import type { CardActions } from "./actions";
import { contextMenuTriggers } from "./menu";
import {
  h,
  iconButton,
  iconElement,
  type IconButtonHandle,
  type IconResolver,
  type Placed,
  placed,
  reconcile,
  setAttrs,
} from "@/shell-common/dom";

/** What the panel and its toggle work with. */
export interface PanelSources {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  readonly panel: PanelState;
  /** The panel's controller (shell-common/panelController.ts): the navigation panel needs it. */
  readonly panelController?: PanelController;
  readonly layout: LayoutOptions;
  readonly config: ShellConfig;
  readonly iconResolver: IconResolver | undefined;
  /** Keyboard focus to the stage card's H1. */
  readonly focusStage: () => void;
  /** The card menu of a row (spec 05-shell §3). */
  readonly actions?: CardActions;
  /** A drag, menu or dialog is active: no hover peek starts (spec 05-shell §2.3). */
  readonly peekBlocked?: () => boolean;
  /** The workspace header (the root's title, a workspace menu button), before Hide. */
  readonly header?: HTMLElement;
  /**
   * Focus a card as a zoom (the stage card's `zoomTo`); absent = `workspace.nav.focus` directly.
   */
  readonly navigate?: (id: CardId) => void;
}

/** A piece of shell chrome and the function that stops its updates. */
export interface Part<E extends Element = HTMLElement> {
  readonly element: E;
  readonly dispose: () => void;
}

const call = (registry: CommandRegistry, tool: string, args: JsonObject = {}) =>
  void registry.callTool(tool, args, "ui");

/** Both subscriptions a panel view needs: the store's panel fields and the shell-local state. */
function onPanel(panel: PanelState, listener: (view: PanelView) => void): () => void {
  let last = panel.get();
  return panel.subscribe(() => {
    const view = panel.get();
    if (view === last) return;
    const previous = last;
    last = view;
    listener(previous);
  });
}

/** The panel toggle (spec 05-shell §1.2, §2.3): `[≡]` in the stage title bar or the top bar. */
export function panelToggle({ registry, panel, config, iconResolver }: PanelSources): Part {
  const { strings } = config;
  const button: IconButtonHandle = iconButton(
    {
      icon: "panel-left-open",
      label: strings.showPanel,
      className: "shrink-0",
      attrs: {
        [PANEL_TOGGLE_ATTR]: true,
        "aria-controls": NAV_PANEL_ID,
        "aria-keyshortcuts": modKeyShortcut("\\"),
      },
      onClick: () => call(registry, "ui.panel.toggle"),
    },
    iconResolver,
  );
  const draw = () => {
    const { open } = panel.get();
    button.setLabel(
      open ? strings.hidePanel : strings.showPanel,
      open ? "panel-left-close" : "panel-left-open",
    );
    button.element.setAttribute("aria-expanded", String(open));
  };
  draw();
  return { element: button.element, dispose: onPanel(panel, draw) };
}

/** What can be pressed without closing a floating panel besides the panel: a row's menu too. */
const NOT_OUTSIDE = `[${PANEL_TOGGLE_ATTR}], [data-menu-popup], [aria-modal="true"]`;

/** One row of a tree (spec 05-shell §2.3): its element and what it last drew. */
interface RowElement extends HTMLElement {
  chlorofilDrawn?: string;
}

/** One section of the panel: its heading, its tree (left out while collapsed), its redraw. */
interface Section {
  readonly tree: HTMLElement;
  readonly heading: HTMLButtonElement;
  readonly draw: (state: WorkspaceState, shows: boolean) => void;
  /** Its place among the sections: left out while it is hidden. */
  readonly place: Placed;
}

const plain = (e: KeyboardEvent) => !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;

/**
 * A collapsible section (APG disclosure) with its tree (spec 05-shell §2.3, WAI-ARIA APG tree view,
 * single-select): one tab stop with a roving tabindex (the last active row, initially the focused
 * card's row); rows show the type icon and title (the home path as tooltip), never a number; the
 * focused card's row is `aria-current="page"`. Cards has chevrons and Right / Left; Pinned marks a
 * card in trash ("In trash", muted) and reorders with Alt+Shift+↑/↓ (`ui.pins.move`). With
 * `actions` a row opens its card's menu (right-click, Shift+F10, long-press, the hover `⋮`; a
 * Pinned row's adds Move up / Move down). `rowsOf`
 * gives the rows; `hideEmpty` hides the section while it has none.
 */
function section(
  sources: PanelSources,
  name: PanelSection,
  title: string,
  rowsOf: (state: WorkspaceState) => readonly TreeRow[],
  activate: (id: CardId) => void,
  hideEmpty: boolean,
): Section {
  const { registry, iconResolver, config, actions } = sources;
  const { strings } = config;
  const treeId = NAV_TREE_IDS[name];
  const pinned = name === "pinned";
  const heading = h("button", {
    type: "button",
    id: `${treeId}-heading`,
    "aria-controls": treeId,
    class: cn(navSectionHeading, focusRing),
  });
  const multiselect = name === "cards";
  const tree = h("div", {
    id: treeId,
    role: "tree",
    "aria-label": title,
    "aria-multiselectable": multiselect ? "true" : null,
    class: treeList,
  });
  const treePlace = placed(tree);
  /**
   * The shell selection (spec 05-shell §2.3, decision 157): Cards only, among one parent's rows.
   */
  const select = (id: CardId, gesture: SelectGesture) =>
    selectRow({ store: sources.store, registry }, shownRows, id, gesture);
  const element = h(
    "section",
    { "aria-labelledby": `${treeId}-label`, class: "mt-2 first:mt-0" },
    h("h2", { id: `${treeId}-label` }, heading),
    treePlace.node(),
  );
  const place = placed(element);
  const rows = new Map<string, RowElement>();
  let shownRows: readonly TreeRow[] = [];
  let activeId: CardId | undefined;
  let lastFocus: CardId | undefined;
  let collapsed = false;
  let lastState: WorkspaceState | undefined;

  const drawRow = (
    row: RowElement,
    data: TreeRow,
    root: CardNode,
    current: boolean,
    tab: boolean,
  ) => {
    const { node, level, expanded } = data;
    const bin = name === "pinned" ? selectInBin(root, node.id) : undefined;
    const inTrash = bin === "trash" ? strings.inTrash : bin === "archive" ? strings.inArchive : "";
    const selected = multiselect && (lastState?.ui.selection?.includes(node.id) ?? false);
    const badge = badgeOf(selectSummary(root, node.id));
    setAttrs(row, {
      "aria-selected": multiselect ? String(selected) : null,
      "aria-level": level,
      "aria-setsize": data.setSize,
      "aria-posinset": data.posInSet,
      "aria-expanded": expanded === undefined ? null : String(expanded),
      "aria-current": current ? "page" : null,
      title: selectHomePath(root, node.id),
      tabindex: tab ? 0 : -1,
      class: treeRow(current, selected),
    });
    row.style.paddingLeft = `${String(treeRowIndent(level))}px`;
    const drawn = JSON.stringify([
      node.title,
      expanded,
      typeIconRef(node),
      data.parentId,
      inTrash,
      badge,
    ]);
    if (row.chlorofilDrawn === drawn) return;
    row.chlorofilDrawn = drawn;
    const toggles = name === "cards" && expanded !== undefined && data.parentId !== undefined;
    const chevron = toggles
      ? h(
          "span",
          { "aria-hidden": "true", "data-tree-chevron": "", class: treeChevron },
          iconElement(
            { name: "chevron-right" },
            iconResolver,
            TREE_CONTROL_ICON,
            cn("transition-transform", expanded && "rotate-90"),
          ),
        )
      : h("span", { "aria-hidden": "true", class: treeChevronSpace });
    chevron.addEventListener("click", (event) => {
      event.stopPropagation();
      if (toggles) call(registry, "ui.tree.setExpanded", { cardId: node.id, expanded: !expanded });
    });
    const more = actions
      ? h(
          "button",
          {
            type: "button",
            tabindex: -1,
            "aria-hidden": "true",
            "data-row-menu": "",
            title: strings.cardActions,
            class: treeRowMenu,
          },
          iconElement({ name: "ellipsis-vertical" }, iconResolver, TREE_CONTROL_ICON),
        )
      : null;
    more?.addEventListener("click", (event) => {
      event.stopPropagation();
      actions?.openMenu({ cardId: node.id, opener: row, trigger: "context", pinned });
    });
    row.replaceChildren(
      chevron,
      iconElement(typeIconRef(node), iconResolver, 16, "text-muted-foreground"),
      h(
        "span",
        { class: cn("min-w-0 flex-1 truncate", inTrash && "text-muted-foreground") },
        node.title,
        inTrash ? h("span", { class: "ml-1.5 text-xs leading-4" }, `· ${inTrash}`) : null,
      ),
      ...(badge
        ? [
            h(
              "span",
              {
                "data-summary-badge": "",
                title: badge.text,
                class: cn(summaryBadge, summaryBadgeTone[badge.tone]),
              },
              badge.text,
            ),
          ]
        : []),
      ...(more ? [more] : []),
    );
  };

  const makeRow = (id: string): RowElement => {
    const row: RowElement = h("div", { role: "treeitem", "data-tree-id": id });
    row.addEventListener("click", (event) => {
      const data = shownRows.find((r) => r.node.id === id);
      const modified = event.ctrlKey || event.metaKey || event.shiftKey;
      if (multiselect && modified && data?.parentId !== undefined) {
        event.preventDefault();
        select(id, event.shiftKey ? "range" : "toggle");
        return;
      }
      activate(id);
    });
    if (actions) {
      contextMenuTriggers(row, (opener, at) =>
        actions.openMenu({ cardId: id, opener, trigger: "context", pinned, ...(at ? { at } : {}) }),
      );
    }
    row.addEventListener("focus", () => {
      activeId = id;
    });
    return row;
  };

  const draw = (state: WorkspaceState, shows: boolean) => {
    lastState = state;
    collapsed = state.ui.collapsedSections?.includes(name) ?? false;
    const all = shows ? rowsOf(state) : [];
    place.show(!hideEmpty || all.length > 0);
    setAttrs(heading, { "aria-expanded": String(!collapsed) });
    heading.replaceChildren(
      iconElement(
        { name: "chevron-down" },
        iconResolver,
        12,
        cn("shrink-0 transition-transform", collapsed && "-rotate-90"),
      ),
      title,
    );
    treePlace.show(!collapsed);
    const refocused = state.ui.focusId !== lastFocus;
    if (refocused) {
      lastFocus = state.ui.focusId;
      activeId = lastFocus;
    }
    shownRows = collapsed ? [] : all;
    const tabbable = tabbableRowId(shownRows, state.tree, activeId ?? state.ui.focusId);
    reconcile(
      tree,
      shownRows.map((r) => r.node.id),
      rows,
      makeRow,
    );
    for (const data of shownRows) {
      const row = rows.get(data.node.id);
      if (row) {
        const current = data.node.id === state.ui.focusId;
        drawRow(row, data, state.tree, current, data.node.id === tabbable);
      }
    }
    if (refocused) rows.get(state.ui.focusId)?.scrollIntoView({ block: "nearest" });
  };

  tree.addEventListener("keydown", (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-tree-id]") : null;
    const row = shownRows.find((r) => r.node.id === target?.getAttribute("data-tree-id"));
    if (!row) return;
    if (name === "pinned" && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey) {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      const index = shownRows.indexOf(row) + (event.key === "ArrowUp" ? -1 : 1);
      if (index >= 0) call(registry, "ui.pins.move", { cardId: row.node.id, index });
      requestAnimationFrame(() => rows.get(row.node.id)?.focus());
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const shiftOnly = event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey;
    if (multiselect && shiftOnly && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      extendRowSelection(
        { store: sources.store, registry },
        shownRows,
        row,
        event.key === "ArrowUp" ? -1 : 1,
        (next) => {
          activeId = next;
          rows.get(next)?.focus();
        },
      );
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (!plain(event)) return;
    const action = treeKeyAction(shownRows, row, event.key, multiselect);
    if (!action) return;
    if (action.kind === "move") {
      if (action.id !== undefined) {
        activeId = action.id;
        if (lastState) draw(lastState, true);
        rows.get(action.id)?.focus();
      }
    } else if (action.kind === "toggle") {
      call(registry, "ui.tree.setExpanded", { cardId: action.id, expanded: action.expanded });
    } else if (action.kind === "select") {
      select(action.id, "toggle");
    } else {
      activate(action.id);
    }
    event.preventDefault();
    event.stopPropagation();
  });
  heading.addEventListener("click", () =>
    call(registry, "ui.panel.setSection", { section: name, collapsed: !collapsed }),
  );
  return { tree, heading, draw, place };
}

/**
 * The panel: `<div id="chlorofil-nav-panel">` (kept while hidden, the toggles' `aria-controls`
 * target) holding a `<nav>` with the Hide button, "Jump to…" and the sections while it shows. It
 * is as wide as the device's `ui.panelWidth` (288px at first), resized by the `separator` on its
 * right edge (decision 206, shell-common's `attachResizeHandle`): a drag previews live and saves
 * once on release. The view, the width, the hide reasons and where focus goes on open and hide are
 * the panel controller's (shell-common/panelController.ts); this part draws its snapshot and
 * forwards the events.
 */
export function navPanel(
  sources: PanelSources & {
    panelController: PanelController;
    /** The card menu: one a row opened closes as the panel hides. */
    cardMenu: Pick<CardMenuController<HTMLElement>, "snapshot" | "close">;
  },
): Part {
  const { store, registry, panel, layout, config, iconResolver, focusStage } = sources;
  const controller = sources.panelController;
  const { strings } = config;
  const container = h("div", { id: NAV_PANEL_ID });
  const scrim = h("div", {
    "aria-hidden": "true",
    "data-panel-scrim": "",
    class: "fixed inset-0 z-40 bg-black/50 sm:hidden",
  });
  scrim.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    controller.toggle(false);
  });
  const scrimPlace = placed(scrim);
  const hide = iconButton(
    {
      icon: "panel-left-close",
      label: strings.hidePanel,
      onClick: () => controller.toggle(panel.get().peek && !panel.get().open),
    },
    iconResolver,
  );
  const jump = h(
    "button",
    {
      type: "button",
      "aria-keyshortcuts": modKeyShortcut("K"),
      class: cn(
        "flex w-full items-center gap-2 rounded-sm border border-border bg-background px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-input hover:text-foreground",
        focusRing,
      ),
    },
    iconElement({ name: "search" }, iconResolver, 14),
    h("span", { class: "min-w-0 flex-1 truncate text-left" }, strings.jumpShort),
    h("kbd", { "aria-hidden": "true", class: "shrink-0 font-sans text-xs" }, modKeyHint("K")),
  );
  jump.addEventListener("click", () => call(registry, "ui.switcher.open"));

  const activate = (id: CardId) => controller.activate(id, sources.navigate);
  const cards = section(
    sources,
    "cards",
    strings.cardsSection,
    (state) => selectVisibleTreeRows(state.tree, state.ui.expandedRows),
    activate,
    false,
  );
  const sections = [
    section(sources, "pinned", strings.pinnedSection, selectPinnedRows, activate, true),
    section(sources, "recent", strings.recentSection, selectRecentRows, activate, true),
    cards,
  ];
  const nav = h(
    "nav",
    { "aria-label": strings.workspaceNav, class: "flex min-h-0 flex-1 flex-col" },
    h(
      "div",
      {
        class: cn("flex shrink-0 items-center gap-1 px-2 pt-2", !sources.header && "justify-end"),
      },
      sources.header,
      hide.element,
    ),
    h("div", { class: "shrink-0 px-2 py-2" }, jump),
    h(
      "div",
      { class: cn("min-h-0 flex-1 overflow-y-auto mr-2 px-1 pb-2", scrollArea) },
      ...sections.map((s) => s.place.node()),
    ),
  );
  const resize = h("div", {
    role: "separator",
    "aria-orientation": "vertical",
    "aria-label": strings.resizePanel,
    "aria-valuemin": String(PANEL_WIDTH.min),
    "aria-valuemax": String(PANEL_WIDTH.max),
    tabindex: "0",
    "data-panel-resize": "",
    class: panelResizeHandle,
  });
  container.append(nav, resize);
  const showWidth = () => {
    const { width } = controller.snapshot();
    container.style.setProperty(PANEL_WIDTH_VAR, `${String(width)}px`);
    resize.setAttribute("aria-valuenow", String(width));
  };
  const detachResize = attachResizeHandle(resize, {
    range: PANEL_WIDTH,
    edge: "right",
    width: () => store.getState().ui.panelWidth ?? PANEL_WIDTH.initial,
    draft: controller.draftWidth,
    commit: controller.commitWidth,
  });
  showWidth();

  const drawTrees = () => {
    const state = store.getState();
    const shows = panel.get().visible;
    for (const each of sections) each.draw(state, shows);
  };

  container.addEventListener("focusin", controller.focusIn);
  container.addEventListener("focusout", (event) => {
    if (!(event.relatedTarget instanceof Node && container.contains(event.relatedTarget))) {
      controller.focusOut();
    }
  });

  const drawFrame = () => {
    const view = panel.get();
    const docked = view.mode === "docked" && view.open;
    const belowTopBar = selectShellLayout(store.getState(), layout) === "classic";
    const leaving =
      !container.hidden && !view.visible && container.dataset["panelMode"] === "overlay"
        ? captureExit(container, false)
        : null;
    setAttrs(container, {
      hidden: !view.visible,
      "data-panel-mode": docked ? "docked" : "overlay",
      "data-peek": view.peek,
      class: navPanelFrame(view.visible, docked, belowTopBar),
    });
    const peeking = view.peek && !view.open;
    hide.setLabel(
      peeking ? strings.keepPanelOpen : strings.hidePanel,
      peeking ? "panel-left-open" : "panel-left-close",
    );
    scrimPlace.show(view.floating && !view.peek);
    leaving?.();
  };

  const focus: PanelFocus = {
    intoPanel: () => {
      const target =
        cards.tree.querySelector<HTMLElement>('[aria-current="page"]') ??
        cards.tree.querySelector<HTMLElement>('[tabindex="0"]') ??
        cards.heading;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest" });
    },
    toStage: (nextFrame) => {
      if (nextFrame) requestAnimationFrame(focusStage);
      else focusStage();
    },
    capture: deepActiveElement,
    restore: (captured) => {
      if (!(captured instanceof HTMLElement) || captured === document.body) return false;
      if (!captured.isConnected) return false;
      captured.focus();
      return true;
    },
    lost: () => nothingFocused() || container.contains(deepActiveElement()),
    closeOrphanMenu: () => {
      const { request } = sources.cardMenu.snapshot();
      if (!request) return false;
      if (request.opener.isConnected && !container.contains(request.opener)) return false;
      sources.cardMenu.close();
      return true;
    },
  };
  let drawn = controller.snapshot();
  const onChange = () => {
    const previous = drawn;
    drawn = controller.snapshot();
    if (drawn.width !== previous.width) showWidth();
    if (drawn.view === previous.view) return;
    drawFrame();
    drawTrees();
    controller.settle(focus);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!panel.get().floating) return;
    const inside = event
      .composedPath()
      .some(
        (target) =>
          target === container ||
          target === scrim ||
          (target instanceof Element && target.matches(NOT_OUTSIDE)),
      );
    if (!inside) controller.pressOutside();
  };
  document.addEventListener("pointerdown", onPointerDown, true);
  const offPeek = createHoverPeek(panel, {
    isInside: (target) => container.contains(target),
    hasFocus: controller.hasFocus,
    blocked: () => sources.peekBlocked?.() ?? false,
  });

  drawFrame();
  drawTrees();
  const element = h("div", { class: "contents" }, scrimPlace.node(), container);
  const offPanel = controller.subscribe(onChange);
  const stopMotion = sections.map((each) => cardMotion(each.tree));
  let seen: readonly unknown[] = [];
  const offTree = store.subscribe((state) => {
    const { ui } = state;
    const next = [
      state.tree,
      ui.focusId,
      ui.expandedRows,
      ui.collapsedSections,
      ui.pinned,
      ui.recent,
      ui.selection,
    ];
    if (next.every((value, i) => value === seen[i])) return;
    seen = next;
    drawTrees();
  });
  return {
    element,
    dispose: () => {
      offPanel();
      for (const stop of stopMotion) stop();
      offTree();
      offPeek();
      detachResize();
      document.removeEventListener("pointerdown", onPointerDown, true);
    },
  };
}
