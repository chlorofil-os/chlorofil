/**
 * Document-mode three-way merge (spec 06-persistence-sync §7): `mergeTrees` per card and field,
 * delete wins, sibling order and cycles; `repairTrash` (one trash after sync); `applyHeld` ("Keep
 * mine"). Base, local and server trees are built by reducer actions from one base.
 */
import { describe, expect, it } from "vitest";
import { type CardNode, createdStamps, ROOT_ID, TRASH_TYPE, UNSTAMPED } from "@/core/model";
import { applyHeld, mergeTrees, repairTrash } from "@/core/sync/merge";
import { apply, build, card, childIds, registerTestTypes, STAMP } from "../fixtures";

registerTestTypes();

const NOW = "2026-10-11T08:00:00.000Z";

const base = build(["a", ROOT_ID], ["b", ROOT_ID], ["x", "a"]);

/** The merged tree as a state, for `card` and `childIds`. */
const merged = (tree: CardNode) => ({ ...base, tree });

describe("mergeTrees (spec 06-persistence-sync §7)", () => {
  it("keeps the edits each side made to different cards and fields", () => {
    const local = apply(base, { type: "rename", id: "a", title: "Mine", stamp: STAMP });
    const current = apply(
      base,
      { type: "rename", id: "b", title: "Theirs", stamp: STAMP },
      { type: "addChild", id: "c", parentId: ROOT_ID, stamp: STAMP },
    );
    const out = mergeTrees(base.tree, local.tree, current.tree, NOW);
    expect(out.conflicts).toEqual([]);
    expect(card(merged(out.tree), "a").title).toBe("Mine");
    expect(card(merged(out.tree), "b").title).toBe("Theirs");
    expect(childIds(merged(out.tree), ROOT_ID)).toEqual(["a", "b", "c"]);
  });

  it("gives a field both sides changed to the server, holding the local value", () => {
    const local = apply(base, { type: "rename", id: "a", title: "Mine", stamp: STAMP });
    const current = apply(base, { type: "rename", id: "a", title: "Theirs", stamp: STAMP });
    const out = mergeTrees(base.tree, local.tree, current.tree, NOW);
    expect(card(merged(out.tree), "a").title).toBe("Theirs");
    expect(out.conflicts).toEqual([{ id: "a", title: "Theirs", fields: ["title"] }]);
    expect(out.held.get("a")).toEqual({ title: "Mine" });
  });

  it("lets a delete win over an edit, listing the lost edit", () => {
    const local = apply(base, { type: "rename", id: "x", title: "Mine", stamp: STAMP });
    const current = apply(base, { type: "delete", id: "x" });
    const out = mergeTrees(base.tree, local.tree, current.tree, NOW);
    expect(childIds(merged(out.tree), "a")).toEqual([]);
    expect(out.dropped).toEqual([{ id: "x", title: "Mine" }]);
  });

  it("drops a card added under a card the server deleted", () => {
    const local = apply(base, { type: "addChild", id: "y", parentId: "x", stamp: STAMP });
    const current = apply(base, { type: "delete", id: "a" });
    const out = mergeTrees(base.tree, local.tree, current.tree, NOW);
    expect(childIds(merged(out.tree), ROOT_ID)).toEqual(["b"]);
    expect(out.dropped.map((d) => d.id)).toEqual(["y"]);
  });

  it("orders siblings by the side that reordered, the other side's additions after their predecessor", () => {
    const local = apply(base, {
      type: "move",
      id: "b",
      newParentId: ROOT_ID,
      index: 0,
      stamp: STAMP,
    });
    const current = apply(base, { type: "addChild", id: "c", parentId: ROOT_ID, stamp: STAMP });
    const out = mergeTrees(base.tree, local.tree, current.tree, NOW);
    expect(childIds(merged(out.tree), ROOT_ID)).toEqual(["b", "c", "a"]);
  });

  it("gives a card the server's parent when the two moves make a cycle", () => {
    const local = apply(base, { type: "move", id: "a", newParentId: "b", index: 0, stamp: STAMP });
    const current = apply(base, {
      type: "move",
      id: "b",
      newParentId: "a",
      index: 0,
      stamp: STAMP,
    });
    const out = mergeTrees(base.tree, local.tree, current.tree, NOW);
    expect(childIds(merged(out.tree), ROOT_ID)).toEqual(["a"]);
    expect(childIds(merged(out.tree), "a")).toEqual(["b", "x"]);
  });

  it("without a base, a field that differs is a conflict", () => {
    const local = apply(base, { type: "rename", id: "a", title: "Mine", stamp: STAMP });
    const out = mergeTrees(null, local.tree, base.tree, NOW);
    expect(card(merged(out.tree), "a").title).toBe("Card 1");
    expect(out.conflicts.map((c) => c.id)).toEqual(["a"]);
  });
});

/** A card of `tree` literals: `type` container unless given. */
function node(id: string, children: CardNode[] = [], fields: Partial<CardNode> = {}): CardNode {
  return {
    id,
    title: id,
    autoTitle: false,
    type: "container",
    data: {},
    capabilities: {},
    ...createdStamps(UNSTAMPED),
    children,
    ...fields,
  };
}

describe("repairTrash (spec 06-persistence-sync §7)", () => {
  const OLD = "2026-10-01T00:00:00.000Z";

  it("keeps the trash with the smallest id and moves the other's items to its end", () => {
    const tree = node(ROOT_ID, [
      node("t2", [node("i2", [], { binned: { bin: "trash", from: ROOT_ID, index: 0, at: NOW } })], {
        type: TRASH_TYPE,
      }),
      node("t1", [node("i1", [], { binned: { bin: "trash", from: ROOT_ID, index: 1, at: OLD } })], {
        type: TRASH_TYPE,
      }),
    ]);
    const out = merged(repairTrash(tree));
    expect(childIds(out, ROOT_ID)).toEqual(["t1"]);
    expect(childIds(out, "t1")).toEqual(["i1", "i2"]);
    expect(card(out, "i2").binned).toEqual({ bin: "trash", from: ROOT_ID, index: 0, at: NOW });
  });

  it("sets a trash `binned` only on direct children of the trash, at the latest time in the tree", () => {
    const tree = node(ROOT_ID, [
      node(
        "t",
        [node("i", [node("deep", [], { binned: { bin: "trash", from: "i", index: 0, at: OLD } })])],
        {
          type: TRASH_TYPE,
        },
      ),
      node("live", [], { binned: { bin: "trash", from: ROOT_ID, index: 0, at: NOW } }),
    ]);
    const out = merged(repairTrash(tree));
    expect(card(out, "i").binned).toEqual({ bin: "trash", from: ROOT_ID, index: 0, at: NOW });
    expect(card(out, "deep").binned).toBeUndefined();
    expect(card(out, "live").binned).toBeUndefined();
  });

  it("returns the tree itself when it is consistent", () => {
    const tree = build(["t", ROOT_ID, "trash"], ["a", ROOT_ID]).tree;
    expect(repairTrash(tree)).toBe(tree);
  });
});

describe("applyHeld (spec 06-persistence-sync §7 'Keep mine')", () => {
  it("writes the held fields and moves the card last under a held parent", () => {
    const s = build(["a", ROOT_ID], ["b", ROOT_ID], ["y", "b"], ["x", "a"]);
    const out = merged(applyHeld(s.tree, "x", { title: "Mine", parentId: "b" }));
    expect(card(out, "x").title).toBe("Mine");
    expect(childIds(out, "b")).toEqual(["y", "x"]);
  });

  it("ignores a held parent that is gone or would make a cycle", () => {
    const s = build(["a", ROOT_ID], ["x", "a"]);
    expect(childIds(merged(applyHeld(s.tree, "a", { parentId: "x" })), ROOT_ID)).toEqual(["a"]);
    expect(childIds(merged(applyHeld(s.tree, "x", { parentId: "gone" })), "a")).toEqual(["x"]);
  });
});
