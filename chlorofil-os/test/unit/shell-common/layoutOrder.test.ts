/**
 * The order a layout draws its items in (spec 03-views §3.3, decision 201), the one a Shift-click
 * range follows: a table's header sort counts, group by group; and a table header's sort cycle.
 */
import { describe, expect, it } from "vitest";
import type { LayoutSpec } from "@/core";
import { ROOT_ID, type WorkspaceState } from "@/core/model";
import { layoutOrder, layoutSource, nextTableSort, type TableSort } from "@/shell-common/layouts";
import { DEFAULT_SHELL_STRINGS as S, shellConfigOf } from "@/shell-common/strings";
import { apply, build, registerTestTypes, STAMP } from "../core/fixtures";

registerTestTypes();

const DOCK = shellConfigOf().dock;

const rename = (id: string, title: string) =>
  ({ type: "rename", id, title, stamp: STAMP }) as const;

const state: WorkspaceState = apply(
  build(["x", ROOT_ID], ["n", ROOT_ID, "note"], ["y", ROOT_ID], ["z", ROOT_ID]),
  rename("x", "C"),
  rename("n", "B"),
  rename("y", "A"),
  rename("z", "D"),
);

const order = (spec: LayoutSpec, sort: TableSort | null) =>
  layoutOrder(state, layoutSource(state, ROOT_ID, spec, DOCK), spec, S, sort);

const TABLE: LayoutSpec = { layout: "table", source: "children" };

describe("a sorted or grouped children layout (spec 03-views §3.1)", () => {
  const many = build(...Array.from({ length: 600 }, (_, i) => [`c${String(i)}`, ROOT_ID] as const));
  const shown = (options: LayoutSpec["options"]) =>
    layoutSource(
      many,
      ROOT_ID,
      { layout: "list", source: "children", ...(options && { options }) },
      DOCK,
    );

  it("shows every child, sorted, however many there are", () => {
    const { items, total } = shown({ sort: [{ meta: "title", dir: "desc" }] });
    expect(items).toHaveLength(600);
    expect(total).toBe(600);
  });

  it("groups every child", () => {
    const { groups } = shown({ group: { meta: "type" } });
    expect(groups.flatMap((g) => g.items)).toHaveLength(600);
  });
});

describe("a table's drawn order (decision 201)", () => {
  it("follows the header sort, and the source's order without one", () => {
    expect(order(TABLE, null)).toEqual(["x", "n", "y", "z"]);
    expect(order(TABLE, { key: "0:meta:title", dir: "asc" })).toEqual(["y", "n", "x", "z"]);
    expect(order(TABLE, { key: "0:meta:title", dir: "desc" })).toEqual(["z", "x", "n", "y"]);
    expect(order(TABLE, { key: "gone", dir: "asc" })).toEqual(["x", "n", "y", "z"]);
  });

  it("sorts inside each group", () => {
    const grouped: LayoutSpec = { ...TABLE, options: { group: { meta: "type" } } };
    const sorted = order(grouped, { key: "0:meta:title", dir: "desc" });
    expect(sorted.filter((id) => id !== "n")).toEqual(["z", "x", "y"]);
    expect([0, 3]).toContain(sorted.indexOf("n"));
  });

  it("a header cycles ascending, descending, then none; another starts ascending", () => {
    const asc = nextTableSort(null, "a");
    expect(asc).toEqual({ key: "a", dir: "asc" });
    const desc = nextTableSort(asc, "a");
    expect(desc).toEqual({ key: "a", dir: "desc" });
    expect(nextTableSort(desc, "a")).toBeNull();
    expect(nextTableSort(desc, "b")).toEqual({ key: "b", dir: "asc" });
  });
});
