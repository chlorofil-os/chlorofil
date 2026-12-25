/**
 * `ctx.tile` (decision 215, spec 03-views §1.1) through `contextBuilderFor`: a thumbnail gets the
 * host's tile box frozen, the same `ctx` while every value stays, a new one when any changes; no
 * `tile` without the host hook, when it gives none, or at the other sizes; the shape, safe box and
 * breakpoint (decisions 258, 260) count as values.
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import { createCommandRegistry } from "@/core/commands";
import { type ContextHost, contextBuilderFor } from "@/core/context";
import { createStore } from "@/core/store";
import type { TileBox } from "@/core/view";
import { reducer } from "@/core/workspace";
import { build, registerTestTypes } from "./fixtures";

registerTestTypes();

/** A host for card `a` whose `tile` hook reads `box.current`, and its store. */
function hostOf(box: { current: TileBox | undefined }, hook = true) {
  const store = createStore(reducer, build(["a", "root"]));
  const registry = createCommandRegistry(store, { audit: createAuditLog() });
  const host: ContextHost = {
    store,
    registry,
    mountLayout: () => ({ unmount: () => undefined }),
    mountChildIcons: () => ({ unmount: () => undefined }),
    ...(hook ? { tile: () => box.current } : {}),
  };
  return { host, store };
}

/** The shape fields of a `rect` tile at `base` (decision 258). */
const RECT = {
  shape: "rect",
  safe: { top: 0, right: 0, bottom: 0, left: 0 },
  breakpoint: "base",
} as const;

describe("ctx.tile", () => {
  it("gives a thumbnail the host's box, frozen, and keeps the ctx while it stays", () => {
    const box = {
      current: { cols: 2, rows: 1, width: 542, height: 87, ...RECT } as TileBox | undefined,
    };
    const { host, store } = hostOf(box);
    const builder = contextBuilderFor(host, "a", "thumbnail");
    const first = builder.build(store.getState());
    expect(first?.tile).toEqual({ cols: 2, rows: 1, width: 542, height: 87, ...RECT });
    expect(Object.isFrozen(first?.tile)).toBe(true);
    expect(first?.tile).not.toBe(box.current);
    box.current = { cols: 2, rows: 1, width: 542, height: 87, ...RECT };
    expect(builder.build(store.getState())).toBe(first);
  });

  it("builds a new ctx when the span or the box changes", () => {
    const box = {
      current: { cols: 1, rows: 2, width: 254, height: 245, ...RECT } as TileBox | undefined,
    };
    const { host, store } = hostOf(box);
    const builder = contextBuilderFor(host, "a", "thumbnail");
    const first = builder.build(store.getState());
    box.current = { cols: 1, rows: 3, width: 254, height: 417, ...RECT };
    const taller = builder.build(store.getState());
    expect(taller).not.toBe(first);
    expect(taller?.tile).toEqual({ cols: 1, rows: 3, width: 254, height: 417, ...RECT });
    box.current = { cols: 1, rows: 3, width: 250, height: 417, ...RECT };
    const narrower = builder.build(store.getState());
    expect(narrower).not.toBe(taller);
    expect(narrower?.tile?.width).toBe(250);
  });

  it("drops `tile` when the host gives none, has no hook, or the size is not a thumbnail", () => {
    const box = {
      current: { cols: 1, rows: 2, width: 254, height: 245, ...RECT } as TileBox | undefined,
    };
    const { host, store } = hostOf(box);
    const builder = contextBuilderFor(host, "a", "thumbnail");
    expect(builder.build(store.getState())?.tile).toBeDefined();
    box.current = undefined;
    const none = builder.build(store.getState());
    expect(none && "tile" in none).toBe(false);
    const bare = hostOf(box, false);
    box.current = { cols: 1, rows: 2, width: 254, height: 245, ...RECT };
    const plain = contextBuilderFor(bare.host, "a", "thumbnail").build(bare.store.getState());
    expect(plain && "tile" in plain).toBe(false);
    const full = contextBuilderFor(host, "a", "full").build(store.getState());
    expect(full && "tile" in full).toBe(false);
  });
});

describe("ctx.tile shape fields (decision 258)", () => {
  it("is a new ctx when the shape, the safe box or the breakpoint changes", () => {
    const box: { current: TileBox } = {
      current: { cols: 1, rows: 2, width: 254, height: 245, ...RECT },
    };
    const { host, store } = hostOf(box);
    const builder = contextBuilderFor(host, "a", "thumbnail");
    const first = builder.build(store.getState());
    box.current = {
      ...box.current,
      shape: "circle",
      safe: { top: 50, right: 45, bottom: 50, left: 45 },
    };
    const round = builder.build(store.getState());
    expect(round).not.toBe(first);
    expect(round?.tile).toMatchObject({ shape: "circle", safe: { top: 50, left: 45 } });
    expect(Object.isFrozen(round?.tile?.safe)).toBe(true);
    expect(builder.build(store.getState())).toBe(round);
    box.current = { ...box.current, breakpoint: "md" };
    expect(builder.build(store.getState())?.tile?.breakpoint).toBe("md");
  });
});
