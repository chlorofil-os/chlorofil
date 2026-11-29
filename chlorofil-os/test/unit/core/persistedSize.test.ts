/**
 * Persisted size warning (spec 05-shell §10): the 4MB threshold, the serialised size of the
 * persisted fields, and the store-only `oversize` flag the persistence loop sets.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { isOversize, PERSISTED_SIZE_WARNING, serialisedSize } from "@/core/persistedSize";
import { selectOversize } from "@/core/selectors";
import { reducer } from "@/core/workspace";
import { build, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

describe("persisted size threshold (spec 05-shell §10)", () => {
  it("is 4MB, warning strictly above it", () => {
    expect(PERSISTED_SIZE_WARNING).toBe(4 * 1024 * 1024);
    expect(isOversize(PERSISTED_SIZE_WARNING)).toBe(false);
    expect(isOversize(PERSISTED_SIZE_WARNING + 1)).toBe(true);
    expect(isOversize(0)).toBe(false);
  });

  it("measures the JSON of tree and ui only, not the store-only fields", () => {
    const s = build(["a", ROOT_ID], ["n", "a", "note"]);
    const size = serialisedSize(s);
    expect(size).toBe(JSON.stringify({ tree: s.tree, ui: s.ui }).length);
    const flagged = reducer(s, { type: "setOversize", oversize: true });
    expect(serialisedSize(flagged)).toBe(size);
  });

  it("counts a large note's text", () => {
    const s = build(["n", ROOT_ID, "note"]);
    const text = "x".repeat(PERSISTED_SIZE_WARNING);
    const big = reducer(s, { type: "setData", id: "n", data: { text }, stamp: STAMP });
    expect(serialisedSize(big)).toBeGreaterThan(PERSISTED_SIZE_WARNING);
    expect(isOversize(serialisedSize(big))).toBe(true);
  });
});

describe("setOversize (spec 05-shell §10)", () => {
  it("sets and clears the flag; an unchanged flag returns the same state", () => {
    const s = build(["a", ROOT_ID]);
    expect(selectOversize(s)).toBe(false);
    expect(reducer(s, { type: "setOversize", oversize: false })).toBe(s);
    const over = reducer(s, { type: "setOversize", oversize: true });
    expect(selectOversize(over)).toBe(true);
    expect(reducer(over, { type: "setOversize", oversize: true })).toBe(over);
    const cleared = reducer(over, { type: "setOversize", oversize: false });
    expect(selectOversize(cleared)).toBe(false);
    expect("oversize" in cleared).toBe(false);
    expect(cleared.tree).toBe(s.tree);
  });
});
