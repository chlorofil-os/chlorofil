/**
 * The `canvas` layout (decisions 254, 255): positions validated in layout specs, auto-placement
 * around stored cells, the extent, the raised `z`, `withChildPosition`, and
 * `workspace.card.setPosition`: stored in the parent's `layoutOptions.positions`, raised on move,
 * idempotent, reset, pruning, audit and undo, export and sync records, and its refusals.
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import type { JsonObject } from "@/core/jsonSchema";
import {
  canvasExtent,
  canvasPlacements,
  canvasPositionsOf,
  raisedZ,
  withChildPosition,
} from "@/core/canvas";
import { createCommandRegistry } from "@/core/commands";
import { exportFile, parseExportFile } from "@/core/exportImport";
import { registerCardType, type CardTypeDef } from "@/core/registry";
import { createStore } from "@/core/store";
import { recordsOf, wireOf } from "@/core/sync/diff";
import { resolveTileSpan, spansHonoured, tileConfigOf } from "@/core/tiles";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { layoutSpecProblem } from "@/core/view";
import { reducer } from "@/core/workspace";
import { apply, build, card, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

registerCardType({
  type: "rigid",
  label: "Rigid",
  icon: { name: "folder" },
  defaultData: () => ({ layout: "canvas" }),
  isValid: (data: unknown): data is object =>
    typeof data === "object" && data !== null && !("layoutOptions" in data),
  acceptsChildren: "any",
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
} satisfies CardTypeDef<object>);

registerCardType({
  type: "wide",
  label: "Wide",
  icon: { name: "folder" },
  defaultData: () => ({}),
  isValid: (data: unknown): data is object => typeof data === "object" && data !== null,
  acceptsChildren: "any",
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
  tileSpan: { cols: 2, rows: 1 },
} satisfies CardTypeDef<object>);

const ONE = { cols: 1, rows: 2 };

/** A registry over `state` with the workspace tools and an audit log. */
function setup(state: ReturnType<typeof build>) {
  const store = createStore(reducer, state);
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, {
    audit,
    now: () => new Date("2026-12-25T08:00:00.000Z"),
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
  return { store, audit, registry };
}

/** The refusal code of `checkCall`, or true. */
function check(registry: ReturnType<typeof setup>["registry"], args: JsonObject) {
  const allowed = registry.checkCall("workspace.card.setPosition", args, "ui");
  return allowed === true ? true : allowed.code;
}

/** Calls `workspace.card.setPosition` and returns its structured result. */
function place(registry: ReturnType<typeof setup>["registry"], args: JsonObject) {
  const result = registry.callToolSync("workspace.card.setPosition", args, "ui");
  expect(result.isError).toBeFalsy();
  return result.structuredContent;
}

/** A canvas `c` under root with children a, b, w (2×1), and a list container `l` with child m. */
const base = () =>
  apply(
    build(
      ["c", "root", "container"],
      ["a", "c"],
      ["b", "c"],
      ["w", "c", "wide"],
      ["l", "root", "container"],
      ["m", "l"],
      ["k", "root", "latch"],
      ["n", "k"],
      ["r", "root", "rigid"],
      ["q", "r"],
    ),
    { type: "setData", id: "c", data: { layout: "canvas" }, stamp: STAMP },
    { type: "setData", id: "k", data: { layout: "canvas" }, stamp: STAMP },
  );

describe("canvas positions (decision 254)", () => {
  it("validates positions in layout specs", () => {
    const spec = (positions: unknown) =>
      layoutSpecProblem({ source: "children", layout: "canvas", options: { positions } });
    expect(spec({ a: { x: 0, y: 3 }, b: { x: 2, y: 1, z: 4 } })).toBeUndefined();
    expect(spec({ a: { x: -1, y: 0 } })).toMatch(/positions/);
    expect(spec({ a: { x: 1000, y: 0 } })).toMatch(/positions/);
    expect(spec({ a: { x: 1.5, y: 0 } })).toMatch(/positions/);
    expect(spec({ a: { x: 1, y: 0, z: -1 } })).toMatch(/positions/);
    expect(spec([])).toMatch(/positions/);
    expect(canvasPositionsOf({ positions: { a: { x: 1, y: 2 }, b: { x: "1", y: 0 } } })).toEqual({
      a: { x: 1, y: 2 },
    });
  });

  it("auto-places in tree order around stored cells, 4 columns wide", () => {
    const placed = canvasPlacements(
      [
        { id: "a", span: ONE },
        { id: "b", span: ONE },
        { id: "c", span: { cols: 2, rows: 1 } },
        { id: "d", span: ONE },
        { id: "e", span: { cols: 6, rows: 1 } },
      ],
      { b: { x: 0, y: 0, z: 3 } },
    );
    expect(placed.map(({ id, x, y, z, stored }) => ({ id, x, y, z, stored }))).toEqual([
      { id: "a", x: 1, y: 0, z: 0, stored: false },
      { id: "b", x: 0, y: 0, z: 3, stored: true },
      { id: "c", x: 2, y: 0, z: 0, stored: false },
      { id: "d", x: 2, y: 1, z: 0, stored: false },
      { id: "e", x: 0, y: 3, z: 0, stored: false },
    ]);
    expect(canvasExtent(placed)).toEqual({ cols: 6, rows: 4 });
    expect(canvasExtent([])).toEqual({ cols: 0, rows: 0 });
  });

  it("lets stored tiles overlap", () => {
    const placed = canvasPlacements(
      [
        { id: "a", span: ONE },
        { id: "b", span: ONE },
      ],
      { a: { x: 1, y: 1 }, b: { x: 1, y: 2, z: 1 } },
    );
    expect(placed.map((p) => [p.x, p.y, p.z])).toEqual([
      [1, 1, 0],
      [1, 2, 1],
    ]);
  });

  it("raises above the other live entries, keeps a tile already on top", () => {
    const live = new Set(["a", "b"]);
    expect(raisedZ({}, "a", live)).toBe(0);
    expect(raisedZ({ b: { x: 0, y: 0, z: 2 } }, "a", live)).toBe(3);
    expect(raisedZ({ a: { x: 0, y: 0, z: 5 }, b: { x: 0, y: 0, z: 2 } }, "a", live)).toBe(5);
    expect(raisedZ({ a: { x: 0, y: 0, z: 2 }, b: { x: 0, y: 0, z: 2 } }, "a", live)).toBe(3);
    expect(raisedZ({ gone: { x: 0, y: 0, z: 9 } }, "a", live)).toBe(0);
  });

  it("withChildPosition sets, removes and prunes entries, dropping empty options", () => {
    const live = new Set(["a", "b"]);
    const set = withChildPosition({ layout: "canvas" }, "a", { x: 2, y: 1, z: 0 }, live);
    expect(set).toEqual({
      layout: "canvas",
      layoutOptions: { positions: { a: { x: 2, y: 1, z: 0 } } },
    });
    const pruned = withChildPosition(
      { layout: "canvas", layoutOptions: { positions: { gone: { x: 0, y: 0 } }, gap: 8 } },
      "b",
      { x: 0, y: 0 },
      live,
    );
    expect(pruned).toEqual({
      layout: "canvas",
      layoutOptions: { gap: 8, positions: { b: { x: 0, y: 0 } } },
    });
    expect(withChildPosition(set, "a", undefined, live)).toEqual({ layout: "canvas" });
  });

  it("honours spans on a canvas whatever the scope; spans off draws 1×2", () => {
    const tiles = tileConfigOf({ scope: { layouts: [] } });
    expect(spansHonoured(tiles, { layout: "canvas" })).toBe(true);
    expect(spansHonoured(tiles, { layout: "canvas", options: { spans: "off" } })).toBe(false);
    const node = card(base(), "a");
    expect(
      resolveTileSpan({ ...node, tile: { cols: 2, rows: 3 } }, undefined, tiles, {
        layout: "canvas",
      }),
    ).toEqual({ cols: 2, rows: 3 });
  });
});

describe("workspace.card.setPosition (decision 255)", () => {
  it("stores the cell in the parent's positions, raised, audited and undoable", () => {
    const { store, audit, registry } = setup(base());
    expect(place(registry, { cardId: "b", x: 3, y: 4 })).toEqual({ id: "b", x: 3, y: 4, z: 0 });
    expect(card(store.getState(), "c").data).toEqual({
      layout: "canvas",
      layoutOptions: { positions: { b: { x: 3, y: 4, z: 0 } } },
    });
    expect(audit.getEntries().at(-1)?.tool).toBe("workspace.card.setPosition");
    expect(place(registry, { cardId: "a", x: 3, y: 4 })).toEqual({ id: "a", x: 3, y: 4, z: 1 });
    registry.callToolSync("workspace.undo", {}, "ui");
    expect(card(store.getState(), "c").data).toEqual({
      layout: "canvas",
      layoutOptions: { positions: { b: { x: 3, y: 4, z: 0 } } },
    });
    expect(
      registry.listTools("assistant").some((t) => t.name === "workspace.card.setPosition"),
    ).toBe(true);
    expect(
      registry.listTools("external").some((t) => t.name === "workspace.card.setPosition"),
    ).toBe(true);
  });

  it("keeps the drawn axis when one is omitted, is idempotent on top, resets with both omitted", () => {
    const { store, audit, registry } = setup(base());
    expect(place(registry, { cardId: "b", y: 5 })).toEqual({ id: "b", x: 1, y: 5, z: 0 });
    const entries = audit.getEntries().length;
    expect(place(registry, { cardId: "b", x: 1, y: 5 })).toEqual({ id: "b", x: 1, y: 5, z: 0 });
    expect(audit.getEntries().length).toBe(entries);
    expect(place(registry, { cardId: "b" })).toEqual({ id: "b", x: 1, y: 0, z: 0 });
    expect(card(store.getState(), "c").data).toEqual({ layout: "canvas" });
  });

  it("raises a tile that is not alone on top, and drops entries of cards moved away", () => {
    const { store, registry } = setup(base());
    place(registry, { cardId: "a", x: 0, y: 0 });
    place(registry, { cardId: "b", x: 0, y: 0 });
    expect(place(registry, { cardId: "a", x: 0, y: 0 })).toEqual({ id: "a", x: 0, y: 0, z: 2 });
    registry.callToolSync("workspace.card.move", { cardId: "b", newParentId: "root" }, "ui");
    place(registry, { cardId: "w", x: 1, y: 3 });
    expect(card(store.getState(), "c").data).toEqual({
      layout: "canvas",
      layoutOptions: { positions: { a: { x: 0, y: 0, z: 2 }, w: { x: 1, y: 3, z: 3 } } },
    });
  });

  it("rides export files and sync records", () => {
    const { store, registry } = setup(base());
    place(registry, { cardId: "a", x: 7, y: 2 });
    const tree = store.getState().tree;
    const stored = { layout: "canvas", layoutOptions: { positions: { a: { x: 7, y: 2, z: 0 } } } };
    const file = parseExportFile(
      JSON.parse(JSON.stringify(exportFile(tree, new Date()))),
      "container",
    );
    expect(file.ok && file.tree.children.find((c) => c.id === "c")?.data).toEqual(stored);
    const wire = recordsOf(tree, new Map()).get("c");
    expect(wire && wireOf(wire)).toMatchObject({ data: stored });
  });

  it("refuses the root, a parent that is not a canvas, locked, unknown and unkeepable data", () => {
    const { registry } = setup(base());
    expect(check(registry, { cardId: "root", x: 1, y: 1 })).toBe("layoutFixed");
    expect(check(registry, { cardId: "m", x: 1, y: 1 })).toBe("layoutFixed");
    expect(check(registry, { cardId: "missing", x: 1 })).toBe("notFound");
    expect(check(registry, { cardId: "a", x: 1000 })).toBe("invalidArguments");
    expect(check(registry, { cardId: "a", x: -1 })).toBe("invalidArguments");
    expect(check(registry, { cardId: "q", x: 1, y: 1 })).toBe("notEditable");
    expect(check(registry, { cardId: "a", x: 1, y: 1 })).toBe(true);
    const shut = apply(base(), {
      type: "setData",
      id: "k",
      data: { layout: "canvas", shut: true },
      stamp: STAMP,
    });
    expect(check(setup(shut).registry, { cardId: "n", x: 1, y: 1 })).toBe("locked");
  });
});
