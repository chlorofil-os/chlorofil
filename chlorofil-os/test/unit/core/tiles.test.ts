/**
 * Tile spans (decisions 211–214): the mount option resolved, the type fields and grid options
 * validated, the resolution order (card → parent `childSpans` → type → 1×2), clamping by the type,
 * container and mount maxima and `allowed`, the column fit per `clamp`, the shorthand
 * `thumbnailSize` mapping, `CardNode.tile` through load, snapshots, sync records and export,
 * `workspace.card.setTile` with both storage modes, its refusals, audit and undo, and the row fit
 * `fitTileRows` (decision 217).
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import type { JsonObject } from "@/core/jsonSchema";
import { snapshotOf } from "@/core/cardInfo";
import { createCommandRegistry } from "@/core/commands";
import { exportFile, parseExportFile } from "@/core/exportImport";
import { registerCardType, type CardTypeDef } from "@/core/registry";
import { createStore } from "@/core/store";
import { flatten, sameFields, unflatten } from "@/core/sync/flatten";
import { parseRecord, recordsOf, wireOf } from "@/core/sync/diff";
import {
  DEFAULT_TILE_PRESETS,
  fitTileColumns,
  fitTileRows,
  gridOptionsProblem,
  resolveTileSpan,
  spansHonoured,
  tileConfigOf,
  type TileOptions,
  tileSizeClass,
  typeTileSpan,
  withChildSpan,
} from "@/core/tiles";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { parseWorkspace } from "@/core/validate";
import { layoutSpecProblem } from "@/core/view";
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

registerCardType(
  tileType("chart", { tileSpan: { cols: 2, rows: 2 }, tileSpans: { min: { cols: 2, rows: 2 } } }),
);
registerCardType(
  tileType("strip", {
    tileSpans: {
      allowed: [
        { cols: 1, rows: 1 },
        { cols: 3, rows: 1 },
      ],
    },
  }),
);
registerCardType(tileType("pinned", { resizable: false }));
registerCardType(tileType("small", { thumbnailSize: "compact" }));
registerCardType(tileType("broad", { thumbnailSize: "wide" }));
registerCardType(
  tileType("strict", {
    isValid: (d: unknown): d is object =>
      typeof d === "object" && d !== null && !("layoutOptions" in d),
  }),
);

const DEFAULTS = tileConfigOf();
const GRID = { layout: "grid" } as const;

/** A registry over `state` with the workspace tools, an audit log and `tiles`. */
function setup(state: ReturnType<typeof build>, tiles?: TileOptions) {
  const store = createStore(reducer, state);
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, {
    audit,
    now: () => new Date("2026-11-06T08:00:00.000Z"),
    ...(tiles ? { tiles } : {}),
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
  const allowed = registry.checkCall("workspace.card.setTile", args, "ui");
  return allowed === true ? true : allowed.code;
}

describe("tileConfigOf (decision 212)", () => {
  it("defaults every key; geometry stays unset", () => {
    expect(DEFAULTS).toEqual({
      maxCols: 3,
      maxRows: 3,
      packing: "ordered",
      fit: "row",
      resize: { handle: true, menu: true, keys: true },
      presets: DEFAULT_TILE_PRESETS,
      scope: { layouts: ["grid"], docked: true },
      clamp: "shrink",
      storage: "card",
      breakpoints: [],
    });
  });

  it("keeps valid values, clamps maxima to 1–6 and drops values of the wrong kind", () => {
    const config = tileConfigOf({
      column: 200,
      row: 100,
      gap: 0,
      maxCols: 9,
      maxRows: 0,
      packing: "dense",
      fit: "none",
      resize: { handle: false },
      presets: [
        { label: "One", cols: 1, rows: 1 },
        { label: "", cols: 1, rows: 1 },
      ],
      scope: { layouts: ["grid", "board"], docked: false },
      clamp: "keep",
      storage: "parent",
    });
    expect(config).toMatchObject({
      column: 200,
      row: 100,
      gap: 0,
      maxCols: 6,
      maxRows: 1,
      packing: "dense",
      fit: "none",
      resize: { handle: false, menu: true, keys: true },
      presets: [{ label: "One", cols: 1, rows: 1 }],
      scope: { layouts: ["grid", "board"], docked: false },
      clamp: "keep",
      storage: "parent",
    });
    const bad = tileConfigOf({
      column: -1,
      packing: "x",
      fit: "all",
      clamp: "y",
    } as unknown as TileOptions);
    expect(bad.column).toBeUndefined();
    expect(bad.packing).toBe("ordered");
    expect(bad.fit).toBe("row");
    expect(bad.clamp).toBe("shrink");
    expect(tileConfigOf({ presets: [] }).presets).toEqual([]);
  });
});

describe("type fields and grid options (decisions 211, 213)", () => {
  it("maps the shorthand thumbnailSize; tileSpan wins", () => {
    expect(typeTileSpan(undefined)).toEqual({ cols: 1, rows: 2 });
    expect(typeTileSpan({ thumbnailSize: "compact" })).toEqual({ cols: 1, rows: 1 });
    expect(typeTileSpan({ thumbnailSize: "regular" })).toEqual({ cols: 1, rows: 2 });
    expect(typeTileSpan({ thumbnailSize: "wide" })).toEqual({ cols: 2, rows: 2 });
    expect(typeTileSpan({ thumbnailSize: "wide", tileSpan: { cols: 1, rows: 3 } })).toEqual({
      cols: 1,
      rows: 3,
    });
  });

  it("refuses an invalid tileSpan, tileSpans or resizable at registration", () => {
    expect(() => registerCardType(tileType("bad1", { tileSpan: { cols: 0, rows: 1 } }))).toThrow(
      /tileSpan/,
    );
    expect(() =>
      registerCardType(tileType("bad2", { tileSpans: { allowed: [{ cols: 7, rows: 1 }] } })),
    ).toThrow(/tileSpans/);
    expect(() =>
      registerCardType(tileType("bad3", { resizable: "no" as unknown as boolean })),
    ).toThrow(/resizable/);
  });

  it("validates the grid's tile options in layout specs", () => {
    expect(
      gridOptionsProblem({ packing: "dense", column: 200, gap: 0, maxCols: 4, spans: "off" }),
    ).toBeUndefined();
    expect(gridOptionsProblem({ packing: "tight" })).toMatch(/packing/);
    expect(gridOptionsProblem({ fit: "row" })).toBeUndefined();
    expect(gridOptionsProblem({ fit: "column" })).toMatch(/fit/);
    expect(gridOptionsProblem({ row: 0 })).toMatch(/row/);
    expect(gridOptionsProblem({ gap: -1 })).toMatch(/gap/);
    expect(gridOptionsProblem({ maxRows: 7 })).toMatch(/maxRows/);
    expect(gridOptionsProblem({ spans: "maybe" })).toMatch(/spans/);
    expect(gridOptionsProblem({ childSpans: { a: { cols: 1, rows: 9 } } })).toMatch(/childSpans/);
    expect(
      layoutSpecProblem({
        source: "children",
        layout: "grid",
        options: { childSpans: { a: { cols: 2, rows: 1 } } },
      }),
    ).toBeUndefined();
    expect(
      layoutSpecProblem({ source: "children", layout: "grid", options: { maxCols: 0 } }),
    ).toMatch(/maxCols/);
  });
});

describe("resolveTileSpan (decision 211)", () => {
  const state = build(["c", "root", "container"], ["x", "c", "chart"], ["p", "c"]);
  const node = card(state, "p");

  it("resolves card override → parent childSpans → type → 1×2", () => {
    const options = { childSpans: { p: { cols: 2, rows: 1 } } };
    expect(resolveTileSpan(node, undefined, DEFAULTS, GRID)).toEqual({ cols: 1, rows: 2 });
    expect(resolveTileSpan(node, { tileSpan: { cols: 1, rows: 3 } }, DEFAULTS, GRID)).toEqual({
      cols: 1,
      rows: 3,
    });
    expect(resolveTileSpan(node, undefined, DEFAULTS, { layout: "grid", options })).toEqual({
      cols: 2,
      rows: 1,
    });
    const own = { ...node, tile: { cols: 3, rows: 3 } };
    expect(resolveTileSpan(own, undefined, DEFAULTS, { layout: "grid", options })).toEqual({
      cols: 3,
      rows: 3,
    });
  });

  it("clamps by the type, the container and the mount", () => {
    const big = { ...node, tile: { cols: 6, rows: 6 } };
    expect(resolveTileSpan(big, undefined, DEFAULTS, GRID)).toEqual({ cols: 3, rows: 3 });
    expect(resolveTileSpan(big, undefined, tileConfigOf({ maxCols: 5 }), GRID)).toEqual({
      cols: 5,
      rows: 3,
    });
    const container = { layout: "grid", options: { maxCols: 2, maxRows: 1 } };
    expect(resolveTileSpan(big, undefined, DEFAULTS, container)).toEqual({ cols: 2, rows: 1 });
    const limited = { tileSpans: { max: { cols: 1, rows: 2 } } };
    expect(resolveTileSpan(big, limited, DEFAULTS, GRID)).toEqual({ cols: 1, rows: 2 });
    const small = { ...node, tile: { cols: 1, rows: 1 } };
    expect(
      resolveTileSpan(small, { tileSpans: { min: { cols: 2, rows: 2 } } }, DEFAULTS, GRID),
    ).toEqual({
      cols: 2,
      rows: 2,
    });
  });

  it("snaps to the nearest allowed span", () => {
    const strip = {
      tileSpans: {
        allowed: [
          { cols: 1, rows: 1 },
          { cols: 3, rows: 1 },
        ],
      },
    };
    expect(resolveTileSpan(node, strip, DEFAULTS, GRID)).toEqual({ cols: 1, rows: 1 });
    expect(resolveTileSpan({ ...node, tile: { cols: 3, rows: 2 } }, strip, DEFAULTS, GRID)).toEqual(
      {
        cols: 3,
        rows: 1,
      },
    );
  });

  it("ignores spans outside scope, with spans off, and docked without scope.docked", () => {
    const own = { ...node, tile: { cols: 2, rows: 3 } };
    expect(resolveTileSpan(own, undefined, DEFAULTS, { layout: "board" })).toEqual({
      cols: 1,
      rows: 2,
    });
    expect(
      resolveTileSpan(own, undefined, DEFAULTS, { layout: "grid", options: { spans: "off" } }),
    ).toEqual({
      cols: 1,
      rows: 2,
    });
    const noDock = tileConfigOf({ scope: { docked: false } });
    expect(spansHonoured(noDock, { layout: "grid", docked: true })).toBe(false);
    expect(resolveTileSpan(own, undefined, DEFAULTS, { layout: "grid", docked: true })).toEqual({
      cols: 2,
      rows: 3,
    });
    const board = tileConfigOf({ scope: { layouts: ["board"] } });
    expect(resolveTileSpan(own, undefined, board, { layout: "board" })).toEqual({
      cols: 2,
      rows: 3,
    });
  });

  it("fits the columns with clamp shrink, keeps them with keep", () => {
    const own = { ...node, tile: { cols: 3, rows: 1 } };
    expect(resolveTileSpan(own, undefined, DEFAULTS, GRID, 2)).toEqual({ cols: 2, rows: 1 });
    expect(resolveTileSpan(own, undefined, tileConfigOf({ clamp: "keep" }), GRID, 2)).toEqual({
      cols: 3,
      rows: 1,
    });
    expect(fitTileColumns({ cols: 2, rows: 2 }, 0, "shrink")).toEqual({ cols: 1, rows: 2 });
    expect(fitTileColumns({ cols: 2, rows: 2 }, undefined, "shrink")).toEqual({ cols: 2, rows: 2 });
  });

  it("gives the body's size class", () => {
    expect(tileSizeClass({ cols: 3, rows: 1 })).toBe("compact");
    expect(tileSizeClass({ cols: 1, rows: 3 })).toBe("regular");
    expect(tileSizeClass({ cols: 2, rows: 2 })).toBe("wide");
  });
});

describe("CardNode.tile through storage and sync (decision 214)", () => {
  const state = apply(build(["a", "root"]), {
    type: "setTile",
    id: "a",
    tile: { cols: 2, rows: 3 },
    stamp: STAMP,
  });

  it("is set and removed by the reducer, stamped, refused in a bad shape", () => {
    expect(card(state, "a").tile).toEqual({ cols: 2, rows: 3 });
    expect(card(state, "a").updatedAt).toBe(STAMP.at);
    const reset = apply(state, { type: "setTile", id: "a", tile: undefined, stamp: STAMP });
    expect("tile" in card(reset, "a")).toBe(false);
    const bad = apply(state, {
      type: "setTile",
      id: "a",
      tile: { cols: 9, rows: 1 },
      stamp: STAMP,
    });
    expect(bad).toBe(state);
  });

  it("loads, rides snapshots, records and export files", () => {
    const loaded = parseWorkspace(JSON.parse(JSON.stringify(state)));
    expect(loaded.ok && card(loaded.state, "a").tile).toEqual({ cols: 2, rows: 3 });
    const broken = JSON.parse(JSON.stringify(state)) as {
      tree: { children: { tile?: unknown }[] };
    };
    const first = broken.tree.children[0];
    if (first) first.tile = { cols: 0, rows: 1 };
    expect(parseWorkspace(broken)).toMatchObject({ ok: false });
    expect(snapshotOf(state.tree, "a")?.tile).toEqual({ cols: 2, rows: 3 });
    const flat = flatten(state.tree);
    expect(flat.get("a")?.tile).toEqual({ cols: 2, rows: 3 });
    const plain = flatten(build(["a", "root"]).tree).get("a");
    const tiled = flat.get("a");
    expect(plain && tiled && sameFields({ ...plain, ...stampsOf(tiled) }, tiled)).toBe(false);
    expect(unflatten(flat.values())?.children[0]?.tile).toEqual({ cols: 2, rows: 3 });
    const records = recordsOf(state.tree, new Map());
    const wire = records.get("a");
    expect(wire && wireOf(wire)).toMatchObject({ tile: { cols: 2, rows: 3 } });
    expect(parseRecord({ ...wire, rev: "1" })).toMatchObject({ tile: { cols: 2, rows: 3 } });
    expect(parseRecord({ ...wire, rev: "1", tile: { cols: 1 } })).toBeNull();
    const file = parseExportFile(
      JSON.parse(JSON.stringify(exportFile(state.tree, new Date()))),
      "container",
    );
    expect(file.ok && file.tree.children[0]?.tile).toEqual({ cols: 2, rows: 3 });
  });
});

/** `record`'s meta stamps. */
function stampsOf(record: {
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}) {
  const { createdAt, createdBy, updatedAt, updatedBy } = record;
  return { createdAt, createdBy, updatedAt, updatedBy };
}

describe("workspace.card.setTile (decision 214)", () => {
  const base = () =>
    build(
      ["c", "root", "container"],
      ["a", "c"],
      ["x", "c", "chart"],
      ["s", "c", "strip"],
      ["n", "c", "pinned"],
      ["k", "c", "strict"],
      ["z", "k"],
      ["l", "root", "latch"],
      ["m", "l"],
    );

  it("stores the span on the card, audited and undoable, assistant-visible", () => {
    const { store, audit, registry } = setup(base());
    const result = registry.callToolSync(
      "workspace.card.setTile",
      { cardId: "a", cols: 2, rows: 3 },
      "ui",
    );
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      id: "a",
      cols: 2,
      rows: 3,
      shape: "rect",
      breakpoint: "base",
    });
    expect(card(store.getState(), "a").tile).toEqual({ cols: 2, rows: 3 });
    expect(audit.getEntries().at(-1)?.tool).toBe("workspace.card.setTile");
    registry.callToolSync("workspace.undo", {}, "ui");
    expect("tile" in card(store.getState(), "a")).toBe(false);
    expect(registry.listTools("assistant").some((t) => t.name === "workspace.card.setTile")).toBe(
      true,
    );
  });

  it("keeps the other axis when one is omitted, resets with both omitted, and is idempotent", () => {
    const { store, audit, registry } = setup(base());
    registry.callToolSync("workspace.card.setTile", { cardId: "a", cols: 2 }, "ui");
    expect(card(store.getState(), "a").tile).toEqual({ cols: 2, rows: 2 });
    const entries = audit.getEntries().length;
    registry.callToolSync("workspace.card.setTile", { cardId: "a", cols: 2, rows: 2 }, "ui");
    expect(audit.getEntries().length).toBe(entries);
    const reset = registry.callToolSync("workspace.card.setTile", { cardId: "a" }, "ui");
    expect(reset.structuredContent).toEqual({
      id: "a",
      cols: 1,
      rows: 2,
      shape: "rect",
      breakpoint: "base",
    });
    expect("tile" in card(store.getState(), "a")).toBe(false);
  });

  it("refuses out of range, not allowed, not resizable, locked, the root, spans off and out of scope", () => {
    const { registry } = setup(base());
    expect(check(registry, { cardId: "a", cols: 4 })).toBe("invalidArguments");
    expect(check(registry, { cardId: "a", cols: 7 })).toBe("invalidArguments");
    expect(check(registry, { cardId: "x", cols: 1, rows: 1 })).toBe("invalidArguments");
    expect(check(registry, { cardId: "s", cols: 2, rows: 1 })).toBe("invalidArguments");
    expect(check(registry, { cardId: "s", cols: 3, rows: 1 })).toBe(true);
    expect(check(registry, { cardId: "n", cols: 2 })).toBe("notResizable");
    expect(check(registry, { cardId: "root", cols: 2 })).toBe("notResizable");
    expect(check(registry, { cardId: "missing", cols: 2 })).toBe("notFound");
    const shut = apply(base(), { type: "setData", id: "l", data: { shut: true }, stamp: STAMP });
    expect(check(setup(shut).registry, { cardId: "l", cols: 2 })).toBe("locked");
    const off = apply(base(), {
      type: "setData",
      id: "c",
      data: { layoutOptions: { spans: "off" } },
      stamp: STAMP,
    });
    expect(check(setup(off).registry, { cardId: "a", cols: 2 })).toBe("layoutFixed");
    const list = apply(base(), {
      type: "setData",
      id: "c",
      data: { layout: "list" },
      stamp: STAMP,
    });
    expect(check(setup(list).registry, { cardId: "a", cols: 2 })).toBe("layoutFixed");
    expect(check(setup(base(), { maxCols: 4 }).registry, { cardId: "a", cols: 4 })).toBe(true);
    const capped = apply(base(), {
      type: "setData",
      id: "c",
      data: { layoutOptions: { maxRows: 1 } },
      stamp: STAMP,
    });
    expect(check(setup(capped).registry, { cardId: "a", rows: 2, cols: 1 })).toBe(
      "invalidArguments",
    );
  });

  it("with storage parent writes the parent's childSpans and undoes it", () => {
    const { store, registry } = setup(base(), { storage: "parent" });
    registry.callToolSync("workspace.card.setTile", { cardId: "a", cols: 3, rows: 1 }, "ui");
    expect(card(store.getState(), "c").data).toEqual({
      layoutOptions: { childSpans: { a: { cols: 3, rows: 1 } } },
    });
    expect("tile" in card(store.getState(), "a")).toBe(false);
    registry.callToolSync("workspace.card.setTile", { cardId: "a" }, "ui");
    expect(card(store.getState(), "c").data).toEqual({});
    registry.callToolSync("workspace.undo", {}, "ui");
    expect(card(store.getState(), "c").data).toEqual({
      layoutOptions: { childSpans: { a: { cols: 3, rows: 1 } } },
    });
    expect(check(registry, { cardId: "z", cols: 2 })).toBe("notEditable");
  });

  it("withChildSpan sets and removes entries, dropping empty options", () => {
    const set = withChildSpan({ layout: "grid" }, "a", { cols: 2, rows: 1 });
    expect(set).toEqual({
      layout: "grid",
      layoutOptions: { childSpans: { a: { cols: 2, rows: 1 } } },
    });
    expect(withChildSpan(set, "a", undefined)).toEqual({ layout: "grid" });
  });
});

describe("fitTileRows (decision 217)", () => {
  const span = (cols: number, rows: number) => ({ cols, rows });

  it("narrows a tile to the band's free columns instead of wrapping", () => {
    expect(fitTileRows([span(1, 1), span(1, 6), span(6, 1)], 6)).toEqual([
      span(1, 1),
      span(1, 1),
      span(4, 1),
    ]);
    expect(fitTileRows([span(1, 2), span(1, 2), span(4, 2), span(1, 2), span(1, 2)], 5)).toEqual([
      span(1, 2),
      span(1, 2),
      span(3, 2),
      span(1, 2),
      span(1, 2),
    ]);
  });

  it("starts a band once the one before is full, at its first tile's height", () => {
    expect(fitTileRows([span(2, 3), span(1, 1), span(3, 1), span(2, 2)], 3)).toEqual([
      span(2, 3),
      span(1, 3),
      span(3, 1),
      span(2, 2),
    ]);
  });

  it("holds a first tile to the grid's width and keeps unchanged spans", () => {
    const spans = [span(1, 2), span(2, 2)];
    const fitted = fitTileRows(spans, 3);
    expect(fitted[0]).toBe(spans[0]);
    expect(fitted[1]).toBe(spans[1]);
    expect(fitTileRows([span(4, 1)], 2)).toEqual([span(2, 1)]);
  });

  it("leaves the spans as they are while the columns are unknown", () => {
    const spans = [span(1, 1), span(6, 1)];
    expect(fitTileRows(spans, undefined)).toBe(spans);
  });
});
