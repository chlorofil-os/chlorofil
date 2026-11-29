/**
 * The stage's controller (spec 05-shell §2.1, §2.10, 02-card-types §1 "Motion", plan decisions
 * 222, 229): the snapshot of focus, card left and zoom; Open, Zoom out and Navigate as a zoom
 * around the tool call; where `settle` sends keyboard focus; the reveal of a leaf.
 */
import { describe, expect, it, vi } from "vitest";
import { ROOT_ID } from "@/core/model";

import {
  createStageController,
  type StageChange,
  type StageFocus,
  type StagePage,
  stageZoom,
} from "@/shell-common/stageController";
import type { zoomTransition } from "@/shell-common/zoomTransition";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

type ZoomEnds = Parameters<typeof zoomTransition>[1];

/**
 * A stage controller over root > a > b > c with a page that shows no elements and records what
 * it is asked, and a transition that runs its update at once and keeps the ends it was given.
 */
function stageOf(page: Partial<StagePage> = {}) {
  const { store, registry } = harness(build(["a", ROOT_ID], ["b", "a"], ["c", "b"]));
  const tiles: string[] = [];
  const applied: StageChange[] = [];
  const zooms: ZoomEnds[] = [];
  const stageEnd = () => null;
  const stage = createStageController(
    { store, registry },
    {
      page: {
        stage: stageEnd,
        tile: (id) => {
          tiles.push(id);
          return null;
        },
        apply: (change, how) => {
          applied.push(how);
          return change();
        },
        ...page,
      },
      transition: (update, ends) => {
        zooms.push(ends);
        void update();
        return true;
      },
    },
  );
  const focusId = () => store.getState().ui.focusId;
  return { store, registry, stage, tiles, applied, zooms, stageEnd, focusId };
}

/** The moves a shell is asked for, in order. */
function recorder(): { moves: string[]; focus: StageFocus; current: (() => boolean)[] } {
  const moves: string[] = [];
  const current: (() => boolean)[] = [];
  return {
    moves,
    current,
    focus: {
      toTop: () => moves.push("top"),
      toHeading: () => moves.push("heading"),
      toTile: (target, isCurrent) => {
        current.push(isCurrent);
        moves.push(`tile ${target.left} in ${target.thumbnail}`);
      },
    },
  };
}

describe("stage controller: snapshot", () => {
  it("shows the focused card with no card left, the same object while nothing changes", () => {
    const { stage } = stageOf();
    expect(stage.snapshot()).toEqual({ focusId: ROOT_ID, left: ROOT_ID, zoom: null });
    expect(stage.snapshot()).toBe(stage.snapshot());
  });

  it("follows the focus with the card left and the zoom's direction while started", async () => {
    const { stage } = stageOf();
    const listener = vi.fn();
    stage.subscribe(listener);
    const stop = stage.start();
    stage.navigate("a");
    await flush();
    expect(stage.snapshot()).toEqual({ focusId: "a", left: ROOT_ID, zoom: "in" });
    stage.zoomOut();
    await flush();
    expect(stage.snapshot()).toEqual({ focusId: ROOT_ID, left: "a", zoom: "out" });
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    stage.navigate("b");
    await flush();
    expect(stage.snapshot().focusId).toBe(ROOT_ID);
    stage.start();
    expect(stage.snapshot()).toEqual({ focusId: "b", left: ROOT_ID, zoom: "in" });
  });

  it("names the zoom of a focus change: out to an ancestor, in otherwise, none unchanged", () => {
    const { store } = stageOf();
    const { tree } = store.getState();
    expect(stageZoom(tree, ROOT_ID, "b")).toBe("out");
    expect(stageZoom(tree, "b", ROOT_ID)).toBe("in");
    expect(stageZoom(tree, "a", "a")).toBeNull();
  });
});

describe("stage controller: zooms", () => {
  it("opens a card as a zoom from its tile to the stage, by the controller's own call", async () => {
    const { stage, tiles, applied, zooms, stageEnd, focusId } = stageOf();
    stage.open("a");
    await flush();
    expect(focusId()).toBe("a");
    expect(applied).toEqual([{ own: true }]);
    expect(zooms).toHaveLength(1);
    expect(zooms[0]?.to).toBe(stageEnd);
    expect(zooms[0]?.from()).toBeNull();
    expect(tiles).toEqual(["a"]);
    expect(zooms[0]?.scope).toBeUndefined();
  });

  it("opens nothing for a card that is not in the tree", () => {
    const { stage, zooms, applied } = stageOf();
    stage.open("missing");
    expect(zooms).toEqual([]);
    expect(applied).toEqual([]);
  });

  it("zooms out from the stage to the tile of the card left", async () => {
    const { stage, tiles, applied, zooms, stageEnd, focusId } = stageOf();
    stage.navigate("b");
    await flush();
    tiles.length = 0;
    stage.zoomOut();
    await flush();
    expect(focusId()).toBe("a");
    const zoom = zooms[1];
    expect(zoom?.from).toBe(stageEnd);
    expect(zoom?.to()).toBeNull();
    expect(tiles).toEqual(["b"]);
    expect(applied[1]?.own).toBe(true);
    expect(applied[1]?.landed).toBe(zoom?.to);
  });

  it("navigates to a descendant from its tile, to an ancestor onto the tile on the path", async () => {
    const { stage, tiles, zooms, stageEnd, focusId } = stageOf();
    stage.navigate("c");
    await flush();
    expect(focusId()).toBe("c");
    expect(zooms[0]?.to).toBe(stageEnd);
    zooms[0]?.from();
    expect(tiles).toEqual(["c"]);
    tiles.length = 0;
    stage.navigate("a");
    await flush();
    expect(focusId()).toBe("a");
    expect(zooms[1]?.from).toBe(stageEnd);
    zooms[1]?.to();
    expect(tiles).toEqual(["b"]);
  });

  it("runs a caller's change as the zoom's change instead of the tool call", async () => {
    const { stage, applied, zooms, focusId } = stageOf();
    const change = vi.fn(() => Promise.resolve());
    stage.navigate("a", change);
    await flush();
    expect(change).toHaveBeenCalledTimes(1);
    expect(focusId()).toBe(ROOT_ID);
    expect(zooms).toHaveLength(1);
    expect(applied[0]?.own).toBe(false);
  });

  it("applies a change that moves no focus without a zoom", async () => {
    const { stage, applied, zooms } = stageOf();
    stage.navigate(ROOT_ID);
    await flush();
    expect(zooms).toEqual([]);
    expect(applied).toEqual([{ own: true }]);
  });

  it("scopes a zoom to the page's scope, stale once the focus has moved", async () => {
    const scope = () => null;
    const { stage, zooms, registry } = stageOf({ scope });
    stage.open("a");
    const zoom = zooms[0];
    expect(zoom?.scope).toBe(scope);
    await flush();
    stage.zoomOut();
    const second = zooms[1];
    expect(second?.stale?.()).toBe(true);
    await registry.callTool("workspace.nav.focus", { cardId: "a" }, "ui");
    expect(second?.stale?.()).toBe(false);
  });
});

describe("stage controller: focus after a zoom", () => {
  it("moves nothing until the focus changes", () => {
    const { stage } = stageOf();
    const { moves, focus } = recorder();
    stage.start();
    stage.settle(focus);
    expect(moves).toEqual([]);
  });

  it("goes to the heading after a zoom in, once per focus change", async () => {
    const { stage } = stageOf();
    const { moves, focus } = recorder();
    stage.start();
    stage.navigate("a");
    await flush();
    stage.settle(focus);
    stage.settle(focus);
    expect(moves).toEqual(["top", "heading"]);
  });

  it("goes to the tile of the card left after a zoom out of one or two levels", async () => {
    const { stage, registry } = stageOf();
    const { moves, focus, current } = recorder();
    stage.start();
    stage.navigate("c");
    await flush();
    stage.settle();
    stage.navigate("a");
    await flush();
    stage.settle(focus);
    expect(moves).toEqual(["top", "tile c in b"]);
    expect(current[0]?.()).toBe(true);
    await registry.callTool("workspace.nav.focus", { cardId: "b" }, "ui");
    expect(current[0]?.()).toBe(false);
  });

  it("goes to the heading after a zoom out of three levels", async () => {
    const { stage } = stageOf();
    const { moves, focus } = recorder();
    stage.start();
    stage.navigate("c");
    await flush();
    stage.settle();
    stage.navigate(ROOT_ID);
    await flush();
    stage.settle(focus);
    expect(moves).toEqual(["top", "heading"]);
  });

  it("takes the snapshot as rendered when settled without focus moves", async () => {
    const { stage } = stageOf();
    const { moves, focus } = recorder();
    stage.start();
    stage.navigate("a");
    await flush();
    stage.settle();
    stage.settle(focus);
    expect(moves).toEqual([]);
  });
});

describe("stage controller: reveal", () => {
  /** A stage over a leaf `e` under `f`, with the reveals asked of the page and their cancels. */
  function revealing() {
    const { store, registry } = harness(build(["f", ROOT_ID, "form"], ["e", "f", "entry"]));
    const revealed: string[] = [];
    const cancelled: string[] = [];
    const stage = createStageController(
      { store, registry },
      {
        page: {
          stage: () => null,
          tile: () => null,
          apply: (change) => change(),
          reveal: (id) => {
            revealed.push(id);
            return () => cancelled.push(id);
          },
        },
      },
    );
    return { store, registry, stage, revealed, cancelled };
  }

  it("asks the page to reveal the leaf a focus named, while started", async () => {
    const { store, registry, stage, revealed, cancelled } = revealing();
    await registry.callTool("workspace.nav.focus", { cardId: "e" }, "ui");
    expect(revealed).toEqual([]);
    const stop = stage.start();
    await registry.callTool("workspace.nav.focus", { cardId: "e" }, "ui");
    expect(store.getState().ui.focusId).toBe("f");
    expect(revealed).toEqual(["e"]);
    await registry.callTool("workspace.nav.focus", { cardId: "e" }, "ui");
    expect(cancelled).toEqual(["e"]);
    stop();
    expect(cancelled).toEqual(["e", "e"]);
  });

  it("reveals nothing for a card that goes on the stage itself", async () => {
    const { registry, stage, revealed } = revealing();
    stage.start();
    await registry.callTool("workspace.nav.focus", { cardId: "f" }, "ui");
    expect(revealed).toEqual([]);
  });
});
