/**
 * `workspace.card.setTile` with `tiles.storage: "parent"` on a card that carries its own `tile` (an
 * import, a mount that stored on the card before): the card's comes first (decision 211), so a
 * call moves it into the parent's entries (decision 214) and what is asked for shows.
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import { createCommandRegistry } from "@/core/commands";
import type { JsonObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { type CardTypeDef, registerCardType } from "@/core/registry";
import { createStore } from "@/core/store";
import type { TileOverride } from "@/core/tiles";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { reducer } from "@/core/workspace";
import { apply, build, card, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

registerCardType({
  type: "gem",
  label: "Gem",
  icon: { name: "box" },
  defaultData: () => ({}),
  isValid: (data: unknown): data is object => typeof data === "object" && data !== null,
  acceptsChildren: false,
  summarize: () => ({}),
  tileShapes: ["rect", "circle"],
  views: { thumbnail: VIEW, full: VIEW },
} satisfies CardTypeDef<object>);

/** Card `a` of `c` with its own `tile`; `call` runs `setTile` on it, which must succeed. */
function setup(tile: TileOverride) {
  const state = apply(build(["c", ROOT_ID], ["a", "c", "gem"]), {
    type: "setTile",
    id: "a",
    tile,
    stamp: STAMP,
  });
  const store = createStore(reducer, state);
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, {
    audit,
    tiles: { storage: "parent", breakpoints: true },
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
  const call = (args: JsonObject) => {
    const result = registry.callToolSync("workspace.card.setTile", { cardId: "a", ...args }, "ui");
    expect(result.isError).toBeFalsy();
    return result.structuredContent;
  };
  return { registry, call, at: (id: string) => card(store.getState(), id) };
}

describe("a card with its own tile, sizes kept in the parent", () => {
  it("takes the size asked for", () => {
    const { registry, call, at } = setup({ cols: 3, rows: 3 });
    expect(call({ cols: 2, rows: 1 })).toMatchObject({ cols: 2, rows: 1 });
    expect("tile" in at("a")).toBe(false);
    expect(at("c").data).toEqual({ layoutOptions: { childSpans: { a: { cols: 2, rows: 1 } } } });
    registry.callToolSync("workspace.undo", {}, "ui");
    expect(at("a").tile).toEqual({ cols: 3, rows: 3 });
    expect(at("c").data).toEqual({});
  });

  it("resets to the type's size", () => {
    const { call, at } = setup({ cols: 3, rows: 3 });
    expect(call({})).toMatchObject({ cols: 1, rows: 2 });
    expect("tile" in at("a")).toBe(false);
    expect(at("c").data).toEqual({});
  });

  it("keeps what the call does not change: the shape, the other breakpoints", () => {
    const md = { md: { cols: 4, rows: 1 } };
    const { call, at } = setup({ cols: 3, rows: 3, shape: "circle", bp: md });
    expect(call({ cols: 2, rows: 1 })).toMatchObject({ cols: 2, rows: 1, shape: "circle" });
    expect("tile" in at("a")).toBe(false);
    expect(at("c").data).toEqual({
      layoutOptions: {
        childSpans: { a: { cols: 2, rows: 1, bp: md } },
        childShapes: { a: "circle" },
      },
    });
  });

  it("takes a shape, its size kept", () => {
    const { call, at } = setup({ cols: 3, rows: 3 });
    expect(call({ shape: "circle" })).toMatchObject({ cols: 3, rows: 3, shape: "circle" });
    expect("tile" in at("a")).toBe(false);
  });
});
