/** Tabs layout: the model a shell draws and the calls a tab makes (spec 03-views §3.1). */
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
import type { ShellContext } from "./controller";
import { deleteToolFor } from "./controls";
import { runLayoutCall } from "./layouts";

/** A tool and its arguments. */
interface ToolCallArgs {
  readonly tool: string;
  readonly args: JsonObject;
}

/** The call to run just before a delete, read once it runs; undefined for none. */
export type BeforeDelete = () => ToolCallArgs | undefined;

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
interface TabsModel {
  readonly containerId: CardId;
  readonly items: readonly TabItem[];
  readonly activeId: CardId | null;
  readonly activeItem: TabItem | null;
  readonly activeTargetId: CardId | null;
  readonly activeTargetNode: CardNode | null;
}
/** The card a tab shows (spec 03-views §3.1): a link card's target while it is there, else itself. */
export function resolveTabTarget(tree: CardNode, tabNode: CardNode): CardNode {
  const targetId = tabNode.type === LINK_TYPE ? linkTargetId(tabNode) : undefined;
  return (targetId ? selectNode(tree, targetId) : undefined) ?? tabNode;
}

/**
 * The tabs of `container` (spec 03-views §3.1, plan decisions 245–247). The first child is active
 * unless the container's own `layoutOptions.active` names another, or `options.active` does for a
 * container without `layoutOptions` (a layout's spec is not remounted when only `active` changes,
 * so its options may hold an older one).
 */
export function tabsModelOf(
  tree: CardNode,
  container: CardNode,
  options?: { readonly active?: CardId },
): TabsModel {
  const own = (container.data as { layoutOptions?: CardLayoutOptions } | undefined)?.layoutOptions;
  const wanted = own ? own.active : options?.active;
  const tabs = liveChildren(container).map((node) => ({
    node,
    targetNode: resolveTabTarget(tree, node),
  }));
  const named = wanted
    ? tabs.find((t) => t.node.id === wanted || t.targetNode.id === wanted)
    : undefined;
  const active = named ?? tabs[0];
  const items = tabs.map((tab): TabItem => {
    const { node, targetNode } = tab;
    return {
      id: node.id,
      targetId: targetNode.id,
      title: targetNode.title || node.title,
      active: tab === active,
      isLink: node.type === LINK_TYPE,
      node,
      targetNode,
    };
  });
  const activeItem = items.find((it) => it.active) ?? null;
  return {
    containerId: container.id,
    items,
    activeId: activeItem?.id ?? null,
    activeItem,
    activeTargetId: activeItem?.targetId ?? null,
    activeTargetNode: activeItem?.targetNode ?? null,
  };
}

type TabStep = "prev" | "next" | "home" | "end";

/** The keys that move along the strip (spec 03-views §3.1), for `nextTabId`. */
export const TAB_KEYS: Readonly<Partial<Record<string, TabStep>>> = {
  ArrowLeft: "prev",
  ArrowRight: "next",
  Home: "home",
  End: "end",
};

/** The tab a roving key moves to; `prev` and `next` wrap. */
export function nextTabId(
  items: readonly TabItem[],
  currentId: CardId,
  direction: TabStep,
): CardId | null {
  if (direction === "end") return items.at(-1)?.id ?? null;
  const index = items.findIndex((it) => it.id === currentId || it.targetId === currentId);
  const step = direction === "next" ? 1 : -1;
  const to =
    direction === "home" || index === -1 ? 0 : (index + step + items.length) % items.length;
  return items[to]?.id ?? null;
}

/**
 * The active tab once `closingId` is closed (spec 03-views §3.1): unchanged for another tab, else
 * the right neighbour, else the left; null when no tab remains.
 */
export function nextActiveAfterClose(items: readonly TabItem[], closingId: CardId): CardId | null {
  const remaining = items.filter((it) => it.id !== closingId && it.targetId !== closingId);
  if (remaining.length === 0) return null;
  const index = items.findIndex((it) => it.id === closingId || it.targetId === closingId);
  const next = items[index]?.active
    ? (items[index + 1] ?? items[index - 1])
    : remaining.find((it) => it.active);
  return (next ?? remaining[0])?.id ?? null;
}

/**
 * The first `visibleCount` tabs and the rest, behind "+N" (spec 03-views §3.1). An active tab that
 * would fall in the overflow swaps places with the last visible one.
 */
export function partitionTabs(
  items: readonly TabItem[],
  visibleCount: number,
): { readonly visible: readonly TabItem[]; readonly overflow: readonly TabItem[] } {
  if (items.length <= visibleCount || visibleCount <= 0) return { visible: items, overflow: [] };
  const visible = items.slice(0, visibleCount);
  const overflow = items.slice(visibleCount);
  const active = overflow.find((it) => it.active);
  const last = visible.at(-1);
  if (!active || !last) return { visible, overflow };
  return {
    visible: [...visible.slice(0, -1), active],
    overflow: overflow.map((it) => (it === active ? last : it)),
  };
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

const dataOf = (container: CardNode): JsonObject =>
  isPlainObject(container.data) ? (container.data as JsonObject) : {};

/** The `layoutOptions` stored in `container`'s data; empty when it has none. */
function storedOptions(container: CardNode): JsonObject {
  const options = dataOf(container)["layoutOptions"];
  return isPlainObject(options) ? options : {};
}

/** The call that activates `tab`: a dock card's own tool, else `layoutOptions.active`. */
export function activateTabCall(container: CardNode, tab: TabItem): ToolCallArgs {
  if (container.type === DOCK_TYPE) {
    return { tool: "ui.dock.activate", args: { cardId: tab.targetId } };
  }
  const layoutOptions = { ...storedOptions(container), active: tab.id };
  return {
    tool: "workspace.card.setData",
    args: { cardId: container.id, data: { ...dataOf(container), layoutOptions } },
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
): ToolCallArgs | undefined {
  const container = selectNode(tree, containerId);
  const tab = container && tabsModelOf(tree, container).items.find((it) => it.id === addedId);
  return container && tab ? activateTabCall(container, tab) : undefined;
}

/**
 * The tool calls that close `tab` in `container`, in order (spec 03-views §3.1, decision 261).
 * A dock card: `ui.card.undock` with `{ cardId: tab.targetId }` (core activates the neighbour).
 * Else, when `tab` is the active one and not the first (whose right neighbour becomes the first,
 * the default), first `activateTabCall` on its right neighbour, else its left; then `remove`, the
 * shell's Delete tool for the child (`deleteToolFor`, spec 05-shell §4.6), with
 * `{ cardId: tab.id }`. When that is `workspace.card.trash` and `layoutOptions.close` is `delete`,
 * then `workspace.card.delete` on the binned child (with a trash it deletes bin items only).
 */
export function closeTabCalls(
  container: CardNode,
  tab: TabItem,
  remove: ReturnType<typeof deleteToolFor> = "workspace.card.trash",
): readonly ToolCallArgs[] {
  if (container.type === DOCK_TYPE) {
    return [{ tool: "ui.card.undock", args: { cardId: tab.targetId } }];
  }
  const options = storedOptions(container);
  const removal = { tool: remove, args: { cardId: tab.id } };
  const children = liveChildren(container);
  const at = children.findIndex((c) => c.id === tab.id);
  const active = typeof options["active"] === "string" ? options["active"] : undefined;
  const isActive =
    active === undefined || !children.some((c) => c.id === active) ? at === 0 : active === tab.id;
  const next = isActive && at > 0 ? (children[at + 1] ?? children[at - 1]) : undefined;
  const activate = next ? [activateTabCall(container, { ...tab, id: next.id })] : [];
  return options["close"] === "delete" && remove === "workspace.card.trash"
    ? [...activate, removal, { tool: "workspace.card.delete", args: { cardId: tab.id } }]
    : [...activate, removal];
}

/**
 * Closes `tab` of container `ownerId` by `closeTabCalls`, stopping at a refusal (posted as a
 * notice). Where the shell's Delete would delete rather than trash the child (a workspace without a
 * trash) and `layoutOptions.close` is not `delete`, `requestDelete` runs that Delete, which asks
 * first (spec 05-shell §4.6), with the neighbour's activation to run before it; without
 * `requestDelete` (a card outside a shell) the child is deleted at once.
 */
export async function closeTab(
  shell: Pick<ShellContext, "store" | "registry" | "config">,
  ownerId: CardId,
  tab: TabItem,
  requestDelete?: (id: CardId, before?: BeforeDelete) => void,
): Promise<void> {
  const { store, registry, config } = shell;
  const callsNow = () => {
    const { tree } = store.getState();
    const container = selectNode(tree, ownerId);
    return container ? closeTabCalls(container, tab, deleteToolFor(tree, tab.id)) : [];
  };
  const { tree } = store.getState();
  const container = selectNode(tree, ownerId);
  const asks =
    container !== undefined &&
    container.type !== DOCK_TYPE &&
    storedOptions(container)["close"] !== "delete" &&
    deleteToolFor(tree, tab.id) === "workspace.card.delete" &&
    registry.checkCall("workspace.card.delete", { cardId: tab.id }, "ui") === true;
  if (requestDelete && asks) {
    requestDelete(tab.id, () => callsNow().slice(0, -1)[0]);
    return;
  }
  for (const call of callsNow()) {
    if (!(await runLayoutCall(registry, config.strings, call))) return;
  }
}
