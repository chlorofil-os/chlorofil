/**
 * Docking in the reducer is pure (spec 01-model §3: no ids, no clock): the tab's id and stamp come
 * with the action, undo takes the dock card's stamp from the tab it restores, and a stored `ui`
 * naming a docked card without a dock card gets one where the workspace is loaded.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { linkTargetId, ROOT_ID, selectDockLinks, selectDockNode } from "@/core";
import { loadWorkspace, type StorageAdapter } from "@/core/browser/storage";
import type { WorkspaceState } from "@/core/model";
import { snapshotOf } from "@/core/cardInfo";
import { apply, build, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const LINK = "00000000-0000-4000-8000-0000000000f1";
const start = () => build(["a", ROOT_ID], ["b", ROOT_ID]);

/** Makes any fresh id or clock reading throw. */
function noIdsNoClock() {
  const refuse = () => {
    throw new Error("the reducer made an id or read the clock");
  };
  vi.stubGlobal("crypto", { getRandomValues: refuse, randomUUID: refuse });
  vi.spyOn(Date.prototype, "toISOString").mockImplementation(refuse);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("docking in the reducer", () => {
  it("takes the tab's id and the stamps from the action", () => {
    const state = start();
    noIdsNoClock();
    const docked = apply(state, { type: "dock", id: "a", linkId: LINK, stamp: STAMP });
    const dock = selectDockNode(docked.tree);
    expect(selectDockLinks(docked.tree).map((l) => [l.id, linkTargetId(l)])).toEqual([[LINK, "a"]]);
    for (const card of [dock, dock?.children[0]]) {
      expect(card).toMatchObject({ createdAt: STAMP.at, createdBy: STAMP.by });
    }
  });

  it("makes no id and reads no clock for an action without them either", () => {
    const state = start();
    noIdsNoClock();
    const dock = () => apply(state, { type: "dock", id: "a" }, { type: "dock", id: "b" });
    const links = selectDockLinks(dock().tree);
    expect(new Set(links.map((l) => l.id)).size).toBe(2);
    expect(dock()).toEqual(dock());
  });

  it("stamps a dock card brought back by undo as its tab", () => {
    const docked = apply(start(), { type: "dock", id: "a", linkId: LINK, stamp: STAMP });
    const tab = snapshotOf(docked.tree, LINK);
    if (!tab) throw new Error("no tab");
    const undocked = apply(docked, { type: "undock", id: "a" });
    noIdsNoClock();
    const back = apply(undocked, { type: "applyRecords", upserts: [tab], deletes: [] });
    expect(selectDockNode(back.tree)).toMatchObject({ createdAt: STAMP.at, createdBy: STAMP.by });
  });
});

describe("a stored ui naming a docked card without a dock card", () => {
  const stored = (): WorkspaceState => {
    const state = start();
    return { ...state, ui: { ...state.ui, dockedCardId: "a" } };
  };

  it("gets its dock card when the workspace is loaded", async () => {
    const adapter: StorageAdapter = {
      load: () => Promise.resolve(stored()),
      save: () => Promise.resolve(),
    };
    const { state } = await loadWorkspace(adapter);
    expect(selectDockLinks(state.tree).map((l) => linkTargetId(l))).toEqual(["a"]);
    expect(state.ui.dockedCardId).toBe("a");
    expect(apply(state, { type: "focus", id: "b" }).ui.dockedCardId).toBe("a");
  });

  it("is not given one by the reducer", () => {
    noIdsNoClock();
    const next = apply(stored(), { type: "focus", id: "b" });
    expect(selectDockNode(next.tree)).toBeUndefined();
    expect(next.ui.dockedCardId).toBeUndefined();
  });
});
