/**
 * The navigation panel's shared tree rules (spec 05-shell §2.3, 10-shell-conformance §3.4) every
 * shell renders from: the row indent per level, a pinned row's bin suffix and the tree ids.
 */
import { describe, expect, it } from "vitest";
import { binLabel, NAV_TREE_IDS, treeRowIndent } from "@/shell-common/tree";

describe("tree rules", () => {
  it("indents a row 4px at level 1 and 12px more per level", () => {
    expect(treeRowIndent(1)).toBe(4);
    expect(treeRowIndent(2)).toBe(16);
    expect(treeRowIndent(4)).toBe(40);
  });

  it("labels a pinned row by its bin, nothing when live or unlabelled", () => {
    expect(binLabel("trash", "In trash", "Archived")).toBe("In trash");
    expect(binLabel("archive", "In trash", "Archived")).toBe("Archived");
    expect(binLabel(undefined, "In trash", "Archived")).toBeUndefined();
    expect(binLabel("trash", undefined, undefined)).toBeUndefined();
  });

  it("names the three trees as the DOM contract does", () => {
    expect(NAV_TREE_IDS).toEqual({
      pinned: "chlorofil-nav-pinned",
      recent: "chlorofil-nav-recent",
      cards: "chlorofil-nav-cards",
    });
  });
});
