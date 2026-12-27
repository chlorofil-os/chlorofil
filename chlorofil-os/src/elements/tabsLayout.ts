/**
 * The `tabs` layout of the Web Components shell (spec 03-views §3.1, 10-shell-conformance §3.6,
 * plan decisions 245–247): a tablist strip with roving tabindex, close buttons, Plus new-tab button
 * and "+N" overflow, and the active child's view in the tabpanel.
 */
import {
  type CardId,
  DOCK_TYPE,
  isLeafType,
  type LayoutSpec,
  selectDisplayNumber,
  selectDockSlot,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { cn } from "@/lib/cn";
import {
  badge,
  badgeTone,
  nestRing,
  tabCloseButton,
  tabItem,
  tabItemActive,
  tabListStrip,
  tabMeasureRow,
  tabMoreButton,
  tabPanel,
  tabsCard,
  TABS_LAYOUT_HOST,
} from "@/shell-common/classes";
import {
  type AddEntry,
  addChoices,
  addEntries,
  templateChoices,
  toolbarModel,
} from "@/shell-common/controls";
import { h, iconButton, iconElement, setAttrs } from "@/shell-common/dom";
import { addFromFile } from "@/shell-common/files";
import { typeIconRef } from "@/shell-common/icons";
import { runLayoutCall } from "@/shell-common/layouts";
import { fill } from "@/shell-common/strings";
import {
  activateTabCall,
  closeTabCalls,
  nextTabId,
  partitionTabs,
  type TabItem,
  tabsModelOf,
  tabsThatFit,
} from "@/shell-common/tabsLayout";
import { viewSourceOf } from "@/shell-common/viewMount";
import { tileDrag } from "./drag";
import type { LayoutHost } from "./layout";
import { contextMenuTriggers, openListMenu, openOnArrows } from "./menu";

let tabsUid = 0;

/** The mounted `tabs` layout controller. */
export interface TabsLayoutHandle {
  readonly element: HTMLElement;
  readonly draw: (state: WorkspaceState) => void;
  readonly dispose: () => void;
}

/**
 * Mounts the `tabs` layout for `ownerId` and returns its root element, store-driven redraw and
 * teardown.
 */
export function createTabsLayout(options: {
  readonly ownerId: CardId;
  readonly spec: LayoutSpec;
  readonly host: LayoutHost;
}): TabsLayoutHandle {
  const { ownerId, spec, host } = options;
  const { store, registry, config, iconResolver, actions, drag } = host;
  const { strings } = config;
  const baseId = `chlorofil-tabs-${++tabsUid}`;
  const panelId = `${baseId}-panel`;

  const root = h("div", { class: tabsCard });
  const strip = h("div", {
    role: "tablist",
    "data-tab-strip": "",
    "aria-orientation": "horizontal",
    class: tabListStrip,
  });
  const measureRow = h("div", { "aria-hidden": "true", class: tabMeasureRow });
  const addWrap = h("span", { class: "mb-1 shrink-0" });
  const moreBtn = h("button", {
    type: "button",
    "aria-haspopup": "menu",
    "aria-expanded": "false",
    class: tabMoreButton,
  });
  const panel = h("div", { id: panelId, "data-tab-panel": "", class: tabPanel });
  root.append(panel);

  let maxVisible = Number.POSITIVE_INFINITY;
  let pendingAdd: ReadonlySet<string> | null = null;
  let lastState = store.getState();
  let lastVisible: readonly TabItem[] = [];
  let lastOverflow: readonly TabItem[] = [];
  let lastItems: readonly TabItem[] = [];
  let lastBare = true;
  let measureKey = "";
  let measureQueued = false;
  let shownTarget: { readonly id: CardId | undefined; readonly view: unknown } | null = null;
  let stopView: () => void = () => undefined;

  const tabs = new Map<
    CardId,
    {
      readonly element: HTMLElement;
      readonly update: (tab: TabItem, number: string) => void;
      readonly dispose: () => void;
    }
  >();

  const activateTab = (tab: TabItem) => {
    const owner = selectNode(store.getState().tree, ownerId);
    if (owner) void runLayoutCall(registry, strings, activateTabCall(owner, tab));
  };

  const closeTab = (tab: TabItem) => {
    const owner = selectNode(store.getState().tree, ownerId);
    if (!owner) return;
    void (async () => {
      for (const call of closeTabCalls(owner, tab)) {
        if (!(await runLayoutCall(registry, strings, call))) return;
      }
    })();
  };

  const runAdd = (entry: AddEntry) => {
    pendingAdd = new Set(lastItems.map((item) => item.id));
    if (actions) {
      actions.add(ownerId, entry);
      return;
    }
    if (entry.upload) {
      addFromFile(registry, strings, ownerId, entry.type);
    } else if (entry.templateId !== undefined) {
      void registry.callTool(
        "workspace.template.use",
        { templateId: entry.templateId, parentId: ownerId },
        "ui",
      );
    } else if (entry.picker) {
      void registry.callTool("ui.linkPicker.open", { parentId: ownerId }, "ui");
    } else {
      void registry.callTool(
        "workspace.card.create",
        { parentId: ownerId, type: entry.type },
        "ui",
      );
    }
  };

  const openAdd = (focusLast: boolean) => {
    const tree = store.getState().tree;
    const owner = selectNode(tree, ownerId);
    if (!owner) return;
    const types = addChoices(registry, owner).types;
    const entries = addEntries(registry, strings, owner, types, tree);
    if (entries.length > 1) {
      const label = addBtn.element.getAttribute("aria-label") ?? strings.addCard;
      const items = entries.map((entry) => ({ ...entry, onSelect: () => runAdd(entry) }));
      openListMenu(addBtn.element, label, items, iconResolver, { focusLast });
    } else if (entries[0]) {
      runAdd(entries[0]);
    }
  };
  const addBtn = iconButton(
    {
      icon: "plus",
      label: strings.addCard,
      size: "xs",
      attrs: { "aria-haspopup": "menu", "aria-expanded": "false" },
      onClick: () => openAdd(false),
    },
    iconResolver,
  );
  openOnArrows(addBtn.element, openAdd);
  addWrap.append(addBtn.element);

  const openMore = (focusLast: boolean) => {
    if (lastOverflow.length === 0) return;
    openListMenu(
      moreBtn,
      fill(strings.tabsMore, { n: lastOverflow.length }),
      lastOverflow.map((tab) => ({ label: tab.title, onSelect: () => activateTab(tab) })),
      iconResolver,
      { align: "end", focusLast },
    );
  };
  moreBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    openMore(false);
  });
  openOnArrows(moreBtn, openMore);

  strip.addEventListener("keydown", (event) => {
    const target =
      event.target instanceof HTMLElement
        ? event.target.closest<HTMLElement>('[role="tab"]')
        : null;
    if (!target) return;
    const currentId = target.getAttribute("data-layout-item");
    if (!currentId) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      const prevId = nextTabId(lastVisible, currentId, "prev");
      if (prevId) strip.querySelector<HTMLElement>(`[data-layout-item="${prevId}"]`)?.focus();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      const nextId = nextTabId(lastVisible, currentId, "next");
      if (nextId) strip.querySelector<HTMLElement>(`[data-layout-item="${nextId}"]`)?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      const homeId = nextTabId(lastVisible, currentId, "home");
      if (homeId) strip.querySelector<HTMLElement>(`[data-layout-item="${homeId}"]`)?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      const endId = nextTabId(lastVisible, currentId, "end");
      if (endId) strip.querySelector<HTMLElement>(`[data-layout-item="${endId}"]`)?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      if (event.target instanceof HTMLElement && event.target.closest("[data-tab-close]")) return;
      event.preventDefault();
      const tab = lastVisible.find((item) => item.id === currentId);
      if (tab) activateTab(tab);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      const tab = lastVisible.find((item) => item.id === currentId);
      if (tab) closeTab(tab);
    }
  });

  const makeTab = (initial: TabItem) => {
    let current = initial;
    const el = h("div", {
      id: `${baseId}-tab-${initial.id}`,
      role: "tab",
      "data-card-id": initial.targetId,
      "data-layout-item": initial.id,
      "aria-controls": panelId,
    });
    const iconBox = h("span", { class: "contents" });
    const numberBox = h("span", {
      "data-card-number": "",
      class: cn(badge, badgeTone.subtle),
    });
    const titleEl = h("span", { class: "min-w-0 truncate" });
    const closeBtn = iconButton(
      {
        icon: "x",
        size: "xs",
        label: strings.closeTab,
        className: tabCloseButton,
        attrs: { tabindex: "-1", "data-tab-close": "" },
        onClick: () => closeTab(current),
      },
      iconResolver,
    );
    el.append(iconBox, numberBox, titleEl, closeBtn.element);
    el.addEventListener("click", () => activateTab(current));

    const offMenu = actions
      ? contextMenuTriggers(el, (opener, at) =>
          actions.openMenu({
            cardId: current.targetId,
            opener,
            trigger: "context",
            ...(at ? { at } : {}),
          }),
        )
      : undefined;
    const dragWire = drag
      ? tileDrag(drag, el, initial.id, {
          where: {
            ring: el,
            ringClasses: nestRing,
            trash: el,
            trashClasses: "",
            tint: h("span"),
            tintLabel: "",
          },
          docked: () => selectDockSlot(store.getState(), initial.id) !== undefined,
        })
      : undefined;

    const update = (tab: TabItem, number: string) => {
      current = tab;
      setAttrs(el, {
        "data-card-id": tab.targetId,
        "aria-selected": tab.active ? "true" : "false",
        tabindex: tab.active ? "0" : "-1",
      });
      el.className = cn(tabItem, tab.active && tabItemActive);
      const ref = typeIconRef(tab.targetNode);
      const iconKey = JSON.stringify(ref);
      if (iconBox.dataset["icon"] !== iconKey) {
        iconBox.dataset["icon"] = iconKey;
        iconBox.replaceChildren(iconElement(ref, iconResolver, 16, "shrink-0"));
      }
      numberBox.textContent = number;
      numberBox.hidden = !number;
      titleEl.textContent = tab.title;
      dragWire?.refresh();
    };

    const dispose = () => {
      offMenu?.();
      dragWire?.dispose();
      el.remove();
    };

    return { element: el, update, dispose };
  };

  const placeStrip = (elements: readonly Element[]) => {
    let at: ChildNode | null = strip.firstChild;
    for (const element of elements) {
      if (element === at) at = at.nextSibling;
      else strip.insertBefore(element, at);
    }
    while (at) {
      const next: ChildNode | null = at.nextSibling;
      at.remove();
      at = next;
    }
  };

  const measure = () => {
    if (lastBare || !strip.isConnected || strip.clientWidth <= 0) return;
    const cells = Array.from(measureRow.children) as HTMLElement[];
    const more = cells.pop();
    const style = getComputedStyle(strip);
    const gap = parseFloat(style.columnGap) || 0;
    const plus = addWrap.isConnected ? addWrap.offsetWidth + gap : 0;
    const available =
      strip.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - plus;
    const next = tabsThatFit(
      cells.map((cell) => cell.offsetWidth),
      available,
      (more?.offsetWidth ?? 0) + gap,
      gap,
    );
    if (next !== maxVisible) {
      maxVisible = next;
      draw(lastState);
    }
  };

  const observer = new ResizeObserver(measure);
  observer.observe(strip);

  const draw = (state: WorkspaceState) => {
    lastState = state;
    const owner = selectNode(state.tree, ownerId);
    const model = owner ? tabsModelOf(state.tree, owner) : null;
    const items = model?.items ?? [];
    lastItems = items;

    if (pendingAdd && owner) {
      const fresh = items.find((item) => !pendingAdd?.has(item.id));
      if (fresh) {
        pendingAdd = null;
        queueMicrotask(() => void runLayoutCall(registry, strings, activateTabCall(owner, fresh)));
      }
    }

    root.className = owner?.type === DOCK_TYPE ? TABS_LAYOUT_HOST : tabsCard;
    const bare = owner?.type === DOCK_TYPE && items.length === 1;
    lastBare = bare;

    const addModel =
      owner && owner.type !== DOCK_TYPE && spec.options?.newTab !== false
        ? toolbarModel(registry, strings, owner, "full", actions?.shareTool()).add
        : null;
    const addShown = addModel?.shown ?? false;
    if (owner && addModel && addShown) {
      addBtn.setLabel(addModel.label);
      addBtn.setReason(addModel.reason);
      const many = addModel.types.length + templateChoices(registry, owner, state.tree).length > 1;
      if (many !== addBtn.element.hasAttribute("aria-haspopup")) {
        setAttrs(addBtn.element, {
          "aria-haspopup": many ? "menu" : null,
          "aria-expanded": many ? "false" : null,
        });
      }
    }

    const partitioned = partitionTabs(items, maxVisible);
    const visible = partitioned.visible;
    const overflow = partitioned.overflow;
    lastVisible = visible;
    lastOverflow = overflow;

    if (bare) {
      strip.remove();
    } else {
      if (strip.parentElement !== root) root.prepend(strip);
      const visibleIds = new Set(visible.map((tab) => tab.id));
      for (const [id, slot] of tabs) {
        if (!visibleIds.has(id)) {
          slot.dispose();
          tabs.delete(id);
        }
      }
      const stripChildren: Element[] = visible.map((tab) => {
        let slot = tabs.get(tab.id);
        if (!slot) {
          slot = makeTab(tab);
          tabs.set(tab.id, slot);
        }
        slot.update(tab, selectDisplayNumber(state.tree, tab.targetId));
        return slot.element;
      });
      if (addShown) stripChildren.push(addWrap);
      if (overflow.length > 0) {
        moreBtn.textContent = `+${overflow.length}`;
        setAttrs(moreBtn, {
          "data-tab-more": String(overflow.length),
          "aria-label": fill(strings.tabsMore, { n: overflow.length }),
        });
        stripChildren.push(moreBtn);
      }
      const nextKey = `${items
        .map((tab) => `${tab.id}:${tab.title}:${selectDisplayNumber(state.tree, tab.targetId)}`)
        .join("|")}#${addShown ? "add" : ""}`;
      if (nextKey !== measureKey) {
        measureKey = nextKey;
        measureRow.replaceChildren(
          ...items.map((tab) => {
            const num = selectDisplayNumber(state.tree, tab.targetId);
            return h(
              "span",
              { class: tabItem },
              iconElement(typeIconRef(tab.targetNode), iconResolver, 16, "shrink-0"),
              num ? h("span", { class: cn(badge, badgeTone.subtle) }, num) : null,
              h("span", { class: "min-w-0 truncate" }, tab.title),
              h("span", { class: "-mr-1 h-6 w-6 shrink-0" }),
            );
          }),
          h("span", { class: tabMoreButton }, `+${items.length}`),
        );
        if (!measureQueued) {
          measureQueued = true;
          queueMicrotask(() => {
            measureQueued = false;
            measure();
          });
        }
      }
      stripChildren.push(measureRow);
      placeStrip(stripChildren);
    }

    const activeTabElId = model?.activeItem ? `${baseId}-tab-${model.activeItem.id}` : null;
    setAttrs(panel, {
      role: bare ? null : "tabpanel",
      "aria-labelledby": bare ? null : activeTabElId,
      tabindex: bare ? null : "0",
      "data-tab-panel": model?.activeTargetId ?? "",
    });
    const target = model?.activeTargetNode;
    const size = target && isLeafType(target.type) ? "thumbnail" : "full";
    const source = target && viewSourceOf(target, size, strings);
    const view = source?.kind === "view" ? source.lazy : source?.kind;
    if (!shownTarget || shownTarget.id !== target?.id || shownTarget.view !== view) {
      stopView();
      stopView = () => undefined;
      shownTarget = { id: target?.id, view };
      panel.replaceChildren();
      if (target) {
        stopView = host.view(panel, target.id, size);
      } else {
        panel.append(
          h(
            "div",
            { class: "py-8 text-center text-sm text-muted-foreground" },
            strings.containerEmpty,
          ),
        );
      }
    }
  };

  return {
    element: root,
    draw,
    dispose: () => {
      observer.disconnect();
      stopView();
      for (const slot of tabs.values()) slot.dispose();
      tabs.clear();
      root.remove();
    },
  };
}
