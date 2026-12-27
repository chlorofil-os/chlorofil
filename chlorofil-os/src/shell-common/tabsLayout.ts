/**
 * Tabs layout model and helpers (spec 03-views §3.1, 05-shell §1.4, plan decisions 245–247):
 * - `tabsModelOf`: resolves tab items, active tab and target card nodes.
 * - `resolveTabTarget`: resolves a link tab's target node for mounting in `tabpanel`.
 * - `nextTabId`: roving tabindex keyboard navigation across tabs.
 * - `nextActiveAfterClose`: selects the right neighbour, else left, when closing the active tab.
 * - `partitionTabs`: splits tabs into visible strip and "+N" overflow menu.
 * - `tabsThatFit`: how many measured tabs fit beside the "+N" button.
 * - `activateTabCall` / `closeTabCalls`: tool calls to activate or close/undock a tab.
 */
import {
  type CardId,
  type CardLayoutOptions,
  type CardNode,
  DOCK_TYPE,
  isPlainObject,
  type JsonObject,
  LINK_TYPE,
  linkTargetId,
  liveChildren,
  selectNode,
} from "@/core";

/** One item in the tabs layout strip (spec 03-views §3.1, 10-shell-conformance §3.6). */
export interface TabItem {
  readonly id: CardId;
  readonly targetId: CardId;
  readonly title: string;
  readonly active: boolean;
  readonly isLink: boolean;
  readonly node: CardNode;
  readonly targetNode: CardNode;
}

/** The model for a tabs layout: items, active tab and active target (spec 03-views §3.1). */
export interface TabsModel {
  readonly containerId: CardId;
  readonly items: readonly TabItem[];
  readonly activeId: CardId | null;
  readonly activeItem: TabItem | null;
  readonly activeTargetId: CardId | null;
  readonly activeTargetNode: CardNode | null;
}

/**
 * Resolves the target card of `tabNode` (spec 03-views §3.1, plan decision 246):
 * for a link card, looks up its target card in `tree`; falls back to `tabNode` itself.
 */
export function resolveTabTarget(tree: CardNode, tabNode: CardNode): CardNode {
  if (tabNode.type === LINK_TYPE) {
    const targetId = linkTargetId(tabNode);
    if (targetId) {
      const target = selectNode(tree, targetId);
      if (target) return target;
    }
  }
  return tabNode;
}

/**
 * Computes the tabs model for `container` (spec 03-views §3.1, plan decisions 245–247).
 * Tabs default to the first child; the container's own `layoutOptions.active` overrides it, and
 * `options?.active` only for a container without `layoutOptions` (a layout's spec is not remounted
 * when only `active` changes, so its options may hold an older one).
 * For dock cards, each child is a link card pointing to a target card.
 */
export function tabsModelOf(
  tree: CardNode,
  container: CardNode,
  options?: { readonly active?: CardId },
): TabsModel {
  const children = liveChildren(container);
  const own = (container.data as { layoutOptions?: CardLayoutOptions } | undefined)?.layoutOptions;
  const activeOverride = own ? own.active : options?.active;
  const items: TabItem[] = [];
  let activeItem: TabItem | null = null;
  let firstItem: TabItem | null = null;

  for (const child of children) {
    const isLink = child.type === LINK_TYPE;
    const targetNode = isLink ? resolveTabTarget(tree, child) : child;
    const targetId = targetNode.id;
    const title = targetNode.title || child.title;
    const isActive = activeOverride
      ? child.id === activeOverride || targetId === activeOverride
      : false;
    const item: TabItem = {
      id: child.id,
      targetId,
      title,
      active: isActive,
      isLink,
      node: child,
      targetNode,
    };
    firstItem ??= item;
    if (isActive) activeItem ??= item;
    items.push(item);
  }

  const resolvedActive = activeItem ?? firstItem;
  const finalItems = items.map((it) =>
    it === resolvedActive
      ? it.active
        ? it
        : { ...it, active: true }
      : it.active
        ? { ...it, active: false }
        : it,
  );
  const activeFinal = resolvedActive
    ? (finalItems.find((it) => it.id === resolvedActive.id) ?? null)
    : null;

  return {
    containerId: container.id,
    items: finalItems,
    activeId: activeFinal?.id ?? null,
    activeItem: activeFinal,
    activeTargetId: activeFinal?.targetId ?? null,
    activeTargetNode: activeFinal?.targetNode ?? null,
  };
}

/**
 * Computes the next tab ID for roving tabindex keyboard navigation (spec 03-views §3.1).
 * "prev" / "next" wrap around; "home" goes to first, "end" to last.
 */
export function nextTabId(
  items: readonly TabItem[],
  currentId: CardId,
  direction: "prev" | "next" | "home" | "end",
): CardId | null {
  if (items.length === 0) return null;
  const index = items.findIndex((it) => it.id === currentId || it.targetId === currentId);
  if (direction === "home") return items[0]?.id ?? null;
  if (direction === "end") return items[items.length - 1]?.id ?? null;
  if (index === -1) return items[0]?.id ?? null;
  if (direction === "prev") {
    const prevIndex = (index - 1 + items.length) % items.length;
    return items[prevIndex]?.id ?? null;
  }
  const nextIndex = (index + 1) % items.length;
  return items[nextIndex]?.id ?? null;
}

/**
 * Computes the next active tab ID when `closingId` is closed (spec 03-views §3.1).
 * If `closingId` is not the active tab, the active tab remains unchanged.
 * If `closingId` is active, activates the right neighbour, else the left.
 * Returns null if no tabs remain.
 */
export function nextActiveAfterClose(items: readonly TabItem[], closingId: CardId): CardId | null {
  const remaining = items.filter((it) => it.id !== closingId && it.targetId !== closingId);
  if (remaining.length === 0) return null;
  const index = items.findIndex((it) => it.id === closingId || it.targetId === closingId);
  if (index === -1) {
    const active = items.find((it) => it.active);
    return active?.id ?? remaining[0]?.id ?? null;
  }
  const closingItem = items[index];
  if (!closingItem?.active) {
    const active = remaining.find((it) => it.active);
    return active?.id ?? remaining[0]?.id ?? null;
  }
  if (index < items.length - 1) {
    const next = items[index + 1];
    if (next) return next.id;
  }
  if (index > 0) {
    const prev = items[index - 1];
    if (prev) return prev.id;
  }
  return remaining[0]?.id ?? null;
}

/**
 * Partitions tabs into visible tabs and overflow "+N" tabs (spec 03-views §3.1).
 * If total tabs <= visibleCount, all tabs are visible.
 * Otherwise, visible tabs are the first visibleCount items, and the rest go to overflow.
 * The active tab is ensured to be in the visible set: if it would fall in overflow,
 * it is swapped with the last visible item.
 */
export function partitionTabs(
  items: readonly TabItem[],
  visibleCount: number,
): { readonly visible: readonly TabItem[]; readonly overflow: readonly TabItem[] } {
  if (items.length <= visibleCount || visibleCount <= 0) {
    return { visible: items, overflow: [] };
  }
  const visible = items.slice(0, visibleCount);
  const overflow = items.slice(visibleCount);
  const activeIndex = items.findIndex((it) => it.active);
  if (activeIndex >= visibleCount && activeIndex !== -1) {
    const activeItem = items[activeIndex];
    if (activeItem) {
      const lastVisible = visible[visibleCount - 1];
      if (lastVisible) {
        const nextVisible = [...visible.slice(0, visibleCount - 1), activeItem];
        const nextOverflow = overflow.map((it) => (it.id === activeItem.id ? lastVisible : it));
        return { visible: nextVisible, overflow: nextOverflow };
      }
    }
  }
  return { visible, overflow };
}

/**
 * How many tabs fit in a strip `available` px wide (spec 03-views §3.1, DS §3.12): all of them
 * when their `widths` and the `gap`s between them fit, else the most that fit beside the "+N"
 * button (`moreWidth`), at least one.
 */
export function tabsThatFit(
  widths: readonly number[],
  available: number,
  moreWidth: number,
  gap: number,
): number {
  const total = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);
  if (total <= available) return widths.length;
  let used = moreWidth;
  let count = 0;
  for (const w of widths) {
    used += w + gap;
    if (used > available) break;
    count += 1;
  }
  return Math.max(1, count);
}

/**
 * Creates the tool call to activate `tab` in `container` (spec 03-views §3.1, 07-commands §5.3).
 * For dock cards, invokes `ui.dock.activate` with `{ cardId: tab.targetId }`.
 * For normal containers, invokes `workspace.card.setData` updating `layoutOptions.active`.
 */
export function activateTabCall(
  container: CardNode,
  tab: TabItem,
): { readonly tool: string; readonly args: JsonObject } {
  if (container.type === DOCK_TYPE) {
    return {
      tool: "ui.dock.activate",
      args: { cardId: tab.targetId },
    };
  }
  const base: JsonObject = isPlainObject(container.data) ? (container.data as JsonObject) : {};
  const existing = isPlainObject(base["layoutOptions"]) ? base["layoutOptions"] : {};
  return {
    tool: "workspace.card.setData",
    args: {
      cardId: container.id,
      data: {
        ...base,
        layoutOptions: {
          ...existing,
          active: tab.id,
        },
      },
    },
  };
}

/**
 * The call that makes the card `addedId` Plus added to `containerId` its active tab (spec 03-views
 * §3.1, decision 263); undefined when it is not a tab there.
 */
export function activateAddedCall(
  tree: CardNode,
  containerId: CardId,
  addedId: CardId,
): ReturnType<typeof activateTabCall> | undefined {
  const container = selectNode(tree, containerId);
  const tab = container && tabsModelOf(tree, container).items.find((it) => it.id === addedId);
  return container && tab ? activateTabCall(container, tab) : undefined;
}

/**
 * The tool calls that close `tab` in `container`, in order (spec 03-views §3.1, decision 261).
 * A dock card: `ui.card.undock` with `{ cardId: tab.targetId }` (core activates the neighbour).
 * Else, when `tab` is the active one and not the first (whose right neighbour becomes the first,
 * the default), first `activateTabCall` on its right neighbour, else its left; then
 * `workspace.card.trash` with `{ cardId: tab.id }` (the shell's Delete, spec 05-shell §4.6); with
 * `layoutOptions.close` `delete`, then `workspace.card.delete` on the binned child (it deletes bin
 * items only).
 */
export function closeTabCalls(
  container: CardNode,
  tab: TabItem,
): readonly { readonly tool: string; readonly args: JsonObject }[] {
  if (container.type === DOCK_TYPE) {
    return [{ tool: "ui.card.undock", args: { cardId: tab.targetId } }];
  }
  const data = isPlainObject(container.data) ? (container.data as JsonObject) : {};
  const options = isPlainObject(data["layoutOptions"]) ? data["layoutOptions"] : {};
  const trash = { tool: "workspace.card.trash", args: { cardId: tab.id } };
  const children = liveChildren(container);
  const at = children.findIndex((c) => c.id === tab.id);
  const active = typeof options["active"] === "string" ? options["active"] : undefined;
  const isActive =
    active === undefined || !children.some((c) => c.id === active) ? at === 0 : active === tab.id;
  const next = isActive && at > 0 ? (children[at + 1] ?? children[at - 1]) : undefined;
  const activate = next ? [activateTabCall(container, { ...tab, id: next.id })] : [];
  return options["close"] === "delete"
    ? [...activate, trash, { tool: "workspace.card.delete", args: { cardId: tab.id } }]
    : [...activate, trash];
}
