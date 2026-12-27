/**
 * A query by `ids` (spec 04-facts-query §3) skips what a query by place skips: the cards inside the
 * templates card and the dock's own cards.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID, selectDockLinks } from "@/core";
import { DOCK_SIDE_ID, TEMPLATES_TYPE } from "@/core/model";
import { queryCards } from "@/core/query";
import { isRefusal } from "@/core/refusal";
import { apply, build, registerTestTypes } from "./fixtures";

registerTestTypes();

describe("queryCards by ids", () => {
  const plain = apply(build(["a", ROOT_ID], ["t", ROOT_ID], ["t1", "t"], ["t2", "t1"]), {
    type: "dock",
    id: "a",
  });
  const tree = {
    ...plain.tree,
    children: plain.tree.children.map((c) => (c.id === "t" ? { ...c, type: TEMPLATES_TYPE } : c)),
  };
  const found = (ids: readonly string[], under?: string) => {
    const result = queryCards(tree, ROOT_ID, { ids, ...(under ? { under } : {}) });
    return isRefusal(result) ? result : result.items.map((i) => i.meta.id);
  };

  it("leaves out the cards inside templates, not the templates card", () => {
    expect(found(["a", "t", "t1", "t2"])).toEqual(["a", "t"]);
  });

  it("finds them when it looks inside the templates card, as a query by place does", () => {
    expect(found(["t1", "t2"], "t")).toEqual(["t1", "t2"]);
  });

  it("leaves out the dock card and its tabs", () => {
    const tab = selectDockLinks(tree)[0]?.id ?? "";
    expect(tab).not.toBe("");
    expect(found(["a", tab, DOCK_SIDE_ID])).toEqual(["a"]);
  });
});
