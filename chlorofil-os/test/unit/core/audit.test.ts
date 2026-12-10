/**
 * Audit log and undo (spec 07-commands §7): what an action touched, recording and `setData`
 * coalescing, `planUndo` and its "changed since" refusal; then the same through the command
 * registry's `workspace.card.setData` and `workspace.undo` tools, on a fixed clock; card history
 * and restore (§7.3, decision 162) through `workspace.card.history` and its `restore`.
 */
import { describe, expect, it } from "vitest";
import {
  type AuditEntry,
  type CardHistoryEntry,
  cardHistory,
  CHANGED_SINCE,
  changedFields,
  createAuditLog,
  limitEntries,
  MAX_AUDIT_ENTRIES,
  mergeEntries,
  newestRedoable,
  newestUndoable,
  parseAuditLog,
  planUndo,
  snapshotsOf,
  touchedBy,
} from "@/core/audit";
import type { Caller } from "@/core/commandTypes";
import { createCommandRegistry } from "@/core/commands";
import type { JsonValue } from "@/core/jsonSchema";
import { ROOT_ID, type WorkspaceState } from "@/core/model";
import { isRefusal, refusalOfResult } from "@/core/refusal";
import { createStore } from "@/core/store";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { reducer, type WorkspaceAction } from "@/core/workspace";
import {
  apply,
  build,
  card,
  childIds,
  harness,
  registerTestTypes,
  STAMP,
  stampAt,
} from "./fixtures";

registerTestTypes();

const T0 = Date.parse("2026-10-11T08:00:00.000Z");

/** ISO time `ms` after `T0`. */
const at = (ms: number) => new Date(T0 + ms).toISOString();

/**
 * `action` on `state` as one tool call: the next state and the entry the registry would record
 * (the touched cards' snapshots before and after).
 */
function logged(
  state: WorkspaceState,
  action: WorkspaceAction,
  entry: { id: string; tool: string; args: JsonValue; at?: string; caller?: Caller },
): { state: WorkspaceState; entry: AuditEntry } {
  const next = reducer(state, action);
  const touched = touchedBy(action, state.tree, next.tree);
  return {
    state: next,
    entry: {
      at: at(0),
      caller: "ui",
      ...entry,
      before: snapshotsOf(state.tree, touched),
      after: snapshotsOf(next.tree, touched),
    },
  };
}

/** A `workspace.card.setData` entry for card `cardId` at `ms`. */
function setDataEntry(id: string, cardId: string, text: string, ms: number): AuditEntry {
  const s = build(["n", ROOT_ID, "note"]);
  return logged(
    s,
    { type: "setData", id: "n", data: { text }, stamp: STAMP },
    { id, tool: "workspace.card.setData", args: { cardId, data: { text } }, at: at(ms) },
  ).entry;
}

describe("touchedBy (spec 07-commands §7)", () => {
  const s = build(["t", ROOT_ID, "trash"], ["a", ROOT_ID], ["x", "a"], ["y", "x"]);

  it("names the card an action changed", () => {
    const rename: WorkspaceAction = { type: "rename", id: "a", title: "New", stamp: STAMP };
    expect(touchedBy(rename, s.tree, reducer(s, rename).tree)).toEqual(["a"]);
    const add: WorkspaceAction = { type: "addChild", id: "z", parentId: ROOT_ID, stamp: STAMP };
    expect(touchedBy(add, s.tree, reducer(s, add).tree)).toEqual(["z"]);
  });

  it("names every card of a deleted subtree and of a copy", () => {
    const del: WorkspaceAction = { type: "delete", id: "x" };
    expect(touchedBy(del, s.tree, reducer(s, del).tree)).toEqual(["x", "y"]);
    const copy: WorkspaceAction = {
      type: "copy",
      id: "x",
      newParentId: ROOT_ID,
      index: 0,
      ids: { x: "x2", y: "y2" },
      stamp: STAMP,
    };
    expect(touchedBy(copy, s.tree, reducer(s, copy).tree)).toEqual(["x2", "y2"]);
  });

  it("names nothing for a UI action or a permanent delete from the trash", () => {
    const focus: WorkspaceAction = { type: "focus", id: "a" };
    expect(touchedBy(focus, s.tree, reducer(s, focus).tree)).toEqual([]);
    const trashed = apply(s, { type: "trash", id: "x", stamp: stampAt(at(0)) });
    const del: WorkspaceAction = { type: "delete", id: "x" };
    expect(touchedBy(del, trashed.tree, reducer(trashed, del).tree)).toEqual([]);
  });
});

describe("planUndo (spec 07-commands §7)", () => {
  const s = build(["a", ROOT_ID], ["b", ROOT_ID]);

  it("turns an entry into the applyRecords that restores its cards", () => {
    const { state, entry } = logged(
      s,
      { type: "rename", id: "a", title: "Plans", stamp: STAMP },
      { id: "e1", tool: "workspace.card.rename", args: { cardId: "a", title: "Plans" } },
    );
    const undo = planUndo(entry, state.tree);
    expect(undo).toEqual({ type: "applyRecords", upserts: entry.before, deletes: [] });
    expect(card(apply(state, undo as WorkspaceAction), "a").title).toBe("Card 1");
  });

  it("removes a card the entry created", () => {
    const { state, entry } = logged(
      s,
      { type: "addChild", id: "c", parentId: "a", stamp: STAMP },
      { id: "e1", tool: "workspace.card.create", args: { parentId: "a" } },
    );
    const undo = planUndo(entry, state.tree);
    expect(undo).toEqual({ type: "applyRecords", upserts: [], deletes: ["c"] });
    expect(childIds(apply(state, undo as WorkspaceAction), "a")).toEqual([]);
  });

  it("refuses with 'changed since' when a touched card changed after it", () => {
    const { state, entry } = logged(
      s,
      { type: "rename", id: "a", title: "Plans", stamp: STAMP },
      { id: "e1", tool: "workspace.card.rename", args: { cardId: "a", title: "Plans" } },
    );
    expect(
      planUndo(entry, apply(state, { type: "rename", id: "a", title: "Later", stamp: STAMP }).tree),
    ).toBe(CHANGED_SINCE);
    expect(
      planUndo(
        entry,
        apply(state, { type: "move", id: "a", newParentId: ROOT_ID, index: 1, stamp: STAMP }).tree,
      ),
    ).toBe(CHANGED_SINCE);
  });

  it("refuses when a card it created has gained a child", () => {
    const { state, entry } = logged(
      s,
      { type: "addChild", id: "c", parentId: "a", stamp: STAMP },
      { id: "e1", tool: "workspace.card.create", args: { parentId: "a" } },
    );
    const grown = apply(state, { type: "addChild", id: "d", parentId: "c", stamp: STAMP });
    expect(planUndo(entry, grown.tree)).toBe(CHANGED_SINCE);
  });

  it("refuses when a card it deleted is back", () => {
    const { entry } = logged(
      s,
      { type: "delete", id: "b" },
      { id: "e1", tool: "workspace.card.delete", args: { cardId: "b" } },
    );
    expect(planUndo(entry, s.tree)).toBe(CHANGED_SINCE);
  });
});

describe("the audit log (spec 07-commands §7)", () => {
  it("records an entry and returns its id", () => {
    const log = createAuditLog();
    expect(log.record(setDataEntry("e1", "n", "a", 0))).toBe("e1");
    expect(log.getEntries().map((e) => e.id)).toEqual(["e1"]);
  });

  it("coalesces setData on one card by one caller within 1s, the span rolling", () => {
    const log = createAuditLog();
    const first = setDataEntry("e1", "n", "a", 0);
    log.record(first);
    expect(log.record(setDataEntry("e2", "n", "ab", 600))).toBe("e1");
    const last = setDataEntry("e3", "n", "abc", 1500);
    expect(log.record(last)).toBe("e1");
    const [merged] = log.getEntries();
    expect(log.getEntries()).toHaveLength(1);
    expect(merged).toMatchObject({ id: "e1", at: at(1500), before: first.before });
    expect(merged?.after).toEqual(last.after);
  });

  it("keeps separate entries past 1s, for another card, caller or tool, or after an undo", () => {
    const split = (second: AuditEntry, undone = false) => {
      const log = createAuditLog();
      log.record(setDataEntry("e1", "n", "a", 0));
      if (undone) log.markUndone("e1", "u1");
      log.record(second);
      return log.getEntries().length;
    };
    expect(split(setDataEntry("e2", "n", "b", 1001))).toBe(2);
    expect(split(setDataEntry("e2", "m", "b", 100))).toBe(2);
    expect(split({ ...setDataEntry("e2", "n", "b", 100), caller: "assistant" })).toBe(2);
    expect(split({ ...setDataEntry("e2", "n", "b", 100), tool: "workspace.card.rename" })).toBe(2);
    expect(split(setDataEntry("e2", "n", "b", 100), true)).toBe(2);
  });

  it("offers the newest entry that is neither undone nor an undo", () => {
    const entries = [
      setDataEntry("e1", "n", "a", 0),
      setDataEntry("e2", "m", "b", 1),
      { ...setDataEntry("e3", "n", "c", 2), undoneBy: "u1" },
      { ...setDataEntry("u1", "n", "c", 3), tool: "workspace.undo" },
    ];
    expect(newestUndoable(entries)?.id).toBe("e2");
  });

  it("keeps the newest 200 entries", () => {
    const entries = Array.from({ length: 250 }, (_, i) => setDataEntry(`e${i}`, `c${i}`, "x", i));
    const kept = limitEntries(entries);
    expect(kept).toHaveLength(MAX_AUDIT_ENTRIES);
    expect(kept[0]?.id).toBe("e50");
  });

  it("parses a stored log back and refuses a malformed one", () => {
    const entries = [setDataEntry("e1", "n", "a", 0)];
    expect(parseAuditLog(JSON.parse(JSON.stringify(entries)))).toEqual(entries);
    expect(parseAuditLog({})).toBe("audit log is not an array");
    expect(parseAuditLog([{ ...entries[0], caller: "robot" }])).toBe(
      "audit entry e1 has an unknown caller",
    );
  });
});

describe("through the command registry (spec 07-commands §7)", () => {
  /** A registry with the workspace tools and an audit log, on a clock the test moves. */
  function boot() {
    const store = createStore(reducer, build(["n", ROOT_ID, "note"]));
    const audit = createAuditLog();
    let ms = 0;
    let ids = 0;
    const registry = createCommandRegistry(store, {
      audit,
      now: () => new Date(T0 + ms),
      newId: () => `id-${String((ids += 1))}`,
    });
    registerWorkspaceTools(registry, {
      audit,
      copyLink: () => Promise.resolve({ url: "", copied: false }),
      history: {
        back: () => undefined,
        forward: () => undefined,
        canGoBack: () => false,
        canGoForward: () => false,
      },
    });
    const type = (text: string, after: number) => {
      ms += after;
      return registry.callToolSync("workspace.card.setData", { cardId: "n", data: { text } }, "ui");
    };
    return { store, audit, registry, type };
  }

  it("makes typing one undo step, and undo restores the data", () => {
    const { store, audit, registry, type } = boot();
    type("h", 0);
    type("he", 400);
    type("hey", 900);
    expect(audit.getEntries()).toHaveLength(1);
    const undo = registry.callToolSync("workspace.undo", {}, "ui");
    expect(undo.isError).not.toBe(true);
    expect(card(store.getState(), "n").data).toEqual({ text: "" });
    expect(newestUndoable(audit.getEntries())).toBeUndefined();
  });

  it("refuses undo with changedSince after an edit it did not record", () => {
    const { store, registry, type } = boot();
    type("h", 0);
    store.dispatch({ type: "setData", id: "n", data: { text: "other tab" }, stamp: STAMP });
    const undo = registry.callToolSync("workspace.undo", {}, "ui");
    expect(refusalOfResult(undo)?.code).toBe("changedSince");
    expect(card(store.getState(), "n").data).toEqual({ text: "other tab" });
  });

  it("redo applies an undone change again, and undo reverses it once more (decision 284)", () => {
    const { store, audit, registry, type } = boot();
    type("one", 0);
    expect(refusalOfResult(registry.callToolSync("workspace.redo", {}, "ui"))?.code).toBe(
      "nothingToRedo",
    );
    registry.callToolSync("workspace.undo", {}, "ui");
    const redo = registry.callToolSync("workspace.redo", {}, "ui");
    expect(redo.isError).not.toBe(true);
    expect(redo.structuredContent).toMatchObject({ redid: { tool: "workspace.card.setData" } });
    expect(card(store.getState(), "n").data).toEqual({ text: "one" });
    expect(newestRedoable(audit.getEntries())).toBeUndefined();
    expect(newestUndoable(audit.getEntries())?.tool).toBe("workspace.card.setData");
    registry.callToolSync("workspace.undo", {}, "ui");
    expect(card(store.getState(), "n").data).toEqual({ text: "" });
  });

  it("redoes several undos in the order they were undone", () => {
    const { store, registry, type } = boot();
    type("one", 0);
    type("two", 5000);
    registry.callToolSync("workspace.undo", {}, "ui");
    registry.callToolSync("workspace.undo", {}, "ui");
    expect(card(store.getState(), "n").data).toEqual({ text: "" });
    registry.callToolSync("workspace.redo", {}, "ui");
    expect(card(store.getState(), "n").data).toEqual({ text: "one" });
    registry.callToolSync("workspace.redo", {}, "ui");
    expect(card(store.getState(), "n").data).toEqual({ text: "two" });
    expect(refusalOfResult(registry.callToolSync("workspace.redo", {}, "ui"))?.code).toBe(
      "nothingToRedo",
    );
  });

  it("a new change after an undo leaves nothing to redo", () => {
    const { store, registry, type } = boot();
    type("one", 0);
    registry.callToolSync("workspace.undo", {}, "ui");
    type("other", 5000);
    expect(refusalOfResult(registry.callToolSync("workspace.redo", {}, "ui"))?.code).toBe(
      "nothingToRedo",
    );
    expect(card(store.getState(), "n").data).toEqual({ text: "other" });
  });

  it("refuses redo with changedSince after an edit it did not record", () => {
    const { store, registry, type } = boot();
    type("one", 0);
    registry.callToolSync("workspace.undo", {}, "ui");
    store.dispatch({ type: "setData", id: "n", data: { text: "other tab" }, stamp: STAMP });
    const redo = registry.callToolSync("workspace.redo", {}, "ui");
    expect(refusalOfResult(redo)?.code).toBe("changedSince");
    expect(card(store.getState(), "n").data).toEqual({ text: "other tab" });
  });

  it("merging two tabs' logs keeps a redo: the entry it applied again is not undone", () => {
    const { audit, registry, type } = boot();
    type("one", 0);
    registry.callToolSync("workspace.undo", {}, "ui");
    const undone = audit.getEntries();
    registry.callToolSync("workspace.redo", {}, "ui");
    const merged = mergeEntries(undone, audit.getEntries());
    expect(merged.find((e) => e.tool === "workspace.card.setData")?.undoneBy).toBeUndefined();
    expect(mergeEntries(audit.getEntries(), undone)).toEqual(merged);
    expect(parseAuditLog(JSON.parse(JSON.stringify(merged)))).toEqual(merged);
  });
});

describe("batch and id-list calls (spec 07-commands §5.2, §6.2, decision 157)", () => {
  const n = (state: WorkspaceState, id: string) => (card(state, id).data as { n: number }).n;
  const start = build(
    ["f", ROOT_ID, "form"],
    ["e1", "f", "entry"],
    ["e2", "f", "entry"],
    ["e3", "f", "entry"],
    ["t", ROOT_ID, "trash"],
  );

  it("a batch action over 3 cards is one audit entry and one undo step", () => {
    const { store, audit, registry } = harness(start);
    const result = registry.callToolSync(
      "card.entry.bump",
      { cardIds: ["e1", "e2", "e3"], by: 2 },
      "ui",
    );
    expect(result.isError).toBeFalsy();
    expect(["e1", "e2", "e3"].map((id) => n(store.getState(), id))).toEqual([2, 2, 2]);
    expect(audit.getEntries()).toHaveLength(1);
    expect(audit.getEntries()[0]?.after.map((r) => r.id)).toEqual(["e1", "e2", "e3"]);
    const undo = registry.callToolSync("workspace.undo", {}, "ui");
    expect(undo.isError).toBeFalsy();
    expect(["e1", "e2", "e3"].map((id) => n(store.getState(), id))).toEqual([0, 0, 0]);
  });

  it("a batch action's new cards are part of the same entry, and undo removes them", () => {
    const { store, audit, registry } = harness(start);
    registry.callToolSync("card.entry.bump", { cardIds: ["e1", "e2"], by: 1, copyTo: "f" }, "ui");
    expect(childIds(store.getState(), "f")).toHaveLength(5);
    expect(audit.getEntries()).toHaveLength(1);
    registry.callToolSync("workspace.undo", {}, "ui");
    expect(childIds(store.getState(), "f")).toEqual(["e1", "e2", "e3"]);
  });

  it("an id-list trash is one entry; undo restores every card", () => {
    const { store, audit, registry } = harness(start);
    const result = registry.callToolSync("workspace.card.trash", { cardIds: ["e1", "e3"] }, "ui");
    expect(result.isError).toBeFalsy();
    expect(childIds(store.getState(), "f")).toEqual(["e2"]);
    expect(audit.getEntries()).toHaveLength(1);
    registry.callToolSync("workspace.undo", {}, "ui");
    expect(childIds(store.getState(), "f")).toEqual(["e1", "e2", "e3"]);
  });

  it("touchedBy names every card of a batch run", () => {
    const action: WorkspaceAction = {
      type: "runCardAction",
      ids: ["e1", "e2"],
      name: "bump",
      args: { by: 1 },
      stamp: STAMP,
    };
    expect(touchedBy(action, start.tree, reducer(start, action).tree)).toEqual(["e1", "e2"]);
  });
});

describe("card history and restore (spec 07-commands §7.3, decision 162)", () => {
  /** A note `n` in container `a`, renamed twice, and `c` created in `a`; each its own call. */
  function setup() {
    const h = harness(build(["a", ROOT_ID], ["n", "a", "note"], ["p", ROOT_ID, "project"]));
    const { registry } = h;
    registry.callToolSync("workspace.card.rename", { cardId: "n", title: "One" }, "ui");
    registry.callToolSync("workspace.card.rename", { cardId: "n", title: "Two" }, "assistant");
    registry.callToolSync("workspace.card.create", { parentId: "a", title: "C" }, "ui");
    return h;
  }
  const history = async (h: ReturnType<typeof setup>, args: Record<string, JsonValue>) => {
    const result = await h.registry.callTool("workspace.card.history", args, "ui");
    const content = result.structuredContent as { entries: CardHistoryEntry[] } | undefined;
    return { result, entries: content?.entries ?? [] };
  };

  it("lists who, when and what of the card, newest first", async () => {
    const h = setup();
    const { entries } = await history(h, { cardId: "n" });
    expect(entries.map((e) => [e.tool, e.caller, e.by])).toEqual([
      ["workspace.card.rename", "assistant", "local"],
      ["workspace.card.rename", "ui", "local"],
    ]);
    expect(entries[0]?.changes).toEqual([{ cardId: "n", fields: ["title"] }]);
    expect(entries[1]?.changes).toEqual([{ cardId: "n", fields: ["title", "autoTitle"] }]);
    expect(entries[0]?.at).toBe("2026-10-11T08:00:00.000Z");
  });

  it("covers the cards inside with subtree", async () => {
    const h = setup();
    expect((await history(h, { cardId: "a" })).entries).toEqual([]);
    const all = (await history(h, { cardId: "a", subtree: true })).entries;
    expect(all.map((e) => e.tool)).toEqual([
      "workspace.card.create",
      "workspace.card.rename",
      "workspace.card.rename",
    ]);
    expect(all[0]?.changes[0]?.fields).toEqual(["created"]);
  });

  it("restores an older version as a new, undoable one", async () => {
    const h = setup();
    const { entries } = await history(h, { cardId: "n" });
    const older = entries[1]?.id ?? "";
    const restored = await h.registry.callTool(
      "workspace.card.history.restore",
      { cardId: "n", entryId: older },
      "ui",
    );
    expect(restored.structuredContent).toEqual({ id: "n", restored: true });
    expect(card(h.store.getState(), "n").title).toBe("One");
    const now = (await history(h, { cardId: "n" })).entries;
    expect(now[0]?.tool).toBe("workspace.card.history.restore");
    expect(h.registry.callToolSync("workspace.undo", {}, "ui").isError).toBeFalsy();
    expect(card(h.store.getState(), "n").title).toBe("Two");
  });

  it("refuses an unknown or unrelated entry, a missing card and a locked one", async () => {
    const h = setup();
    const { entries } = await history(h, { cardId: "a", subtree: true });
    const created = entries[0]?.id ?? "";
    const check = (cardId: string, entryId: string) =>
      h.registry.checkCall("workspace.card.history.restore", { cardId, entryId }, "ui");
    const code = (r: unknown) => (isRefusal(r) ? r.code : r);
    expect(code(check("n", "nope"))).toBe("invalidArguments");
    expect(code(check("n", created))).toBe("invalidArguments");
    expect(code(check("gone", created))).toBe("notFound");
    h.registry.callToolSync("card.project.close", { cardId: "p" }, "ui");
    const { entries: own } = await history(h, { cardId: "p" });
    expect(code(check("p", own[0]?.id ?? ""))).toBe("locked");
  });

  it("names the changed fields of two snapshots", () => {
    const s = build(["a", ROOT_ID]);
    const [before] = snapshotsOf(s.tree, ["a"]);
    const moved = apply(s, { type: "rename", id: "a", title: "Z", stamp: STAMP });
    const [after] = snapshotsOf(moved.tree, ["a"]);
    expect(changedFields(before, after)).toEqual(["title", "autoTitle"]);
    expect(changedFields(undefined, after)).toEqual(["created"]);
    expect(changedFields(before, undefined)).toEqual(["deleted"]);
  });

  it("cardHistory lists the entries that touched the card, newest first, at most limit", () => {
    const s = build(["a", ROOT_ID], ["b", ROOT_ID]);
    const one = logged(
      s,
      { type: "rename", id: "a", title: "One", stamp: STAMP },
      { id: "e1", tool: "workspace.card.rename", args: { cardId: "a", title: "One" } },
    );
    const two = logged(
      one.state,
      { type: "rename", id: "a", title: "Two", stamp: STAMP },
      {
        id: "e2",
        tool: "workspace.card.rename",
        args: { cardId: "a", title: "Two" },
        at: at(5000),
      },
    );
    const entries = [one.entry, two.entry];
    const { tree } = two.state;
    expect(cardHistory(entries, tree, "a", false, 10).map((e) => e.id)).toEqual(["e2", "e1"]);
    expect(cardHistory(entries, tree, "a", false, 1).map((e) => e.id)).toEqual(["e2"]);
    expect(cardHistory(entries, tree, "b", false, 10)).toEqual([]);
    expect(cardHistory([], tree, "a", false, 10)).toEqual([]);
  });
});
