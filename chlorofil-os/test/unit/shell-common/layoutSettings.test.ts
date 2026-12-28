/** The options the layout picker's controls write (spec 05-shell §4.4, decision 202). */
import { describe, expect, it } from "vitest";
import type { CardLayoutOptions } from "@/core";
import { withGridNumber, withLanes, withOption, withSource } from "@/shell-common/layoutSettings";

const options: CardLayoutOptions = {
  by: { fact: "status" },
  lanes: ["open", "done"],
  dropAction: "setStatus",
  gap: 8,
};

describe("layout settings", () => {
  it("sets an option and removes it for undefined, keeping the others", () => {
    expect(withOption(options, "close", "delete")).toEqual({ ...options, close: "delete" });
    expect(withOption(options, "newTab", false)).toEqual({ ...options, newTab: false });
    expect(withOption(options, "dropAction", undefined)).toEqual({
      by: options.by,
      lanes: options.lanes,
      gap: 8,
    });
    expect(Object.keys(withOption({}, "columns", undefined))).toEqual([]);
  });

  it("drops the lanes with a new board source only", () => {
    expect(withSource(options, "by", { fact: "status" })).toEqual(options);
    expect(withSource(options, "by", { fact: "owner" })).toEqual({
      by: { fact: "owner" },
      dropAction: "setStatus",
      gap: 8,
    });
    expect(withSource(options, "date", { fact: "due" }).lanes).toEqual(options.lanes);
    expect(withSource({ date: { fact: "due" } }, "date", undefined)).toEqual({});
  });

  it("removes empty lanes", () => {
    expect(withLanes({ lanes: ["a"] }, [])).toEqual({});
    expect(withLanes({}, ["a"])).toEqual({ lanes: ["a"] });
  });

  it("takes a number the grid accepts, removes a blank one, refuses the rest", () => {
    expect(withGridNumber(options, "gap", "12")).toEqual({ ...options, gap: 12 });
    expect(withGridNumber(options, "gap", " ")?.gap).toBeUndefined();
    expect(withGridNumber(options, "maxCols", "9")).toBeUndefined();
    expect(withGridNumber(options, "row", "x")).toBeUndefined();
  });
});
