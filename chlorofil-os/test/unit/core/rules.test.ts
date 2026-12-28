/**
 * Placement refusals (spec 01-model §6, 02-card-types §2.1): which refusal code an arrival, an add,
 * a move or a copy gets, from the same checks the reducer applies and the tools report; and the
 * lock refusals (spec 01-model §5, decision 158) for every caller.
 */
import { describe, expect, it } from "vitest";
import { type CardSnapshot, createdStamps, ROOT_ID, UNSTAMPED } from "@/core/model";
import { isRefusal, refusalOfResult } from "@/core/refusal";
import {
  addChildProblem,
  arrivalProblem,
  editProblem,
  fieldSchemaOf,
  fieldsProblem,
  placeProblem,
} from "@/core/rules";
import { selectCardMeta, selectLocked, selectLockedBy } from "@/core/selectors";
import { archiveProblem, deleteProblem, restorePlace, trashProblem } from "@/core/trash";
import type { WorkspaceAction } from "@/core/workspace";
import {
  apply,
  build,
  card,
  childIds,
  ENTRY_FIELDS,
  harness,
  registerTestTypes,
  STAMP,
  stampAt,
} from "./fixtures";

registerTestTypes();

const AT = "2026-10-11T08:00:00.000Z";

/** The refusal code of `problem`, else `problem` itself. */
const codeOf = (problem: unknown) => (isRefusal(problem) ? problem.code : problem);

const s = apply(
  build(
    ["t", ROOT_ID, "trash"],
    ["a", ROOT_ID],
    ["x", "a"],
    ["e", "a", "sealed"],
    ["b", ROOT_ID],
    ["n", ROOT_ID, "note"],
    ["i", ROOT_ID, "inbox"],
    ["p", ROOT_ID, "pair"],
    ["p1", "p"],
    ["p2", "p"],
    ["solo", ROOT_ID, "solo"],
    ["stamp", ROOT_ID, "stamp"],
    ["c", ROOT_ID, "closed"],
    ["l", ROOT_ID, "locked"],
    ["l1", "l"],
    ["l2", "l"],
    ["k", ROOT_ID, "keeper"],
    ["k1", "k"],
    ["f", ROOT_ID, "fixed"],
    ["h", ROOT_ID, "tethered"],
    ["g", ROOT_ID],
  ),
  { type: "trash", id: "g", stamp: stampAt(AT) },
);
const tree = s.tree;

describe("arrival (spec 01-model §3)", () => {
  const cases: [string, string, string, string][] = [
    ["a missing parent", "missing", "container", "notFound"],
    ["the trash", "t", "container", "intoTrash"],
    ["a card in trash", "g", "container", "intoTrash"],
    ["a `canAddChildren: false` parent", "c", "container", "childrenClosed"],
    ["a parent that holds no cards", "n", "container", "acceptsNone"],
    ["a parent that refuses the type", "i", "container", "notAccepted"],
    ["a parent outside the type's `allowedParents`", "a", "slip", "parentNotAllowed"],
    ["a parent at `maxChildren`", "p", "container", "parentFull"],
    ["a parent at the type's `maxPerParent`", ROOT_ID, "stamp", "parentFull"],
    ["a second card of a singleton type", "a", "solo", "singletonExists"],
    ["a second trash", "a", "trash", "trashExists"],
  ];

  it.each(cases)("refuses %s", (_name, parentId, type, code) => {
    expect(codeOf(arrivalProblem(tree, parentId, type))).toBe(code);
  });

  it("allows a card that fits", () => {
    expect(arrivalProblem(tree, "a", "container")).toBe(true);
    expect(arrivalProblem(tree, "i", "slip")).toBe(true);
    expect(arrivalProblem(tree, "a", "stamp")).toBe(true);
  });

  it("names the limit in `parentFull`", () => {
    expect(arrivalProblem(tree, "p", "container")).toMatchObject({
      code: "parentFull",
      params: { parent: "Pair", max: 2 },
    });
  });

  it("skips the singleton and trash counts for a card that already exists", () => {
    expect(arrivalProblem(tree, "a", "solo", true)).toBe(true);
  });

  it("refuses a parent of an unregistered type", () => {
    const ghost = apply(s, {
      type: "applyRecords",
      upserts: [
        {
          id: "ghost",
          parentId: ROOT_ID,
          index: 0,
          title: "Ghost",
          autoTitle: false,
          type: "ghost",
          data: {},
          capabilities: {},
          ...createdStamps(UNSTAMPED),
        },
      ],
      deletes: [],
    });
    expect(codeOf(arrivalProblem(ghost.tree, "ghost", "container"))).toBe("unknownParentType");
  });
});

describe("addChild (spec 01-model §3, 02-card-types §2.1)", () => {
  it("refuses an unknown type before the parent's own refusal", () => {
    expect(codeOf(addChildProblem(tree, "a", "nope"))).toBe("unknownType");
    expect(codeOf(addChildProblem(tree, "n", "nope"))).toBe("unknownType");
  });

  it("checks the data with the child type's `isValid`", () => {
    expect(codeOf(addChildProblem(tree, "a", "note", { text: 1 }))).toBe("invalidData");
    expect(addChildProblem(tree, "a", "note", { text: "ok" })).toBe(true);
  });

  it("words the default refusal with the article the type's label takes", () => {
    const an = addChildProblem(tree, "a", "inbox", []);
    const a = addChildProblem(tree, "a", "note", { text: 1 });
    expect(isRefusal(an) && an.reason).toBe("Invalid data for an Inbox card");
    expect(isRefusal(a) && a.reason).toBe("Invalid data for a Note card");
  });
});

describe("move (spec 01-model §3 reorder vs leave)", () => {
  const cases: [string, string, string, number | undefined, string][] = [
    ["into itself", "a", "a", 0, "intoItself"],
    ["into its own descendant", "a", "x", 0, "intoItself"],
    ["a `canMove: false` card", "f", "a", 0, "notMovable"],
    ["a `canMoveOut: false` card out of its parent", "h", "a", 0, "cannotLeave"],
    ["a reorder under a `canMoveChildren: false` parent", "l2", "l", 0, "childrenLocked"],
    ["a leave from a `canMoveChildrenOut: false` parent", "k1", "a", 0, "childrenKept"],
    ["into a parent that refuses the type", "b", "i", 0, "notAccepted"],
    ["into a full parent", "b", "p", 0, "parentFull"],
    ["into the trash", "b", "t", 0, "intoTrash"],
    ["a card in trash", "g", "a", 0, "alreadyInTrash"],
    ["the root", ROOT_ID, "a", 0, "notMovable"],
  ];

  it.each(cases)("refuses %s", (_name, id, parentId, index, code) => {
    expect(codeOf(placeProblem(tree, id, parentId, false, index))).toBe(code);
  });

  it("allows a reorder of a `canMoveOut: false` card within its parent", () => {
    expect(placeProblem(tree, "h", ROOT_ID, false, 0)).toBe(true);
  });

  it("allows a move to the card's own place, whatever its locks", () => {
    const index = tree.children.findIndex((c) => c.id === "f");
    expect(placeProblem(tree, "f", ROOT_ID, false, index)).toBe(true);
    expect(placeProblem(tree, "l1", "l", false, 0)).toBe(true);
  });

  it("moves a singleton without counting it twice", () => {
    expect(placeProblem(tree, "solo", "a", false, 0)).toBe(true);
  });
});

describe("copy (spec 01-model §3, 05-shell §4.9)", () => {
  it("refuses a subtree holding a `canCopy: false` card, naming that card", () => {
    expect(placeProblem(tree, "a", ROOT_ID, true)).toMatchObject({
      code: "notCopyable",
      params: { cardId: "e" },
    });
  });

  it("refuses a singleton, the trash and the root", () => {
    expect(codeOf(placeProblem(tree, "solo", ROOT_ID, true))).toBe("singletonExists");
    expect(codeOf(placeProblem(tree, "t", ROOT_ID, true))).toBe("trashExists");
    expect(codeOf(placeProblem(tree, ROOT_ID, "a", true))).toBe("notCopyable");
  });

  it("checks arrival in the target", () => {
    expect(codeOf(placeProblem(tree, "b", "p", true))).toBe("parentFull");
    expect(codeOf(placeProblem(tree, "b", "c", true))).toBe("childrenClosed");
    expect(placeProblem(tree, "b", "x", true)).toBe(true);
  });

  it("allows a copy that a move would refuse", () => {
    expect(placeProblem(tree, "f", "a", true)).toBe(true);
  });
});

describe("restore (spec 01-model §3)", () => {
  it("puts an item back where it came from, at its index clamped", () => {
    expect(restorePlace(tree, "g")).toEqual({
      parentId: ROOT_ID,
      index: card(s, ROOT_ID).children.length,
    });
  });

  it("refuses a singleton whose type has a live card again", () => {
    const again = apply(
      s,
      { type: "trash", id: "solo", stamp: stampAt(AT) },
      { type: "addChild", id: "solo2", parentId: ROOT_ID, cardType: "solo", stamp: STAMP },
    );
    expect(codeOf(restorePlace(again.tree, "solo"))).toBe("singletonExists");
  });

  it("refuses a card that is not an item of the trash", () => {
    expect(codeOf(restorePlace(tree, "a"))).toBe("notInTrash");
  });
});

describe("delete (spec 05-shell §4.6)", () => {
  const kept: CardSnapshot = {
    id: "kept",
    parentId: "t",
    index: 0,
    title: "Kept",
    autoTitle: false,
    type: "kept",
    data: {},
    capabilities: { canDelete: false },
    ...createdStamps(UNSTAMPED),
    binned: { bin: "trash", from: "a", index: 0, at: AT },
  };
  const imported = apply(s, { type: "applyRecords", upserts: [kept], deletes: [] });

  it("refuses a `controls.delete: never` card outside the trash", () => {
    const live = apply(s, {
      type: "addChild",
      id: "k2",
      parentId: ROOT_ID,
      cardType: "kept",
      stamp: STAMP,
    });
    expect(codeOf(trashProblem(live.tree, "k2"))).toBe("notDeletable");
    expect(codeOf(deleteProblem(live.tree, "k2"))).toBe("notDeletable");
    expect(apply(live, { type: "delete", id: "k2" })).toBe(live);
  });

  it("refuses a delete for good of a card outside the trash while there is a trash", () => {
    expect(codeOf(deleteProblem(tree, "a"))).toBe("notInTrash");
  });

  it("deletes an undeletable item that reached the trash by import or sync, as Empty trash", () => {
    expect(childIds(imported, "t")).toContain("kept");
    expect(deleteProblem(imported.tree, "kept")).toBe(true);
    expect(childIds(apply(imported, { type: "delete", id: "kept" }), "t")).not.toContain("kept");
  });
});

describe("id lists (spec 07-commands §5.2, decision 157)", () => {
  const start = build(
    ["a", ROOT_ID],
    ["b", ROOT_ID],
    ["f", ROOT_ID, "fixed"],
    ["d", ROOT_ID],
    ["d1", "d"],
    ["t", ROOT_ID, "trash"],
  );
  const refusalOf = (result: { readonly structuredContent?: unknown }) => {
    const content = result.structuredContent as { code?: string; params?: { cardId?: string } };
    return { code: content.code, cardId: content.params?.cardId };
  };

  it("a move of several cards puts them in the given order at the index", () => {
    const { store, registry } = harness(start);
    const result = registry.callToolSync(
      "workspace.card.move",
      { cardIds: ["b", "a"], newParentId: "d", index: 0 },
      "ui",
    );
    expect(result.isError).toBeFalsy();
    expect(childIds(store.getState(), "d")).toEqual(["b", "a", "d1"]);
  });

  it("all or nothing: one card's refusal refuses the call and names that card", () => {
    const { store, registry } = harness(start);
    const allowed = registry.checkCall(
      "workspace.card.move",
      { cardIds: ["a", "f"], newParentId: "d" },
      "ui",
    );
    expect(codeOf(allowed)).toBe("notMovable");
    const result = registry.callToolSync(
      "workspace.card.move",
      { cardIds: ["a", "f"], newParentId: "d" },
      "ui",
    );
    expect(result.isError).toBe(true);
    expect(refusalOf(result)).toEqual({ code: "notMovable", cardId: "f" });
    expect(childIds(store.getState(), "d")).toEqual(["d1"]);
  });

  it("exactly one of cardId and cardIds", () => {
    const { registry } = harness(start);
    const both = registry.checkCall("workspace.card.trash", { cardId: "a", cardIds: ["b"] }, "ui");
    expect(codeOf(both)).toBe("invalidArguments");
    expect(codeOf(registry.checkCall("workspace.card.trash", {}, "ui"))).toBe("invalidArguments");
  });

  it("a copy of several cards copies each, in the given order, after the parent's children", () => {
    const named = apply(
      start,
      { type: "rename", id: "a", title: "Alpha", stamp: STAMP },
      { type: "rename", id: "b", title: "Beta", stamp: STAMP },
    );
    const { store, registry } = harness(named);
    const result = registry.callToolSync(
      "workspace.card.copy",
      { cardIds: ["b", "a"], newParentId: "d" },
      "ui",
    );
    expect(result.isError).toBeFalsy();
    const copies = card(store.getState(), "d").children;
    expect(copies.map((c) => c.title)).toEqual([card(named, "d1").title, "Beta", "Alpha"]);
    expect(copies[0]?.id).toBe("d1");
    expect(new Set(copies.map((c) => c.id)).size).toBe(3);
    expect(childIds(store.getState(), ROOT_ID)).toEqual(childIds(named, ROOT_ID));
  });

  it("a copy of several cards into their own parent goes last, or before the card at the index", () => {
    const titled = apply(
      build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID]),
      { type: "rename", id: "a", title: "A", stamp: STAMP },
      { type: "rename", id: "b", title: "B", stamp: STAMP },
      { type: "rename", id: "c", title: "C", stamp: STAMP },
    );
    const titlesAfter = (args: { readonly index?: number }) => {
      const { store, registry } = harness(titled);
      const result = registry.callToolSync(
        "workspace.card.copy",
        { cardIds: ["a", "b"], newParentId: ROOT_ID, ...args },
        "ui",
      );
      expect(result.isError).toBeFalsy();
      return card(store.getState(), ROOT_ID).children.map((c) => c.title);
    };
    expect(titlesAfter({})).toEqual(["A", "B", "C", "A (copy)", "B (copy)"]);
    expect(titlesAfter({ index: 1 })).toEqual(["A", "A (copy)", "B (copy)", "B", "C"]);
  });

  it("a trash of a card and its descendant moves the card with its subtree", () => {
    const { store, registry } = harness(start);
    const result = registry.callToolSync("workspace.card.trash", { cardIds: ["d", "d1"] }, "ui");
    expect(result.isError).toBeFalsy();
    expect(childIds(store.getState(), "t")).toEqual(["d"]);
  });

  it("a batch action refuses a card of another type, naming it", () => {
    const s = build(["e1", ROOT_ID, "entry"], ["a2", ROOT_ID]);
    const { registry } = harness(s);
    const allowed = registry.checkCall("card.entry.bump", { cardIds: ["e1", "a2"], by: 1 }, "ui");
    expect(isRefusal(allowed) && allowed.code).toBe("wrongType");
    expect(isRefusal(allowed) && allowed.params["cardId"]).toBe("a2");
  });
});

describe("runtime field checks (spec 02-card-types §2.6, decision 166)", () => {
  const start = build(["f", ROOT_ID, "form"], ["e1", "f", "entry"]);

  it("the parent's schema applies to a child of a type with fields", () => {
    expect(fieldSchemaOf(start.tree, "f", "entry")).toEqual(ENTRY_FIELDS);
    expect(fieldSchemaOf(start.tree, "f", "note")).toBeUndefined();
    expect(fieldSchemaOf(start.tree, ROOT_ID, "entry")).toBeUndefined();
  });

  it("an invalid value is refused invalidData; a valid one passes", () => {
    const bad = fieldsProblem(start.tree, "f", "entry", { n: 0, fields: { points: -1 } });
    expect(codeOf(bad)).toBe("invalidData");
    expect(fieldsProblem(start.tree, "f", "entry", { n: 0, fields: { points: 2 } })).toBe(true);
  });

  it("create checks the fields of new data", () => {
    const bad = addChildProblem(start.tree, "f", "entry", { n: 0, fields: { status: "x" } });
    expect(codeOf(bad)).toBe("invalidData");
    expect(addChildProblem(start.tree, "f", "entry", { n: 0, fields: { status: "open" } })).toBe(
      true,
    );
  });

  it("setData through the registry is refused for an invalid value", () => {
    const { registry } = harness(start);
    const allowed = registry.checkCall(
      "workspace.card.setData",
      { cardId: "e1", data: { n: 0, fields: { status: "x" } } },
      "ui",
    );
    expect(codeOf(allowed)).toBe("invalidData");
  });
});

describe("locks (spec 01-model §5, decision 158)", () => {
  const open = build(
    ["t", ROOT_ID, "trash"],
    ["p", ROOT_ID, "project"],
    ["c", "p"],
    ["g", "c"],
    ["l", ROOT_ID, "latch"],
    ["lc", "l"],
    ["o", ROOT_ID],
  );
  const closed = apply(
    open,
    { type: "setData", id: "p", data: { closed: true }, stamp: STAMP },
    { type: "setData", id: "l", data: { shut: true }, stamp: STAMP },
  );
  const locked = (cardId: string) => ({ code: "locked", cardId });
  const refusal = (problem: unknown) =>
    isRefusal(problem) ? { code: problem.code, cardId: problem.params["cardId"] } : problem;

  it("reports the locking card: the card itself, else a lockSubtree ancestor", () => {
    expect(selectLockedBy(closed.tree, "p")).toBe("p");
    expect(selectLockedBy(closed.tree, "g")).toBe("p");
    expect(selectLockedBy(closed.tree, "l")).toBe("l");
    expect(selectLockedBy(closed.tree, "lc")).toBeUndefined();
    expect(selectLockedBy(open.tree, "p")).toBeUndefined();
    expect(selectCardMeta(closed.tree, "g")?.locked).toBe(true);
    expect(selectCardMeta(open.tree, "g")?.locked).toBe(false);
  });

  it("refuses rename, setData and a non-whileLocked action on a locked card and its subtree", () => {
    expect(refusal(editProblem(closed.tree, "p"))).toEqual(locked("p"));
    expect(refusal(editProblem(closed.tree, "g"))).toEqual(locked("p"));
    expect(editProblem(closed.tree, "p", true)).toBe(true);
    expect(apply(closed, { type: "rename", id: "c", title: "New", stamp: STAMP })).toBe(closed);
    expect(apply(closed, { type: "setData", id: "g", data: { k: 1 }, stamp: STAMP })).toBe(closed);
    const close: WorkspaceAction = {
      type: "runCardAction",
      ids: ["p"],
      name: "close",
      args: {},
      stamp: STAMP,
    };
    expect(apply(closed, close)).toBe(closed);
  });

  it("runs a whileLocked action, which unlocks", () => {
    const reopen = apply(closed, {
      type: "runCardAction",
      ids: ["p"],
      name: "reopen",
      args: {},
      stamp: STAMP,
    });
    expect(card(reopen, "p").data).toEqual({ closed: false });
    expect(selectLocked(reopen.tree, "g")).toBe(false);
  });

  it("refuses arrivals, reorders, leaves and trashing in or of a locked card", () => {
    expect(refusal(arrivalProblem(closed.tree, "c", "container"))).toEqual(locked("p"));
    expect(refusal(arrivalProblem(closed.tree, "l", "container"))).toEqual(locked("l"));
    expect(refusal(placeProblem(closed.tree, "o", "p", false))).toEqual(locked("p"));
    expect(refusal(placeProblem(closed.tree, "c", ROOT_ID, false))).toEqual(locked("p"));
    expect(refusal(placeProblem(closed.tree, "lc", ROOT_ID, false))).toEqual(locked("l"));
    expect(refusal(placeProblem(closed.tree, "p", ROOT_ID, false, 0))).toEqual(locked("p"));
    expect(refusal(trashProblem(closed.tree, "p"))).toEqual(locked("p"));
    expect(refusal(trashProblem(closed.tree, "lc"))).toEqual(locked("l"));
  });

  it("allows a copy of a locked card and its own archive into an unlocked owner", () => {
    expect(placeProblem(closed.tree, "c", ROOT_ID, true)).toBe(true);
    const nested = apply(build(["q", ROOT_ID, "project"], ["l2", "q", "latch"]), {
      type: "setData",
      id: "l2",
      data: { shut: true },
      stamp: STAMP,
    });
    expect(archiveProblem(nested.tree, "l2")).toBe(true);
  });

  it("is not checked by applyRecords (undo re-creates a recorded state)", () => {
    const { store, registry } = harness(open);
    registry.callToolSync("card.project.close", { cardId: "p" }, "ui");
    expect(selectLocked(store.getState().tree, "p")).toBe(true);
    expect(registry.callToolSync("workspace.undo", {}, "ui").isError).toBeFalsy();
    expect(selectLocked(store.getState().tree, "p")).toBe(false);
  });

  it("refuses every caller through the tools, with the locked card in the params", () => {
    const { registry } = harness(closed);
    for (const caller of ["ui", "assistant"] as const) {
      const rename = registry.callToolSync(
        "workspace.card.rename",
        { cardId: "c", title: "X" },
        caller,
      );
      const create = registry.checkCall("workspace.card.create", { parentId: "c" }, caller);
      const move = registry.checkCall(
        "workspace.card.move",
        { cardId: "o", newParentId: "p" },
        caller,
      );
      expect(refusalOfResult(rename)?.params["cardId"]).toBe("p");
      expect(refusal(create)).toEqual(locked("p"));
      expect(refusal(move)).toEqual(locked("p"));
    }
    const action = registry.checkCall("card.project.close", { cardId: "p" }, "ui");
    expect(refusal(action)).toEqual(locked("p"));
    expect(registry.checkCall("card.project.reopen", { cardId: "p" }, "ui")).toBe(true);
  });
});
