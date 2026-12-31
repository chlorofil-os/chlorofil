/**
 * The tabs layout's shared rules (spec 03-views §3.1, 05-shell §1.4, plan decisions 245–247, 261)
 * every shell renders from: the tab strip's model over a container or a dock card, the tab a key
 * moves to, the tab active after a close, the strip's split into visible and overflow tabs, how
 * many tabs fit, and the calls that activate and close a tab.
 */
import { describe, expect, it } from "vitest";
import { type CardNode, ROOT_ID, selectDockLinks, selectDockNode } from "@/core";
import {
  activateAddedCall,
  activateTabCall,
  type BeforeDelete,
  closeTab,
  closeTabCalls,
  nextActiveAfterClose,
  nextTabId,
  partitionTabs,
  resolveTabTarget,
  type TabItem,
  tabsModelOf,
  tabsThatFit,
} from "@/shell-common/tabsLayout";
import { deleteToolFor } from "@/shell-common/controls";
import { shellConfigOf } from "@/shell-common/strings";
import {
  apply,
  build,
  card,
  harness,
  registerTestTypes,
  STAMP,
  registerDockType,
} from "../core/fixtures";

registerTestTypes();
registerDockType();

/** A workspace whose card `t` holds the cards `ids` as tabs, with `layoutOptions` when given. */
function tabsOf(
  ids: readonly string[],
  layoutOptions?: Record<string, unknown>,
): { tree: CardNode; container: CardNode } {
  const built = build(["t", ROOT_ID], ...ids.map((id) => [id, "t"] as const));
  const state = layoutOptions
    ? apply(built, {
        type: "setData",
        id: "t",
        data: { layout: "tabs", layoutOptions },
        stamp: STAMP,
      })
    : built;
  return { tree: state.tree, container: card(state, "t") };
}

/** The tab items of `tabsOf(ids, layoutOptions)`. */
function itemsOf(
  ids: readonly string[],
  layoutOptions?: Record<string, unknown>,
): readonly TabItem[] {
  const { tree, container } = tabsOf(ids, layoutOptions);
  return tabsModelOf(tree, container).items;
}

/** Tab `index` of `container`; throws when it is missing, so a test reads it without a guard. */
function tabAt(tree: CardNode, container: CardNode, index: number): TabItem {
  const tab = tabsModelOf(tree, container).items[index];
  if (!tab) throw new Error(`no tab ${String(index)}`);
  return tab;
}

/**
 * A workspace with `a` ("Card Alpha") and `b` ("Card Beta") docked at the side in that order, so
 * `b`'s tab is the active one; the side dock card and its two links, the first retitled "Link
 * Alpha".
 */
function docked() {
  const both = apply(
    build(["a", ROOT_ID], ["b", ROOT_ID]),
    { type: "rename", id: "a", title: "Card Alpha", stamp: STAMP },
    { type: "rename", id: "b", title: "Card Beta", stamp: STAMP },
    { type: "dock", id: "a" },
    { type: "dock", id: "b" },
  );
  const firstId = selectDockLinks(both.tree, "side")[0]?.id ?? "";
  const state = apply(both, { type: "rename", id: firstId, title: "Link Alpha", stamp: STAMP });
  const dock = selectDockNode(state.tree, "side");
  const [linkA, linkB] = selectDockLinks(state.tree, "side");
  if (!dock || !linkA || !linkB) throw new Error("no side dock with two links");
  return { state, tree: state.tree, dock, linkA, linkB };
}

describe("the tab strip's model", () => {
  it("has no tabs and no active tab for an empty container", () => {
    const { tree, container } = tabsOf([]);
    expect(tabsModelOf(tree, container)).toEqual({
      containerId: "t",
      items: [],
      activeId: null,
      activeItem: null,
      activeTargetId: null,
      activeTargetNode: null,
    });
  });

  it("makes the first child the active tab when none is named", () => {
    const { tree, container } = tabsOf(["c1", "c2"]);
    const model = tabsModelOf(tree, container);
    expect(model.items.map((item) => [item.id, item.active])).toEqual([
      ["c1", true],
      ["c2", false],
    ]);
    expect(model.activeId).toBe("c1");
    expect(model.activeItem?.id).toBe("c1");
    expect(model.activeTargetId).toBe("c1");
  });

  it("makes the container's layoutOptions.active the active tab", () => {
    const { tree, container } = tabsOf(["c1", "c2"], { active: "c2" });
    const model = tabsModelOf(tree, container);
    expect(model.activeId).toBe("c2");
    expect(model.activeTargetId).toBe("c2");
    expect(model.items.map((item) => item.active)).toEqual([false, true]);
  });

  it("takes the option's active tab only when the container has no layoutOptions", () => {
    const { tree, container } = tabsOf(["c1", "c2"]);
    const model = tabsModelOf(tree, container, { active: "c2" });
    expect(model.activeId).toBe("c2");
    expect(model.items.map((item) => item.active)).toEqual([false, true]);
  });

  it("prefers the container's own layoutOptions.active over an older option", () => {
    const { tree, container } = tabsOf(["c1", "c2"], { active: "c1" });
    expect(tabsModelOf(tree, container, { active: "c2" }).activeId).toBe("c1");
  });

  it("resolves a dock card's links to their target cards and titles", () => {
    const { state, tree, dock, linkA, linkB } = docked();
    expect(linkA.title).toBe("Link Alpha");
    expect(resolveTabTarget(tree, linkA).id).toBe("a");
    expect(resolveTabTarget(tree, card(state, "a")).id).toBe("a");

    const model = tabsModelOf(tree, dock);
    expect(
      model.items.map(({ id, targetId, title, isLink, active }) => ({
        id,
        targetId,
        title,
        isLink,
        active,
      })),
    ).toEqual([
      { id: linkA.id, targetId: "a", title: "Card Alpha", isLink: true, active: false },
      { id: linkB.id, targetId: "b", title: "Card Beta", isLink: true, active: true },
    ]);
    expect(model.activeId).toBe(linkB.id);
    expect(model.activeTargetId).toBe("b");
    expect(model.activeTargetNode?.id).toBe("b");
  });
});

describe("the tab a key moves to", () => {
  const items = itemsOf(["c1", "c2", "c3"]);

  it("goes to the next tab and wraps from the last to the first", () => {
    expect(nextTabId(items, "c1", "next")).toBe("c2");
    expect(nextTabId(items, "c2", "next")).toBe("c3");
    expect(nextTabId(items, "c3", "next")).toBe("c1");
  });

  it("goes to the previous tab and wraps from the first to the last", () => {
    expect(nextTabId(items, "c1", "prev")).toBe("c3");
    expect(nextTabId(items, "c3", "prev")).toBe("c2");
    expect(nextTabId(items, "c2", "prev")).toBe("c1");
  });

  it("goes to the first tab on Home and the last on End", () => {
    expect(nextTabId(items, "c2", "home")).toBe("c1");
    expect(nextTabId(items, "c2", "end")).toBe("c3");
  });

  it("goes nowhere without tabs", () => {
    expect(nextTabId([], "c1", "next")).toBeNull();
  });
});

describe("the tab active after a close", () => {
  const ids = ["c1", "c2", "c3"];

  it("stays the active tab when an inactive tab closes", () => {
    expect(nextActiveAfterClose(itemsOf(ids, { active: "c1" }), "c2")).toBe("c1");
  });

  it("is the right neighbour when the active tab closes", () => {
    expect(nextActiveAfterClose(itemsOf(ids, { active: "c2" }), "c2")).toBe("c3");
  });

  it("is the left neighbour when the active tab closes at the right end", () => {
    expect(nextActiveAfterClose(itemsOf(ids, { active: "c3" }), "c3")).toBe("c2");
  });

  it("is none when the only tab closes", () => {
    expect(nextActiveAfterClose(itemsOf(["c1"], { active: "c1" }), "c1")).toBeNull();
  });
});

describe("the strip's visible and overflow tabs", () => {
  const ids = ["c1", "c2", "c3", "c4"];

  it("shows every tab, in order, when they are no more than the count", () => {
    const items = itemsOf(["c1", "c2"]);
    const split = partitionTabs(items, 3);
    expect(split.visible).toBe(items);
    expect(split.visible.map((item) => item.id)).toEqual(["c1", "c2"]);
    expect(split.overflow).toEqual([]);
  });

  it("puts the tabs past the count in the overflow", () => {
    const split = partitionTabs(itemsOf(ids, { active: "c1" }), 2);
    expect(split.visible.map((item) => item.id)).toEqual(["c1", "c2"]);
    expect(split.overflow.map((item) => item.id)).toEqual(["c3", "c4"]);
  });

  it("swaps an active tab in the overflow with the last visible one", () => {
    const split = partitionTabs(itemsOf(ids, { active: "c4" }), 2);
    expect(split.visible.map((item) => item.id)).toEqual(["c1", "c4"]);
    expect(split.overflow.map((item) => item.id)).toEqual(["c3", "c2"]);
  });

  it("fits every tab when they and their gaps fit", () => {
    expect(tabsThatFit([100, 100, 100], 308, 40, 4)).toBe(3);
  });

  it("leaves room for the +N button when they do not", () => {
    expect(tabsThatFit([100, 100, 100], 300, 44, 4)).toBe(2);
  });

  it("keeps at least one tab", () => {
    expect(tabsThatFit([500, 100], 200, 44, 4)).toBe(1);
  });
});

/**
 * `closeTab` on tab `index` of `t` holding `ids` in a workspace without a trash: the deletes it
 * asked the shell for, and `t`'s children and data after it.
 */
async function closing(ids: readonly string[], index: number, options: Record<string, unknown>) {
  const { store, registry } = harness({ ...build(), tree: tabsOf(ids, options).tree });
  const { tree } = store.getState();
  const container = card(store.getState(), "t");
  const asked: { id: string; before: ReturnType<BeforeDelete> }[] = [];
  await closeTab(
    { store, registry, config: shellConfigOf() },
    "t",
    tabAt(tree, container, index),
    (id, before) => asked.push({ id, before: before?.() }),
  );
  const now = card(store.getState(), "t");
  return { asked, left: now.children.map((c) => c.id), data: now.data };
}

describe("closing a tab without a trash (spec 05-shell §4.6, decision 261)", () => {
  it("asks the shell's Delete, with the neighbour's activation to run before it", async () => {
    const { asked, left } = await closing(["c1", "c2", "c3"], 1, { active: "c2" });
    expect(left).toEqual(["c1", "c2", "c3"]);
    expect(asked.map((a) => a.id)).toEqual(["c2"]);
    expect(asked[0]?.before?.args["data"]).toMatchObject({ layoutOptions: { active: "c3" } });
  });

  it("deletes at once with layoutOptions.close delete, activating the neighbour", async () => {
    const options = { active: "c2", close: "delete" };
    const { asked, left, data } = await closing(["c1", "c2", "c3"], 1, options);
    expect(asked).toEqual([]);
    expect(left).toEqual(["c1", "c3"]);
    expect(data).toMatchObject({ layoutOptions: { active: "c3" } });
  });
});

describe("the calls that activate and close a tab", () => {
  it("activates a container's tab by its layoutOptions.active and closes it to the trash", () => {
    const { tree, container } = tabsOf(["c1"]);
    const tab = tabAt(tree, container, 0);
    expect(activateTabCall(container, tab)).toEqual({
      tool: "workspace.card.setData",
      args: { cardId: "t", data: { layoutOptions: { active: "c1" } } },
    });
    expect(closeTabCalls(container, tab)).toEqual([
      { tool: "workspace.card.trash", args: { cardId: "c1" } },
    ]);
  });

  it("activates a card Plus added only while it is a tab of the container (decision 263)", () => {
    const { tree } = tabsOf(["c1", "c2"], { active: "c1" });
    expect(activateAddedCall(tree, "t", "c2")?.args).toEqual({
      cardId: "t",
      data: { layout: "tabs", layoutOptions: { active: "c2" } },
    });
    expect(activateAddedCall(tree, "t", "gone")).toBeUndefined();
    expect(activateAddedCall(tree, "gone", "c2")).toBeUndefined();
  });

  it("activates the right neighbour, else the left, before closing the active tab (spec 03-views §3.1)", () => {
    const ids = ["c1", "c2", "c3"];
    const activated = (calls: ReturnType<typeof closeTabCalls>) =>
      (calls[0]?.args["data"] as { layoutOptions: unknown }).layoutOptions;
    const middle = tabsOf(ids, { active: "c2" });
    const calls = closeTabCalls(middle.container, tabAt(middle.tree, middle.container, 1));
    expect(calls.map((c) => c.tool)).toEqual(["workspace.card.setData", "workspace.card.trash"]);
    expect(activated(calls)).toEqual({ active: "c3" });
    const last = tabsOf(ids, { active: "c3" });
    const left = closeTabCalls(last.container, tabAt(last.tree, last.container, 2));
    expect(activated(left)).toEqual({ active: "c2" });
    const unset = tabsOf(ids);
    expect(closeTabCalls(unset.container, tabAt(unset.tree, unset.container, 0))).toEqual([
      { tool: "workspace.card.trash", args: { cardId: "c1" } },
    ]);
    expect(closeTabCalls(middle.container, tabAt(middle.tree, middle.container, 0))).toEqual([
      { tool: "workspace.card.trash", args: { cardId: "c1" } },
    ]);
  });

  it("deletes after trashing with layoutOptions.close delete (decision 261)", () => {
    const { tree, container } = tabsOf(["c1"], { close: "delete" });
    expect(closeTabCalls(container, tabAt(tree, container, 0))).toEqual([
      { tool: "workspace.card.trash", args: { cardId: "c1" } },
      { tool: "workspace.card.delete", args: { cardId: "c1" } },
    ]);
  });

  it("deletes the child in a workspace without a trash, whatever layoutOptions.close says", () => {
    for (const options of [undefined, { close: "delete" }]) {
      const { tree, container } = tabsOf(["c1"], options);
      const tab = tabAt(tree, container, 0);
      expect(closeTabCalls(container, tab, deleteToolFor(tree, "c1"))).toEqual([
        { tool: "workspace.card.delete", args: { cardId: "c1" } },
      ]);
    }
  });

  it("activates a dock card's tab by ui.dock.activate and closes it by ui.card.undock, both on the target card", () => {
    const { tree, dock } = docked();
    const tab = tabAt(tree, dock, 0);
    expect(activateTabCall(dock, tab)).toEqual({
      tool: "ui.dock.activate",
      args: { cardId: "a" },
    });
    expect(closeTabCalls(dock, tab)).toEqual([{ tool: "ui.card.undock", args: { cardId: "a" } }]);
  });
});
