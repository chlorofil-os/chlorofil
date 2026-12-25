/**
 * Tile shapes (decisions 257–258): the type fields checked, stored overrides parsed, the shape
 * resolved through its layers (card → parent `childShapes` → type → rect) within the type's
 * `tileShapes`, the safe box per shape, and `workspace.card.setTile { shape }` in both storage
 * modes with its refusals, undo and round trip.
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import type { JsonObject } from "@/core/jsonSchema";
import { createCommandRegistry } from "@/core/commands";
import { registerCardType, type CardTypeDef } from "@/core/registry";
import { createStore } from "@/core/store";
import { parseRecord, recordsOf, wireOf } from "@/core/sync/diff";
import {
  gridOptionsProblem,
  isTileShape,
  parseTileSpan,
  resolveTileShape,
  tileConfigOf,
  type TileOptions,
  tileSafeInsets,
  tileShapesOf,
  typeTileProblems,
  typeTileShape,
  withChildShape,
} from "@/core/tiles";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { parseWorkspace } from "@/core/validate";
import { reducer } from "@/core/workspace";
import { apply, build, card, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

/** A container-like type of `{ layout?, layoutOptions? }` data with `fields` on top. */
function tileType(type: string, fields: Partial<CardTypeDef<object>> = {}): CardTypeDef<object> {
  return {
    type,
    label: type,
    icon: { name: "folder" },
    defaultData: () => ({}),
    isValid: (data: unknown): data is object => typeof data === "object" && data !== null,
    acceptsChildren: "any",
    summarize: () => ({}),
    views: { thumbnail: VIEW, full: VIEW },
    ...fields,
  };
}

registerCardType(tileType("badge", { tileShapes: ["circle", "rect", "hexagon"] }));
registerCardType(tileType("chip", { tileShape: "pill" }));

const DEFAULTS = tileConfigOf();
const GRID = { layout: "grid" } as const;

/** A registry over `state` with the workspace tools and `tiles`. */
function setup(state: ReturnType<typeof build>, tiles?: TileOptions) {
  const store = createStore(reducer, state);
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, { audit, ...(tiles ? { tiles } : {}) });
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
  const call = (args: JsonObject) => registry.callToolSync("workspace.card.setTile", args, "ui");
  return { store, registry, call };
}

/** A container `c` with a `badge` child `b`, a `chip` child `p` and a plain child `a`. */
const base = () =>
  build(["c", "root", "container"], ["b", "c", "badge"], ["p", "c", "chip"], ["a", "c"]);

describe("shape fields and stored shapes (decision 257)", () => {
  it("checks tileShape and tileShapes at registration", () => {
    expect(typeTileProblems({ tileShape: "circle" })).toEqual([]);
    expect(typeTileProblems({ tileShape: "star" })).toEqual(["tileShape"]);
    expect(typeTileProblems({ tileShapes: [] })).toEqual(["tileShapes"]);
    expect(typeTileProblems({ tileShapes: ["rect", "rect"] })).toEqual(["tileShapes"]);
    expect(typeTileProblems({ tileShape: "pill", tileShapes: ["rect"] })).toEqual(["tileShapes"]);
    expect(typeTileProblems({ tileShape: "pill", tileShapes: ["rect", "pill"] })).toEqual([]);
    expect(isTileShape("hexagon")).toBe(true);
    expect(isTileShape("oval")).toBe(false);
  });

  it("defaults the type's shape to its first tileShapes, else rect", () => {
    expect(typeTileShape(undefined)).toBe("rect");
    expect(typeTileShape({ tileShapes: ["circle", "rect"] })).toBe("circle");
    expect(tileShapesOf({ tileShape: "pill" })).toEqual(["pill"]);
    expect(tileShapesOf(undefined)).toEqual(["rect"]);
  });

  it("parses a stored shape and refuses a bad one", () => {
    expect(parseTileSpan({ cols: 1, rows: 2, shape: "circle", extra: 1 })).toEqual({
      cols: 1,
      rows: 2,
      shape: "circle",
    });
    expect(typeof parseTileSpan({ cols: 1, rows: 2, shape: "star" })).toBe("string");
    expect(gridOptionsProblem({ childShapes: { a: "pill" } })).toBeUndefined();
    expect(gridOptionsProblem({ childShapes: { a: "oval" } })).toMatch(/childShapes/);
  });

  it("withChildShape sets and removes entries, dropping empty options", () => {
    const set = withChildShape({ layout: "grid" }, "a", "hexagon");
    expect(set).toEqual({ layout: "grid", layoutOptions: { childShapes: { a: "hexagon" } } });
    expect(withChildShape(set, "a", undefined)).toEqual({ layout: "grid" });
  });
});

describe("resolveTileShape (decision 257)", () => {
  const badge = { tileShapes: ["circle", "rect", "hexagon"] } as const;
  const node = card(base(), "b");

  it("reads card → childShapes → type → rect, within the type's shapes", () => {
    expect(resolveTileShape(node, badge, DEFAULTS, GRID)).toBe("circle");
    const options = { childShapes: { b: "hexagon" as const } };
    expect(resolveTileShape(node, badge, DEFAULTS, { layout: "grid", options })).toBe("hexagon");
    const own = { ...node, tile: { cols: 1, rows: 2, shape: "rect" as const } };
    expect(resolveTileShape(own, badge, DEFAULTS, { layout: "grid", options })).toBe("rect");
    const odd = { ...node, tile: { cols: 1, rows: 2, shape: "pill" as const } };
    expect(resolveTileShape(odd, badge, DEFAULTS, GRID)).toBe("circle");
    expect(resolveTileShape(node, undefined, DEFAULTS, GRID)).toBe("rect");
  });

  it("is rect where the grid does not honour spans", () => {
    expect(
      resolveTileShape(node, badge, DEFAULTS, { layout: "grid", options: { spans: "off" } }),
    ).toBe("rect");
    expect(resolveTileShape(node, badge, DEFAULTS, { layout: "list" })).toBe("rect");
  });
});

describe("tileSafeInsets (decision 258)", () => {
  it("insets each shape to its largest centred box", () => {
    expect(tileSafeInsets("rect", 288, 320)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(tileSafeInsets("circle", 288, 320)).toEqual({
      top: 50,
      right: 45,
      bottom: 50,
      left: 45,
    });
    expect(tileSafeInsets("pill", 600, 148)).toEqual({ top: 24, right: 24, bottom: 24, left: 24 });
    expect(tileSafeInsets("hexagon", 288, 320)).toEqual({
      top: 3,
      right: 74,
      bottom: 3,
      left: 74,
    });
  });
});

describe("workspace.card.setTile { shape } (decision 257)", () => {
  it("stores the shape on the card with the span it had, undoable, in the result", () => {
    const { store, registry, call } = setup(base());
    const r = call({ cardId: "b", shape: "hexagon" });
    expect(r.structuredContent).toEqual({
      id: "b",
      cols: 1,
      rows: 2,
      shape: "hexagon",
      breakpoint: "base",
    });
    expect(card(store.getState(), "b").tile).toEqual({ cols: 1, rows: 2, shape: "hexagon" });
    registry.callToolSync("workspace.undo", {}, "ui");
    expect("tile" in card(store.getState(), "b")).toBe(false);
  });

  it("drops a shape equal to the layer below, and the override with it", () => {
    const { store, call } = setup(base());
    call({ cardId: "b", shape: "rect" });
    expect(card(store.getState(), "b").tile).toEqual({ cols: 1, rows: 2, shape: "rect" });
    call({ cardId: "b", shape: "circle" });
    expect("tile" in card(store.getState(), "b")).toBe(false);
    call({ cardId: "b", cols: 2, rows: 2, shape: "hexagon" });
    call({ cardId: "b", shape: "circle" });
    expect(card(store.getState(), "b").tile).toEqual({ cols: 2, rows: 2 });
  });

  it("keeps the shape through a span reset", () => {
    const { store, call } = setup(base());
    call({ cardId: "b", cols: 2, rows: 2, shape: "hexagon" });
    call({ cardId: "b" });
    expect(card(store.getState(), "b").tile).toEqual({ cols: 1, rows: 2, shape: "hexagon" });
  });

  it("refuses a shape the type does not allow", () => {
    const { registry } = setup(base());
    const check = (args: JsonObject) => {
      const r = registry.checkCall("workspace.card.setTile", args, "ui");
      return r === true ? true : r.code;
    };
    expect(check({ cardId: "b", shape: "pill" })).toBe("invalidArguments");
    expect(check({ cardId: "a", shape: "circle" })).toBe("invalidArguments");
    expect(check({ cardId: "p", shape: "pill" })).toBe(true);
    expect(check({ cardId: "b", shape: "oval" })).toBe("invalidArguments");
  });

  it("with storage parent writes the parent's childShapes", () => {
    const { store, call } = setup(base(), { storage: "parent" });
    call({ cardId: "b", shape: "hexagon" });
    expect(card(store.getState(), "c").data).toEqual({
      layoutOptions: { childShapes: { b: "hexagon" } },
    });
    expect("tile" in card(store.getState(), "b")).toBe(false);
    call({ cardId: "b", shape: "circle" });
    expect(card(store.getState(), "c").data).toEqual({});
  });

  it("survives load and sync records", () => {
    const state = apply(base(), {
      type: "setTile",
      id: "b",
      tile: { cols: 1, rows: 2, shape: "circle" },
      stamp: STAMP,
    });
    const loaded = parseWorkspace(JSON.parse(JSON.stringify(state)));
    expect(loaded.ok && card(loaded.state, "b").tile).toEqual({
      cols: 1,
      rows: 2,
      shape: "circle",
    });
    const wire = recordsOf(state.tree, new Map()).get("b");
    expect(wire && wireOf(wire)).toMatchObject({ tile: { shape: "circle" } });
    expect(parseRecord({ ...wire, rev: "1" })).toMatchObject({ tile: { shape: "circle" } });
    expect(parseRecord({ ...wire, rev: "1", tile: { cols: 1, rows: 2, shape: "x" } })).toBeNull();
  });
});
