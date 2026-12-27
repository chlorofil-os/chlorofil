/**
 * Docking and undocking in the history (spec 07-commands §5.3, §7, decision 247): each is logged as
 * its link's create or delete, one entry, and undo and redo take the tabs back and forth.
 */
import { describe, expect, it } from "vitest";
import {
  ROOT_ID,
  selectDockActiveTargetId,
  selectDockLinks,
  selectDockNode,
  linkTargetId,
} from "@/core";
import { type DockPosition, SAVED_STATUS } from "@/core/model";
import { CARD_ID, IDEMPOTENT } from "@/core/tools/common";
import { build, childIds, type Harness, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

/** The shell's dock tools, as far as their dispatch goes (the shells' own are in shell-common). */
function registerDockTools({ registry }: Harness): void {
  for (const type of ["dock", "undock"] as const) {
    registry.register({
      name: `ui.card.${type}`,
      title: type,
      description: `The ${type} action.`,
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, position: { type: "string", enum: ["side", "bottom"] } },
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      handler: ({ cardId, position }, env) => {
        env.dispatch({ type, id: cardId, position: position ?? "side" });
        return { id: cardId };
      },
      _meta: { "chlorofil/action": type },
    });
  }
}

/** Cards `a`, `b` and `c` (`a1` inside `a`) with the dock tools of both slots. */
function docks() {
  const tools = harness(build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID], ["a1", "a"]));
  registerDockTools(tools);
  const { store, audit, registry } = tools;
  const call = async (tool: string, args = {}) => {
    const result = await registry.callTool(tool, args, "ui");
    expect(result.isError, `${tool} ${JSON.stringify(result.content)}`).not.toBe(true);
  };
  const tabs = (position: DockPosition = "side") =>
    selectDockLinks(store.getState().tree, position).map((l) => linkTargetId(l));
  const active = (position: DockPosition = "side") =>
    selectDockActiveTargetId(store.getState().tree, position);
  return { store, audit, registry, call, tabs, active };
}

describe("docking with roles", () => {
  it("is refused before the call when the dock's parent, the root, is view-only", async () => {
    const { store, registry, tabs } = docks();
    await registry.callTool("ui.card.dock", { cardId: "b" }, "ui");
    const access = { roles: { [ROOT_ID]: "viewer", a: "editor", b: "editor" } } as const;
    store.dispatch({ type: "setSyncStatus", status: { ...SAVED_STATUS, access } });
    for (const [tool, cardId] of [
      ["ui.card.dock", "a"],
      ["ui.card.undock", "b"],
    ] as const) {
      expect(registry.checkCall(tool, { cardId }, "ui")).toMatchObject({ code: "readOnly" });
    }
    expect(tabs()).toEqual(["b"]);
    const editor = { roles: { [ROOT_ID]: "editor" } } as const;
    store.dispatch({ type: "setSyncStatus", status: { ...SAVED_STATUS, access: editor } });
    expect(registry.checkCall("ui.card.dock", { cardId: "a" }, "ui")).toBe(true);
  });
});

describe("undo of docking", () => {
  it("undoes the docking, not the change before it", async () => {
    const { store, audit, call, tabs } = docks();
    await call("workspace.card.rename", { cardId: "a", title: "Kept" });
    await call("ui.card.dock", { cardId: "a" });
    expect(audit.getEntries().map((e) => e.tool)).toEqual([
      "workspace.card.rename",
      "ui.card.dock",
    ]);
    await call("workspace.undo");
    expect(tabs()).toEqual([]);
    expect(selectDockNode(store.getState().tree, "side")).toBeUndefined();
    expect(store.getState().ui.dockedCardId).toBeUndefined();
    expect(store.getState().tree.children[0]?.title).toBe("Kept");
    await call("workspace.redo");
    expect(tabs()).toEqual(["a"]);
    expect(store.getState().ui.dockedCardId).toBe("a");
  });

  it("takes several tabs back and puts them forth in order", async () => {
    const { call, tabs, active } = docks();
    await call("ui.card.dock", { cardId: "a" });
    await call("ui.card.dock", { cardId: "b" });
    await call("workspace.undo");
    expect([tabs(), active()]).toEqual([["a"], "a"]);
    await call("workspace.undo");
    expect(tabs()).toEqual([]);
    await call("workspace.redo");
    await call("workspace.redo");
    expect([tabs(), active()]).toEqual([["a", "b"], "b"]);
  });

  it("brings an undocked tab back to its place, the last one too", async () => {
    const { call, tabs, active } = docks();
    await call("ui.card.dock", { cardId: "a" });
    await call("ui.card.dock", { cardId: "b" });
    await call("ui.card.undock", { cardId: "a" });
    await call("ui.card.undock", { cardId: "b" });
    expect(tabs()).toEqual([]);
    await call("workspace.undo");
    expect(tabs()).toEqual(["b"]);
    await call("workspace.undo");
    expect([tabs(), active()]).toEqual([["a", "b"], "a"]);
  });

  it("moves a tab back to the other slot", async () => {
    const { call, tabs } = docks();
    await call("ui.card.dock", { cardId: "a" });
    await call("ui.card.dock", { cardId: "a", position: "bottom" });
    expect([tabs(), tabs("bottom")]).toEqual([[], ["a"]]);
    await call("workspace.undo");
    expect([tabs(), tabs("bottom")]).toEqual([["a"], []]);
  });

  it("docks a card again that now holds the stage, as docking it does", async () => {
    const { store, call, tabs } = docks();
    await call("ui.card.dock", { cardId: "a" });
    await call("ui.card.undock", { cardId: "a" });
    store.dispatch({ type: "focus", id: "a1" });
    await call("workspace.undo");
    expect(tabs()).toEqual(["a"]);
    expect(store.getState().ui.focusId).toBe(ROOT_ID);
  });

  it("does not log a docked card's activation", async () => {
    const { audit, call } = docks();
    await call("ui.card.dock", { cardId: "a" });
    await call("ui.card.dock", { cardId: "b" });
    await call("ui.card.dock", { cardId: "a" });
    expect(audit.getEntries()).toHaveLength(2);
  });

  it("brings the tab of a deleted card back with it, so the docking can be undone after", async () => {
    const { store, call, tabs } = docks();
    await call("ui.card.dock", { cardId: "a" });
    await call("workspace.card.delete", { cardId: "a" });
    expect(tabs()).toEqual([]);
    await call("workspace.undo");
    expect(tabs()).toEqual(["a"]);
    await call("workspace.undo");
    expect(tabs()).toEqual([]);
    expect(childIds(store.getState(), ROOT_ID)).toContain("a");
  });
});
