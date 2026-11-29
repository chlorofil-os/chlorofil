/**
 * The activity card's feed and the trash's layout (decisions 187, 188): `ctx.activity` reaches the
 * thumbnail and full views of an `activity` card only, never an icon or another type; trash data
 * takes an optional layout and layout options, checked as a container's.
 */
import { describe, expect, it } from "vitest";
import { contextBuilderFor, type ContextHost } from "@/core/context";
import { ACTIVITY_TYPE, ROOT_ID } from "@/core/model";
import { registerCardType } from "@/core/registry";
import { isTrashData } from "@/core/trash";
import type { ActivityFeed } from "@/core/view";
import { build, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

registerCardType({
  type: ACTIVITY_TYPE,
  label: "Activity",
  icon: { name: "history" },
  defaultData: () => ({}),
  isValid: (data): data is Record<string, never> => typeof data === "object" && data !== null,
  acceptsChildren: false,
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
});

const feed: ActivityFeed = {
  list: () => Promise.resolve([]),
  subscribe: () => () => undefined,
  undo: () => Promise.resolve(true),
};

/** A context host over `state` with `feed`. */
function hostOf(ids: readonly (readonly [string, string, string?])[]): ContextHost {
  const { store, registry } = harness(build(...ids));
  return {
    store,
    registry,
    activity: feed,
    mountLayout: () => ({ unmount: () => undefined }),
    mountChildIcons: () => ({ unmount: () => undefined }),
  };
}

describe("ctx.activity", () => {
  it("is the host's feed on an activity card's thumbnail and full views only", () => {
    const host = hostOf([
      ["a", ROOT_ID, ACTIVITY_TYPE],
      ["n", ROOT_ID, "note"],
    ]);
    const state = host.store.getState();
    expect(contextBuilderFor(host, "a", "full").build(state)?.activity).toBe(feed);
    expect(contextBuilderFor(host, "a", "thumbnail").build(state)?.activity).toBe(feed);
    expect(contextBuilderFor(host, "a", "icon").build(state)).not.toHaveProperty("activity");
    expect(contextBuilderFor(host, "n", "full").build(state)).not.toHaveProperty("activity");
  });

  it("is absent while the host has no feed", () => {
    const { activity: _feed, ...host } = hostOf([["a", ROOT_ID, ACTIVITY_TYPE]]);
    const ctx = contextBuilderFor(host, "a", "full").build(host.store.getState());
    expect(ctx).not.toHaveProperty("activity");
  });
});

describe("trash data", () => {
  it("takes a layout and layout options, as a container does", () => {
    expect(isTrashData({ retentionDays: 30 })).toBe(true);
    expect(isTrashData({ retentionDays: 30, layout: "board" })).toBe(true);
    expect(
      isTrashData({ retentionDays: 30, layout: "board", layoutOptions: { by: { meta: "type" } } }),
    ).toBe(true);
    expect(isTrashData({ retentionDays: 30, layout: "carousel" })).toBe(false);
    expect(isTrashData({ retentionDays: 30, layoutOptions: { by: "type" } })).toBe(false);
    expect(isTrashData({ layout: "grid" })).toBe(false);
  });
});
