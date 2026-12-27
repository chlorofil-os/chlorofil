/**
 * The tile resize controller (spec 05-shell §1.6, plan decisions 211, 214, 222, 229): where a
 * tile shows its resize handle and with which attributes, and the session's limits and commit.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TileSpan } from "@/core";
import { ROOT_ID } from "@/core/model";
import { shellConfigOf } from "@/shell-common/strings";
import { attachTileResize } from "@/shell-common/tileResize";
import { createTileResizeController } from "@/shell-common/tileResizeController";
import { build, card, harness, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

const GRID = { layout: "grid" } as const;
const SPAN = { cols: 1, rows: 2 } as const;

/** A tile resize controller over root > a, with the mount's `keys` option. */
function resizeOf(keys = true) {
  const { store, registry } = harness(build(["a", ROOT_ID]));
  const config = shellConfigOf(undefined, undefined, { resize: { keys } });
  return { store, controller: createTileResizeController({ store, registry, config }) };
}

describe("tile resize keys (spec 05-shell §1.6)", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The spans Shift+`key` commits from `span` on a tile in a grid of two columns. */
  const committed = (key: string, span: TileSpan) => {
    const grid = { clientWidth: 200 };
    vi.stubGlobal("getComputedStyle", () => ({ gridTemplateColumns: "100px 100px" }));
    const handle = new EventTarget() as HTMLElement;
    const commits: TileSpan[] = [];
    attachTileResize(handle, {
      frame: () => ({ closest: () => grid }) as unknown as HTMLElement,
      span: () => span,
      limits: () => ({ min: { cols: 1, rows: 1 }, max: { cols: 4, rows: 4 } }),
      keys: () => true,
      commit: (next) => commits.push(next),
      valueText: () => "",
    });
    handle.dispatchEvent(Object.assign(new Event("keydown"), { key, shiftKey: true }));
    return commits;
  };

  it("stop at the grid's columns, as a drag does", () => {
    expect(committed("ArrowRight", { cols: 1, rows: 1 })).toEqual([{ cols: 2, rows: 1 }]);
    expect(committed("ArrowRight", { cols: 2, rows: 1 })).toEqual([]);
    expect(committed("ArrowDown", { cols: 2, rows: 1 })).toEqual([{ cols: 2, rows: 2 }]);
  });
});

describe("tile resize controller", () => {
  it("gives a tile in a grid a named slider handle, none outside a grid or for no card", () => {
    const { controller, store } = resizeOf();
    const attrs = controller.handle("a", SPAN, GRID);
    expect(attrs?.["role"]).toBe("slider");
    expect(attrs?.["aria-label"]).toBe(`Resize ${card(store.getState(), "a").title}`);
    expect(attrs?.["tabindex"]).toBe("0");
    expect(controller.handle("a", SPAN, undefined)).toBeNull();
    expect(controller.handle("missing", SPAN, GRID)).toBeNull();
    expect(controller.handle("a", SPAN, { layout: "board" })).toBeNull();
  });

  it("keeps the handle out of the tab order without keys", () => {
    const { controller } = resizeOf(false);
    expect(controller.handle("a", SPAN, GRID)).toEqual({ tabindex: "-1", "aria-hidden": "true" });
  });

  it("runs a session within the tile's limits and commits one setTile", async () => {
    const { controller, store } = resizeOf();
    let grid: typeof GRID | undefined = GRID;
    const session = controller.session({
      id: "a",
      frame: () => null,
      span: () => SPAN,
      grid: () => grid,
    });
    expect(session.keys()).toBe(true);
    expect(session.valueText({ cols: 2, rows: 1 })).toBe("2 by 1");
    expect(session.limits().max.cols).toBeGreaterThanOrEqual(2);
    grid = undefined;
    expect(session.limits()).toEqual({ min: SPAN, max: SPAN });
    session.commit({ cols: 2, rows: 1 });
    await flush();
    expect(card(store.getState(), "a").tile).toEqual({ cols: 2, rows: 1 });
  });
});
