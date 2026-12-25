/**
 * Responsive spans (decisions 259–260): `tiles.breakpoints` resolved, a grid width's breakpoint,
 * a layer's span at a breakpoint with the fallback to smaller ones and its base, the per-breakpoint
 * `maxCols`, `canvas` at base, and `workspace.card.setTile { breakpoint }`: an edit lands on one
 * breakpoint, omitted = the shell's active one, resets, refusals, parent storage and round trip.
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import type { JsonObject } from "@/core/jsonSchema";
import { createCommandRegistry } from "@/core/commands";
import { registerCardType, type CardTypeDef } from "@/core/registry";
import { createStore } from "@/core/store";
import { parseRecord, recordsOf } from "@/core/sync/diff";
import {
  gridOptionsProblem,
  parseTileSpan,
  resolveTileSpan,
  spanAtBreakpoint,
  tileBreakpointAt,
  tileConfigOf,
  type TileOptions,
  typeTileProblems,
} from "@/core/tiles";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { parseWorkspace } from "@/core/validate";
import { reducer } from "@/core/workspace";
import { apply, build, card, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

registerCardType({
  type: "panel",
  label: "panel",
  icon: { name: "folder" },
  defaultData: () => ({}),
  isValid: (data: unknown): data is object => typeof data === "object" && data !== null,
  acceptsChildren: "any",
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
  tileSpan: { cols: 1, rows: 2, bp: { lg: { cols: 2, rows: 2 } } },
} satisfies CardTypeDef<object>);

const BP = tileConfigOf({ breakpoints: true, maxCols: 4, scope: { layouts: ["grid", "canvas"] } });

/** A registry over `state` with `tiles` and the shell's active breakpoint `active`. */
function setup(state: ReturnType<typeof build>, tiles: TileOptions, active?: string) {
  const store = createStore(reducer, state);
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, {
    audit,
    tiles,
    ...(active ? { tileBreakpoint: () => active } : {}),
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
  const call = (args: JsonObject) => registry.callToolSync("workspace.card.setTile", args, "ui");
  const check = (args: JsonObject) => {
    const r = registry.checkCall("workspace.card.setTile", args, "ui");
    return r === true ? true : r.code;
  };
  return { store, registry, call, check };
}

const base = () => build(["c", "root", "container"], ["a", "c"], ["p", "c", "panel"]);

describe("tiles.breakpoints (decision 259)", () => {
  it("is none by default, the sm | md | lg set with true, custom maps sorted", () => {
    expect(tileConfigOf().breakpoints).toEqual([]);
    expect(BP.breakpoints).toEqual([
      { name: "sm", min: 600 },
      { name: "md", min: 900 },
      { name: "lg", min: 1200 },
    ]);
    expect(
      tileConfigOf({
        breakpoints: { wide: { min: 800, maxCols: 2 }, narrow: 300, base: 10, Bad: 5, neg: -1 },
      }).breakpoints,
    ).toEqual([
      { name: "narrow", min: 300 },
      { name: "wide", min: 800, maxCols: 2 },
    ]);
  });

  it("puts a grid width at the largest breakpoint it reaches, else base", () => {
    expect(tileBreakpointAt(BP, 599)).toBe("base");
    expect(tileBreakpointAt(BP, 600)).toBe("sm");
    expect(tileBreakpointAt(BP, 1100)).toBe("md");
    expect(tileBreakpointAt(BP, 5000)).toBe("lg");
    expect(tileBreakpointAt(BP, undefined)).toBe("base");
    expect(tileBreakpointAt(tileConfigOf(), 5000)).toBe("base");
  });
});

describe("spans per breakpoint (decision 260)", () => {
  const layer = { cols: 1, rows: 1, bp: { sm: { cols: 2, rows: 1 }, lg: { cols: 3, rows: 2 } } };

  it("reads the breakpoint's entry, else the next smaller one's, else the base", () => {
    expect(spanAtBreakpoint(layer, BP, "base")).toEqual({ cols: 1, rows: 1 });
    expect(spanAtBreakpoint(layer, BP, "sm")).toEqual({ cols: 2, rows: 1 });
    expect(spanAtBreakpoint(layer, BP, "md")).toEqual({ cols: 2, rows: 1 });
    expect(spanAtBreakpoint(layer, BP, "lg")).toEqual({ cols: 3, rows: 2 });
    expect(spanAtBreakpoint(layer, tileConfigOf(), "lg")).toEqual({ cols: 1, rows: 1 });
  });

  it("validates bp in overrides, grid options and type spans", () => {
    expect(parseTileSpan(layer)).toEqual(layer);
    expect(typeof parseTileSpan({ cols: 1, rows: 1, bp: { sm: { cols: 9, rows: 1 } } })).toBe(
      "string",
    );
    expect(typeof parseTileSpan({ cols: 1, rows: 1, bp: { BASE: { cols: 1, rows: 1 } } })).toBe(
      "string",
    );
    expect(gridOptionsProblem({ childSpans: { a: layer } })).toBeUndefined();
    expect(gridOptionsProblem({ childSpans: { a: { cols: 1, rows: 1, bp: 3 } } })).toMatch(
      /childSpans/,
    );
    expect(typeTileProblems({ tileSpan: layer })).toEqual([]);
    expect(typeTileProblems({ tileSpan: { cols: 1, rows: 1, bp: [] } })).toEqual(["tileSpan"]);
  });

  it("resolves the first layer present at the grid's breakpoint; canvas at base", () => {
    const node = { ...card(base(), "a"), tile: layer };
    const grid = (breakpoint: string, layout = "grid") => ({ layout, breakpoint });
    expect(resolveTileSpan(node, undefined, BP, grid("md"))).toEqual({ cols: 2, rows: 1 });
    expect(resolveTileSpan(node, undefined, BP, grid("lg"))).toEqual({ cols: 3, rows: 2 });
    expect(resolveTileSpan(node, undefined, BP, grid("lg", "canvas"))).toEqual({
      cols: 1,
      rows: 1,
    });
    expect(resolveTileSpan(node, undefined, BP, grid("xl"))).toEqual({ cols: 1, rows: 1 });
    const typed = card(base(), "p");
    const def = { tileSpan: { cols: 1, rows: 2, bp: { lg: { cols: 2, rows: 2 } } } };
    expect(resolveTileSpan(typed, def, BP, grid("sm"))).toEqual({ cols: 1, rows: 2 });
    expect(resolveTileSpan(typed, def, BP, grid("lg"))).toEqual({ cols: 2, rows: 2 });
  });

  it("caps spans by the breakpoint's maxCols, falling back to smaller ones", () => {
    const capped = tileConfigOf({ breakpoints: { sm: { min: 600, maxCols: 1 }, md: 900 } });
    const node = { ...card(base(), "a"), tile: { cols: 3, rows: 1 } };
    const at = (breakpoint: string) =>
      resolveTileSpan(node, undefined, capped, { layout: "grid", breakpoint });
    expect(at("base")).toEqual({ cols: 3, rows: 1 });
    expect(at("sm")).toEqual({ cols: 1, rows: 1 });
    expect(at("md")).toEqual({ cols: 1, rows: 1 });
  });
});

describe("workspace.card.setTile { breakpoint } (decision 260)", () => {
  it("lands an edit on the named breakpoint only, keeping the base it had", () => {
    const { store, call } = setup(base(), { breakpoints: true });
    const r = call({ cardId: "a", cols: 3, rows: 1, breakpoint: "lg" });
    expect(r.structuredContent).toEqual({
      id: "a",
      cols: 3,
      rows: 1,
      shape: "rect",
      breakpoint: "lg",
    });
    expect(card(store.getState(), "a").tile).toEqual({
      cols: 1,
      rows: 2,
      bp: { lg: { cols: 3, rows: 1 } },
    });
    call({ cardId: "a", cols: 2, breakpoint: "sm" });
    expect(card(store.getState(), "a").tile).toEqual({
      cols: 1,
      rows: 2,
      bp: { lg: { cols: 3, rows: 1 }, sm: { cols: 2, rows: 2 } },
    });
  });

  it("starts from the type's breakpoint spans, so the others stay", () => {
    const { store, call } = setup(base(), { breakpoints: true });
    call({ cardId: "p", cols: 3, rows: 3, breakpoint: "md" });
    expect(card(store.getState(), "p").tile).toEqual({
      cols: 1,
      rows: 2,
      bp: { lg: { cols: 2, rows: 2 }, md: { cols: 3, rows: 3 } },
    });
  });

  it("takes the shell's active breakpoint when the call names none", () => {
    const { store, call } = setup(base(), { breakpoints: true }, "md");
    expect(call({ cardId: "a", cols: 2, rows: 2 }).structuredContent).toMatchObject({
      breakpoint: "md",
    });
    expect(card(store.getState(), "a").tile?.bp).toEqual({ md: { cols: 2, rows: 2 } });
    const stale = setup(base(), { breakpoints: true }, "huge");
    stale.call({ cardId: "a", cols: 2, rows: 2 });
    expect(card(stale.store.getState(), "a").tile).toEqual({ cols: 2, rows: 2 });
    const none = setup(base(), {}, "md");
    none.call({ cardId: "a", cols: 2, rows: 2 });
    expect(card(none.store.getState(), "a").tile).toEqual({ cols: 2, rows: 2 });
  });

  it("resets one breakpoint at a name, the whole span at base", () => {
    const { store, call } = setup(base(), { breakpoints: true });
    call({ cardId: "a", cols: 3, rows: 1, breakpoint: "lg" });
    call({ cardId: "a", cols: 2, rows: 1, breakpoint: "sm" });
    call({ cardId: "a", breakpoint: "lg" });
    expect(card(store.getState(), "a").tile).toEqual({
      cols: 1,
      rows: 2,
      bp: { sm: { cols: 2, rows: 1 } },
    });
    call({ cardId: "a", breakpoint: "base" });
    expect("tile" in card(store.getState(), "a")).toBe(false);
  });

  it("refuses an unknown breakpoint and a span over the breakpoint's maxCols", () => {
    const tiles = { breakpoints: { sm: { min: 600, maxCols: 1 } } };
    const { check } = setup(base(), tiles);
    expect(check({ cardId: "a", cols: 1, breakpoint: "xl" })).toBe("invalidArguments");
    expect(check({ cardId: "a", cols: 2, breakpoint: "sm" })).toBe("invalidArguments");
    expect(check({ cardId: "a", cols: 2, breakpoint: "base" })).toBe(true);
    expect(check({ cardId: "a", cols: 1, breakpoint: "sm" })).toBe(true);
  });

  it("with storage parent writes the childSpans entry's bp", () => {
    const { store, call } = setup(base(), { breakpoints: true, storage: "parent" });
    call({ cardId: "a", cols: 2, rows: 1, breakpoint: "md" });
    expect(card(store.getState(), "c").data).toEqual({
      layoutOptions: { childSpans: { a: { cols: 1, rows: 2, bp: { md: { cols: 2, rows: 1 } } } } },
    });
    call({ cardId: "a", breakpoint: "md" });
    expect(card(store.getState(), "c").data).toEqual({
      layoutOptions: { childSpans: { a: { cols: 1, rows: 2 } } },
    });
  });

  it("survives load and sync records", () => {
    const tile = { cols: 1, rows: 2, bp: { lg: { cols: 3, rows: 1 } } };
    const state = apply(base(), { type: "setTile", id: "a", tile, stamp: STAMP });
    const loaded = parseWorkspace(JSON.parse(JSON.stringify(state)));
    expect(loaded.ok && card(loaded.state, "a").tile).toEqual(tile);
    const wire = recordsOf(state.tree, new Map()).get("a");
    expect(parseRecord({ ...wire, rev: "1" })).toMatchObject({ tile });
  });
});
