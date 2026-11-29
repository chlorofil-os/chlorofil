/**
 * The reducer (spec 01-model §3): what each card action changes, archive bins (spec 01-model §4)
 * included, and that a rejected action returns the same state object, so the store notifies nobody.
 */
import { describe, expect, it } from "vitest";
import { snapshotOf } from "@/core/cardInfo";
import { type CardSnapshot, createdStamps, ROOT_ID } from "@/core/model";
import { queryCards } from "@/core/query";
import { isRefusal, refusalOfResult } from "@/core/refusal";
import { arrivalProblem, placeProblem } from "@/core/rules";
import { searchTitles } from "@/core/search";
import {
  selectBinItems,
  selectCardMeta,
  selectChildren,
  selectChildSummaries,
  selectDescendantCount,
  selectDisplayNumber,
  selectInBin,
  selectSibling,
  selectVisibleTreeRows,
} from "@/core/selectors";
import { createStore } from "@/core/store";
import { archiveProblem, deleteProblem, expiredItems, trashProblem } from "@/core/trash";
import { reducer, repairUi, type WorkspaceAction } from "@/core/workspace";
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

const AT = "2026-10-11T08:00:00.000Z";

/** Snapshot of card `id`, with `fields` on top. */
function snapshot(
  tree: Parameters<typeof snapshotOf>[0],
  id: string,
  fields: Partial<CardSnapshot> = {},
): CardSnapshot {
  const record = snapshotOf(tree, id);
  if (!record) throw new Error(`no card ${id}`);
  return { ...record, ...fields };
}

describe("addChild (spec 01-model §3)", () => {
  it("creates the card last, with its type's default data, title and capabilities", () => {
    const s = build(["a", ROOT_ID], ["b", ROOT_ID], ["n", "a", "note"], ["f", ROOT_ID, "fixed"]);
    expect(childIds(s, ROOT_ID)).toEqual(["a", "b", "f"]);
    expect(card(s, "a")).toMatchObject({ title: "Card 1", autoTitle: true, type: "container" });
    expect(card(s, "b").title).toBe("Card 2");
    expect(card(s, "n")).toMatchObject({ title: "Note", type: "note", data: { text: "" } });
    expect(card(s, "f").capabilities).toEqual({ canMove: false });
  });

  it("inserts at `index`, clamped to the children", () => {
    const s = build(["a", ROOT_ID], ["b", ROOT_ID]);
    const add = (id: string, index: number): WorkspaceAction => ({
      type: "addChild",
      id,
      parentId: ROOT_ID,
      index,
      stamp: STAMP,
    });
    expect(childIds(apply(s, add("c", 1)), ROOT_ID)).toEqual(["a", "c", "b"]);
    expect(childIds(apply(s, add("c", 99)), ROOT_ID)).toEqual(["a", "b", "c"]);
    expect(childIds(apply(s, add("c", -3)), ROOT_ID)).toEqual(["c", "a", "b"]);
  });

  it("stores the given data when the type accepts it", () => {
    const s = apply(build(), {
      type: "addChild",
      id: "n",
      parentId: ROOT_ID,
      cardType: "note",
      data: { text: "hello" },
      stamp: STAMP,
    });
    expect(card(s, "n").data).toEqual({ text: "hello" });
  });
});

describe("rename (spec 01-model §3, DS §2.2)", () => {
  it("trims the title and clears autoTitle", () => {
    const s = apply(build(["a", ROOT_ID]), {
      type: "rename",
      id: "a",
      title: "  Plans  ",
      stamp: STAMP,
    });
    expect(card(s, "a")).toMatchObject({ title: "Plans", autoTitle: false });
  });

  it("an unchanged commit of an auto title keeps the title and clears autoTitle (spec 05-shell §4.3)", () => {
    const before = build(["a", ROOT_ID]);
    const title = card(before, "a").title;
    const s = apply(before, { type: "rename", id: "a", title, stamp: STAMP });
    expect(card(s, "a")).toMatchObject({ title, autoTitle: false });
  });

  it("an unchanged commit of a manual title returns the same state", () => {
    const s = apply(build(["a", ROOT_ID]), {
      type: "rename",
      id: "a",
      title: "Plans",
      stamp: STAMP,
    });
    expect(reducer(s, { type: "rename", id: "a", title: "Plans", stamp: STAMP })).toBe(s);
  });
});

describe("setData and runCardAction (spec 01-model §3, 07-commands §6)", () => {
  it("replaces data the type accepts, and runs a type's action on it", () => {
    const s = apply(
      build(["n", ROOT_ID, "note"]),
      { type: "setData", id: "n", data: { text: "a" }, stamp: STAMP },
      { type: "runCardAction", ids: ["n"], name: "append", args: { text: "b" }, stamp: STAMP },
    );
    expect(card(s, "n").data).toEqual({ text: "ab" });
  });
});

describe("move (spec 01-model §3)", () => {
  it("reorders within the parent, keeping the title", () => {
    const s = apply(build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID]), {
      type: "move",
      id: "c",
      newParentId: ROOT_ID,
      index: 0,
      stamp: STAMP,
    });
    expect(childIds(s, ROOT_ID)).toEqual(["c", "a", "b"]);
    expect(card(s, "c").title).toBe("Card 3");
  });

  it("renames an auto-titled card by its type's rule in its new parent (spec 02-card-types §6)", () => {
    const s = build(["a", ROOT_ID], ["b", ROOT_ID], ["x", "a"], ["y", "b"]);
    const moved = apply(s, { type: "move", id: "x", newParentId: "b", index: 9, stamp: STAMP });
    expect(childIds(moved, "a")).toEqual([]);
    expect(childIds(moved, "b")).toEqual(["y", "x"]);
    expect(card(moved, "x").title).toBe("Card 2");
  });

  it("keeps a title the user set", () => {
    const s = apply(
      build(["a", ROOT_ID], ["b", ROOT_ID], ["x", "a"]),
      { type: "rename", id: "x", title: "Kept", stamp: STAMP },
      { type: "move", id: "x", newParentId: "b", index: 0, stamp: STAMP },
    );
    expect(card(s, "x").title).toBe("Kept");
    expect(childIds(s, "b")).toEqual(["x"]);
  });
});

describe("copy (spec 05-shell §4.9)", () => {
  it("inserts a deep copy under the new ids, titled '(copy)' beside its source", () => {
    const s = apply(
      build(["a", ROOT_ID], ["x", "a"]),
      { type: "rename", id: "a", title: "Plans", stamp: STAMP },
      {
        type: "copy",
        id: "a",
        newParentId: ROOT_ID,
        index: 9,
        ids: { a: "a2", x: "x2" },
        stamp: STAMP,
      },
    );
    expect(childIds(s, ROOT_ID)).toEqual(["a", "a2"]);
    expect(card(s, "a2").title).toBe("Plans (copy)");
    expect(childIds(s, "a2")).toEqual(["x2"]);
    expect(card(s, "x2").title).toBe(card(s, "x").title);
    expect(childIds(s, "a")).toEqual(["x"]);
  });

  it("keeps the source's title in another parent where no sibling has it", () => {
    const s = apply(
      build(["a", ROOT_ID], ["b", ROOT_ID]),
      { type: "rename", id: "a", title: "Plans", stamp: STAMP },
      { type: "copy", id: "a", newParentId: "b", index: 0, ids: { a: "a2" }, stamp: STAMP },
    );
    expect(card(s, "a2").title).toBe("Plans");
  });
});

describe("trash and restore (spec 01-model §3, 05-shell §4.6)", () => {
  const base = build(["t", ROOT_ID, "trash"], ["a", ROOT_ID], ["b", ROOT_ID], ["x", "a"]);
  const trashed = apply(
    base,
    { type: "focus", id: "x" },
    { type: "trash", id: "a", stamp: stampAt(AT) },
  );

  it("moves the card to the end of the trash with where it came from", () => {
    expect(childIds(trashed, ROOT_ID)).toEqual(["t", "b"]);
    expect(childIds(trashed, "t")).toEqual(["a"]);
    expect(card(trashed, "a").binned).toEqual({ bin: "trash", from: ROOT_ID, index: 1, at: AT });
    expect(childIds(trashed, "a")).toEqual(["x"]);
  });

  it("moves a focus inside the trashed card to its nearest surviving ancestor", () => {
    expect(trashed.ui.focusId).toBe(ROOT_ID);
  });

  it("makes cards in trash read-only", () => {
    expect(reducer(trashed, { type: "rename", id: "a", title: "New", stamp: STAMP })).toBe(trashed);
    expect(reducer(trashed, { type: "setData", id: "x", data: { k: 1 }, stamp: STAMP })).toBe(
      trashed,
    );
  });

  it("restores an item to its former place without `binned`", () => {
    const s = apply(trashed, { type: "restore", id: "a", stamp: STAMP });
    expect(childIds(s, ROOT_ID)).toEqual(["t", "a", "b"]);
    expect(card(s, "a").binned).toBeUndefined();
    expect(childIds(s, "t")).toEqual([]);
  });

  it("restores to the end of root when the former parent is gone", () => {
    const s = apply(
      base,
      { type: "trash", id: "x", stamp: stampAt(AT) },
      { type: "trash", id: "a", stamp: stampAt(AT) },
      { type: "restore", id: "x", stamp: STAMP },
    );
    expect(childIds(s, ROOT_ID)).toEqual(["t", "b", "x"]);
  });
});

describe("archive bins (spec 01-model §4, decision 159)", () => {
  const base = apply(
    build(
      ["t", ROOT_ID, "trash"],
      ["p", ROOT_ID, "project"],
      ["s", "p"],
      ["a", "s"],
      ["b", "s"],
      ["c", "p"],
      ["o", ROOT_ID],
    ),
    { type: "rename", id: "a", title: "Zeta", stamp: STAMP },
  );
  const archived = apply(
    base,
    { type: "focus", id: "a" },
    { type: "archive", id: "a", stamp: stampAt(AT) },
  );
  const codeOf = (problem: unknown) => (isRefusal(problem) ? problem.code : problem);

  it("puts the card at the end of its nearest archive owner's children, binned with its origin", () => {
    expect(childIds(archived, "p")).toEqual(["s", "c", "a"]);
    expect(childIds(archived, "s")).toEqual(["b"]);
    expect(card(archived, "a").binned).toEqual({ bin: "archive", from: "s", index: 0, at: AT });
    expect(selectInBin(archived.tree, "a")).toBe("archive");
    expect(selectBinItems(archived.tree, "p").map((n) => n.id)).toEqual(["a"]);
    expect(selectChildren(archived.tree, "p").map((n) => n.id)).toEqual(["s", "c"]);
    expect(archived.ui.focusId).toBe("s");
  });

  it("keeps archived cards out of rollups, numbering, query and search", () => {
    expect(selectChildSummaries(archived.tree, "p").map((c) => c.meta.id)).toEqual(["s", "c"]);
    expect(selectCardMeta(archived.tree, "p")?.childCount).toBe(2);
    expect(selectDescendantCount(archived.tree, "p")).toBe(3);
    expect(selectDisplayNumber(archived.tree, "c")).toBe("2.2");
    expect(selectDisplayNumber(archived.tree, "a")).toBe("");
    const found = queryCards(archived.tree, ROOT_ID, {});
    if (isRefusal(found)) throw new Error(found.reason);
    expect(found.items.map((r) => r.meta.id)).toEqual(["t", "p", "s", "b", "c", "o"]);
    expect(searchTitles(base.tree, "zeta", [], 50).map((h) => h.node.id)).toEqual(["a"]);
    expect(searchTitles(archived.tree, "zeta", [], 50).map((h) => h.node.id)).toEqual([]);
    expect(expiredItems(archived.tree, new Date("2999-01-01T00:00:00Z"))).toEqual([]);
  });

  it("makes archived cards read-only and no destination", () => {
    expect(reducer(archived, { type: "rename", id: "a", title: "X", stamp: STAMP })).toBe(archived);
    expect(codeOf(arrivalProblem(archived.tree, "a", "container"))).toBe("intoArchive");
    expect(codeOf(placeProblem(archived.tree, "a", "c", false))).toBe("alreadyArchived");
    expect(codeOf(archiveProblem(archived.tree, "a"))).toBe("alreadyArchived");
    expect(codeOf(trashProblem(archived.tree, "a"))).toBe("alreadyArchived");
    expect(deleteProblem(archived.tree, "a")).toBe(true);
  });

  it("refuses an archive without an archive owner (noArchive)", () => {
    expect(codeOf(archiveProblem(base.tree, "o"))).toBe("noArchive");
    expect(codeOf(archiveProblem(base.tree, "p"))).toBe("noArchive");
    expect(reducer(base, { type: "archive", id: "o", stamp: STAMP })).toBe(base);
  });

  it("adds new children before the archive items", () => {
    const s = apply(archived, { type: "addChild", id: "n", parentId: "p", stamp: STAMP });
    expect(childIds(s, "p")).toEqual(["s", "c", "n", "a"]);
    expect(selectDisplayNumber(s.tree, "n")).toBe("2.3");
  });

  it("restores to the origin, else to the end of the owner", () => {
    const back = apply(archived, { type: "restore", id: "a", stamp: STAMP });
    expect(childIds(back, "s")).toEqual(["a", "b"]);
    expect(card(back, "a").binned).toBeUndefined();
    const gone = apply(
      archived,
      { type: "trash", id: "s", stamp: stampAt(AT) },
      { type: "restore", id: "a", stamp: STAMP },
    );
    expect(childIds(gone, "p")).toEqual(["c", "a"]);
  });

  it("focuses the owner with the item highlighted on a focus of an archived card", () => {
    const s = apply(archived, { type: "focus", id: "a" });
    expect(s.ui.focusId).toBe("p");
    expect(s.ui.binItem).toBe("a");
    expect(apply(s, { type: "focus", id: "c" }).ui.binItem).toBeUndefined();
  });

  it("moves the archive with its owner, starts a copy's archive empty, trashes it with the owner", () => {
    const moved = apply(archived, {
      type: "move",
      id: "p",
      newParentId: "o",
      index: 0,
      stamp: STAMP,
    });
    expect(childIds(moved, "p")).toEqual(["s", "c", "a"]);
    const copied = apply(archived, {
      type: "copy",
      id: "p",
      newParentId: ROOT_ID,
      index: 9,
      ids: { p: "p2", s: "s2", b: "b2", c: "c2", a: "a2" },
      stamp: STAMP,
    });
    expect(childIds(copied, "p2")).toEqual(["s2", "c2"]);
    const trashed = apply(archived, { type: "trash", id: "p", stamp: STAMP });
    expect(childIds(trashed, "t")).toEqual(["p"]);
    expect(card(trashed, "a").binned?.bin).toBe("archive");
  });

  it("archives and restores through the tools, undoably", () => {
    const { store, registry } = harness(base);
    const done = registry.callToolSync(
      "workspace.card.archive",
      { cardIds: ["a", "b"] },
      "assistant",
    );
    expect(done.isError).toBeFalsy();
    expect(childIds(store.getState(), "p")).toEqual(["s", "c", "a", "b"]);
    registry.callToolSync("workspace.undo", {}, "ui");
    expect(childIds(store.getState(), "s")).toEqual(["a", "b"]);
    const none = registry.callToolSync("workspace.card.archive", { cardId: "o" }, "ui");
    expect(refusalOfResult(none)?.code).toBe("noArchive");
  });
});

describe("applyRecords (spec 01-model §3, 07-commands §7)", () => {
  const s = build(["a", ROOT_ID], ["b", ROOT_ID], ["x", "a"]);

  it("writes snapshots and removes subtrees in one step", () => {
    const next = apply(s, {
      type: "applyRecords",
      upserts: [snapshot(s.tree, "b", { title: "Renamed", autoTitle: false })],
      deletes: ["a"],
    });
    expect(childIds(next, ROOT_ID)).toEqual(["b"]);
    expect(card(next, "b")).toMatchObject({ title: "Renamed", autoTitle: false });
  });

  it("inserts a card from a snapshot at its index, and moves one whose parent changed", () => {
    const created: CardSnapshot = {
      id: "n",
      parentId: ROOT_ID,
      index: 0,
      title: "New",
      autoTitle: false,
      type: "container",
      data: {},
      capabilities: {},
      ...createdStamps(STAMP),
    };
    const next = apply(s, {
      type: "applyRecords",
      upserts: [created, snapshot(s.tree, "x", { parentId: "b", index: 0 })],
      deletes: [],
    });
    expect(childIds(next, ROOT_ID)).toEqual(["n", "a", "b"]);
    expect(childIds(next, "b")).toEqual(["x"]);
  });

  it("repairs the focus when its card is removed", () => {
    const focused = apply(s, { type: "focus", id: "x" });
    const next = apply(focused, { type: "applyRecords", upserts: [], deletes: ["a"] });
    expect(next.ui.focusId).toBe(ROOT_ID);
  });
});

describe("a rejected action returns the same state (spec 01-model §3)", () => {
  const s = apply(
    build(
      ["t", ROOT_ID, "trash"],
      ["a", ROOT_ID],
      ["b", ROOT_ID],
      ["x", "a"],
      ["n", ROOT_ID, "note"],
      ["f", ROOT_ID, "fixed"],
      ["g", ROOT_ID],
    ),
    { type: "trash", id: "g", stamp: stampAt(AT) },
  );
  const orphan: CardSnapshot = { ...snapshot(s.tree, "b"), id: "z", parentId: "missing" };
  const cases: [string, WorkspaceAction][] = [
    ["addChild with an id in use", { type: "addChild", id: "a", parentId: ROOT_ID, stamp: STAMP }],
    [
      "addChild of an unknown type",
      { type: "addChild", id: "z", parentId: ROOT_ID, cardType: "?", stamp: STAMP },
    ],
    [
      "addChild with invalid data",
      {
        type: "addChild",
        id: "z",
        parentId: ROOT_ID,
        cardType: "note",
        data: { text: 1 },
        stamp: STAMP,
      },
    ],
    ["addChild under a leaf", { type: "addChild", id: "z", parentId: "n", stamp: STAMP }],
    [
      "addChild under a missing card",
      { type: "addChild", id: "z", parentId: "missing", stamp: STAMP },
    ],
    [
      "addChild of a second trash",
      { type: "addChild", id: "z", parentId: ROOT_ID, cardType: "trash", stamp: STAMP },
    ],
    ["rename to blank", { type: "rename", id: "a", title: "   ", stamp: STAMP }],
    ["rename of a missing card", { type: "rename", id: "missing", title: "New", stamp: STAMP }],
    ["setData with invalid data", { type: "setData", id: "n", data: { text: 1 }, stamp: STAMP }],
    [
      "runCardAction of an unknown action",
      { type: "runCardAction", ids: ["n"], name: "?", args: {}, stamp: STAMP },
    ],
    [
      "runCardAction with arguments outside its schema",
      { type: "runCardAction", ids: ["n"], name: "append", args: { text: 1 }, stamp: STAMP },
    ],
    [
      "move to its own place",
      { type: "move", id: "a", newParentId: ROOT_ID, index: 1, stamp: STAMP },
    ],
    [
      "move into its own child",
      { type: "move", id: "a", newParentId: "x", index: 0, stamp: STAMP },
    ],
    [
      "move of a `canMove: false` card",
      { type: "move", id: "f", newParentId: "a", index: 0, stamp: STAMP },
    ],
    ["move into the trash", { type: "move", id: "b", newParentId: "t", index: 0, stamp: STAMP }],
    ["move of the root", { type: "move", id: ROOT_ID, newParentId: "a", index: 0, stamp: STAMP }],
    [
      "copy onto an id in use",
      {
        type: "copy",
        id: "a",
        newParentId: ROOT_ID,
        index: 0,
        ids: { a: "b", x: "x2" },
        stamp: STAMP,
      },
    ],
    [
      "copy with a repeated new id",
      {
        type: "copy",
        id: "a",
        newParentId: ROOT_ID,
        index: 0,
        ids: { a: "z", x: "z" },
        stamp: STAMP,
      },
    ],
    [
      "copy without an id for every card",
      { type: "copy", id: "a", newParentId: ROOT_ID, index: 0, ids: { a: "a2" }, stamp: STAMP },
    ],
    ["trash of the root", { type: "trash", id: ROOT_ID, stamp: stampAt(AT) }],
    ["trash of the trash", { type: "trash", id: "t", stamp: stampAt(AT) }],
    ["trash of a card in trash", { type: "trash", id: "g", stamp: stampAt(AT) }],
    ["restore of a card not in trash", { type: "restore", id: "a", stamp: STAMP }],
    ["delete of the root", { type: "delete", id: ROOT_ID }],
    [
      "applyRecords under a missing parent",
      { type: "applyRecords", upserts: [orphan], deletes: [] },
    ],
    ["applyRecords deleting a missing card", { type: "applyRecords", upserts: [], deletes: ["?"] }],
    [
      "applyRecords adding a second trash",
      {
        type: "applyRecords",
        upserts: [{ ...snapshot(s.tree, "t"), id: "t2", index: 0 }],
        deletes: [],
      },
    ],
  ];

  it.each(cases)("%s", (_name, action) => {
    expect(reducer(s, action)).toBe(s);
  });

  it("is all or nothing for applyRecords: a valid upsert beside an invalid one is not written", () => {
    const action: WorkspaceAction = {
      type: "applyRecords",
      upserts: [snapshot(s.tree, "b", { title: "Renamed" }), orphan],
      deletes: [],
    };
    expect(reducer(s, action)).toBe(s);
  });

  it("notifies no store subscriber", () => {
    const store = createStore(reducer, s);
    let notified = 0;
    store.subscribe(() => (notified += 1));
    store.dispatch({ type: "rename", id: "a", title: "  ", stamp: STAMP });
    expect(store.getState()).toBe(s);
    expect(notified).toBe(0);
    store.dispatch({ type: "rename", id: "a", title: "Done", stamp: STAMP });
    expect(notified).toBe(1);
  });
});

describe("meta stamps (decision 150)", () => {
  const T0 = stampAt("2026-10-01T00:00:00.000Z", "ann");
  const T1 = stampAt("2026-10-02T00:00:00.000Z", "bob");
  const T2 = stampAt("2026-10-03T00:00:00.000Z", "cy");
  const stamps = (s: Parameters<typeof card>[0], id: string) => {
    const { createdAt, createdBy, updatedAt, updatedBy } = card(s, id);
    return [createdAt, createdBy, updatedAt, updatedBy];
  };
  const created = apply(build(["p", ROOT_ID]), {
    type: "addChild",
    id: "n",
    parentId: "p",
    cardType: "note",
    stamp: T0,
  });

  it("addChild stamps created and updated; the parent's stay", () => {
    expect(stamps(created, "n")).toEqual([T0.at, "ann", T0.at, "ann"]);
    expect(stamps(created, "p")).toEqual([STAMP.at, "tester", STAMP.at, "tester"]);
  });

  it("rename, setData, an action, a move, trash and restore advance only updated", () => {
    const steps: [WorkspaceAction, string][] = [
      [{ type: "rename", id: "n", title: "Named", stamp: T1 }, "bob"],
      [{ type: "setData", id: "n", data: { text: "x" }, stamp: T2 }, "cy"],
      [
        { type: "runCardAction", ids: ["n"], name: "append", args: { text: "y" }, stamp: T1 },
        "bob",
      ],
      [{ type: "move", id: "n", newParentId: ROOT_ID, index: 0, stamp: T2 }, "cy"],
    ];
    let s = created;
    for (const [action, by] of steps) {
      s = apply(s, action);
      const [createdAt, createdBy, , updatedBy] = stamps(s, "n");
      expect([createdAt, createdBy, updatedBy]).toEqual([T0.at, "ann", by]);
    }
    expect(stamps(s, "n")[2]).toBe(T2.at);
    s = apply(s, { type: "addChild", id: "t", parentId: ROOT_ID, cardType: "trash", stamp: T0 });
    s = apply(s, { type: "trash", id: "n", stamp: T1 });
    expect(card(s, "n").binned?.at).toBe(T1.at);
    expect(stamps(s, "n")).toEqual([T0.at, "ann", T1.at, "bob"]);
    s = apply(s, { type: "restore", id: "n", stamp: T2 });
    expect(stamps(s, "n")).toEqual([T0.at, "ann", T2.at, "cy"]);
  });

  it("copy stamps the copies as new cards", () => {
    const s = apply(created, {
      type: "copy",
      id: "p",
      newParentId: ROOT_ID,
      index: 9,
      ids: { p: "p2", n: "n2" },
      stamp: T2,
    });
    expect(stamps(s, "p2")).toEqual([T2.at, "cy", T2.at, "cy"]);
    expect(stamps(s, "n2")).toEqual([T2.at, "cy", T2.at, "cy"]);
  });

  it("applyRecords writes the snapshot's stamps, or updated from its own stamp", () => {
    const record = snapshot(created.tree, "n", {
      title: "Again",
      updatedAt: T1.at,
      updatedBy: "x",
    });
    const kept = apply(created, { type: "applyRecords", upserts: [record], deletes: [] });
    expect(stamps(kept, "n")).toEqual([T0.at, "ann", T1.at, "x"]);
    const stamped = apply(created, {
      type: "applyRecords",
      upserts: [record],
      deletes: [],
      stamp: T2,
    });
    expect(stamps(stamped, "n")).toEqual([T0.at, "ann", T2.at, "cy"]);
  });
});

describe("leaf placement (spec 02-card-types §2.4, 05-shell §2.10, decision 156)", () => {
  const s = build(["f", ROOT_ID, "form"], ["e1", "f", "entry"], ["e2", "f", "entry"], ["a", "f"]);

  it("a leaf takes no children: an add into it is rejected", () => {
    expect(apply(s, { type: "addChild", id: "z", parentId: "e1", stamp: STAMP })).toBe(s);
  });

  it("a focus on a leaf puts its parent on the stage", () => {
    expect(apply(s, { type: "focus", id: "e1" }).ui.focusId).toBe("f");
  });

  it("a leaf is never docked", () => {
    expect(apply(s, { type: "dock", id: "e1" })).toBe(s);
  });

  it("a leaf is no tree row: its parent lists only the other children", () => {
    const open = apply(s, { type: "setRowExpanded", id: "f", expanded: true });
    const rows = selectVisibleTreeRows(open.tree, open.ui.expandedRows);
    expect(rows.map((r) => r.node.id)).toEqual([ROOT_ID, "f", "a"]);
    expect(rows.find((r) => r.node.id === "a")?.setSize).toBe(1);
  });

  it("the sibling keys skip leaves", () => {
    const t = build(["x", ROOT_ID], ["l", ROOT_ID, "entry"], ["y", ROOT_ID]);
    expect(selectSibling(t.tree, "x", 1)?.id).toBe("y");
  });

  it("a stored focus on a leaf is repaired to its parent", () => {
    const stored = { ...s.ui, focusId: "e2" };
    expect(repairUi(stored, s.tree, s.tree, "e2").focusId).toBe("f");
  });
});

describe("select (spec 03-views §3.3, decision 157)", () => {
  const s = build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID], ["x", "a"]);

  it("selects live siblings in the order given, each once", () => {
    const next = apply(s, { type: "select", ids: ["c", "a", "c"] });
    expect(next.ui.selection).toEqual(["c", "a"]);
  });

  it("rejects cards of different parents and unknown cards", () => {
    expect(apply(s, { type: "select", ids: ["a", "x"] })).toBe(s);
    expect(apply(s, { type: "select", ids: ["a", "zz"] })).toBe(s);
  });

  it("an empty list clears it; a focus change clears it", () => {
    const selected = apply(s, { type: "select", ids: ["a", "b"] });
    expect(apply(selected, { type: "select", ids: [] }).ui.selection).toBeUndefined();
    expect(apply(selected, { type: "focus", id: "c" }).ui.selection).toBeUndefined();
  });

  it("a removed card leaves the selection", () => {
    const selected = apply(s, { type: "select", ids: ["a", "b"] });
    expect(apply(selected, { type: "delete", id: "b" }).ui.selection).toEqual(["a"]);
  });
});

describe("batch runCardAction (spec 07-commands §6.2, decision 157)", () => {
  const s = build(["f", ROOT_ID, "form"], ["e1", "f", "entry"], ["e2", "f", "entry"]);
  const n = (state: typeof s, id: string) => (card(state, id).data as { n: number }).n;

  it("applies every card's new data in one step", () => {
    const next = apply(s, {
      type: "runCardAction",
      ids: ["e1", "e2"],
      name: "bump",
      args: { by: 2 },
      stamp: STAMP,
    });
    expect([n(next, "e1"), n(next, "e2")]).toEqual([2, 2]);
  });

  it("all or nothing: a refused run changes no card", () => {
    const high = apply(s, {
      type: "setData",
      id: "e2",
      data: { n: 8 },
      stamp: STAMP,
    });
    const action: WorkspaceAction = {
      type: "runCardAction",
      ids: ["e1", "e2"],
      name: "bump",
      args: { by: 2 },
      stamp: STAMP,
    };
    expect(apply(high, action)).toBe(high);
  });

  it("a single-card action on more than one card is rejected", () => {
    const action: WorkspaceAction = {
      type: "runCardAction",
      ids: ["e1", "e2"],
      name: "tick",
      args: {},
      stamp: STAMP,
    };
    expect(apply(s, action)).toBe(s);
  });
});

describe("runtime fields (spec 02-card-types §2.6, decision 166)", () => {
  const s = build(
    ["f", ROOT_ID, "form"],
    ["e1", "f", "entry"],
    ["o", ROOT_ID],
    ["e3", "o", "entry"],
  );

  it("setData keeps valid values in data.fields; isValid sees the data without them", () => {
    const data = { n: 1, fields: { status: "done", points: 3 } };
    const next = apply(s, { type: "setData", id: "e1", data, stamp: STAMP });
    expect(card(next, "e1").data).toEqual(data);
  });

  it("a value outside the parent's schema is rejected", () => {
    const data = { n: 1, fields: { status: "later" } };
    expect(apply(s, { type: "setData", id: "e1", data, stamp: STAMP })).toBe(s);
  });

  it("without a schema from the parent, fields are not checked", () => {
    const data = { n: 1, fields: { anything: true } };
    const next = apply(s, { type: "setData", id: "e3", data, stamp: STAMP });
    expect(card(next, "e3").data).toEqual(data);
  });
});
