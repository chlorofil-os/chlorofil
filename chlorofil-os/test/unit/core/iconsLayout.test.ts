/**
 * The `icons` layout (decision 209): a layout name `layoutSpecProblem` and the trash's layout data
 * accept; an unknown name is refused.
 */
import { describe, expect, it } from "vitest";
import { layoutSpecProblem } from "@/core/view";
import { isTrashData } from "@/core/trash";

describe("icons layout", () => {
  it("is a valid layout spec, with sort and group", () => {
    expect(layoutSpecProblem({ source: "children", layout: "icons" })).toBeUndefined();
    expect(
      layoutSpecProblem({
        source: "children",
        layout: "icons",
        options: { sort: [{ meta: "title" }], group: { meta: "type" } },
      }),
    ).toBeUndefined();
  });

  it("refuses an unknown layout name", () => {
    expect(layoutSpecProblem({ source: "children", layout: "desktop" })).toBe(
      "unknown layout desktop",
    );
  });

  it("is valid trash data", () => {
    expect(isTrashData({ retentionDays: 30, layout: "icons" })).toBe(true);
  });
});
