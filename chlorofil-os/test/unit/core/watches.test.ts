/**
 * The client's card watches (plan decision 103): the reducer over list reads, stored watches (a
 * second post for a card updates its watch in place) and removals, and the lookup by card.
 */
import { describe, expect, it } from "vitest";
import {
  EMPTY_WATCHES,
  type Watch,
  type WatchEvent,
  type WatchState,
  watchesReducer,
  watchOf,
} from "@/core/notifications";

const WS = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

/** Watch `id` on `cardId`. */
const watch = (id: string, cardId: string, subtree = false): Watch => ({
  id,
  workspaceId: WS,
  cardId,
  subtree,
  createdAt: "2026-10-11T08:00:00.000Z",
});

/** The watches after `events`, from empty. */
const run = (...events: WatchEvent[]): WatchState => events.reduce(watchesReducer, EMPTY_WATCHES);

describe("watchesReducer", () => {
  it("starts unloaded; a list replaces the items and marks them loaded", () => {
    expect(EMPTY_WATCHES.loaded).toBe(false);
    const state = run(
      { type: "list", items: [watch("w1", "a")] },
      { type: "list", items: [watch("w3", "c"), watch("w2", "b")] },
    );
    expect(state.loaded).toBe(true);
    expect(state.items.map((w) => w.id)).toEqual(["w3", "w2"]);
  });

  it("a new watch goes first", () => {
    const state = run(
      { type: "list", items: [watch("w1", "a")] },
      { type: "put", watch: watch("w2", "b") },
    );
    expect(state.items.map((w) => w.id)).toEqual(["w2", "w1"]);
  });

  it("a stored watch for a listed card replaces it in place (subtree updated)", () => {
    const state = run(
      { type: "list", items: [watch("w2", "b"), watch("w1", "a")] },
      { type: "put", watch: watch("w1", "a", true) },
    );
    expect(state.items.map((w) => [w.id, w.subtree])).toEqual([
      ["w2", false],
      ["w1", true],
    ]);
  });

  it("matches by card too, so a watch the backend gave a new id is not listed twice", () => {
    const state = run(
      { type: "list", items: [watch("w1", "a")] },
      { type: "put", watch: watch("w9", "a", true) },
    );
    expect(state.items.map((w) => w.id)).toEqual(["w9"]);
  });

  it("removes by id; removing one not listed returns the same state", () => {
    const listed = run({ type: "list", items: [watch("w2", "b"), watch("w1", "a")] });
    expect(watchesReducer(listed, { type: "removed", id: "w2" }).items.map((w) => w.id)).toEqual([
      "w1",
    ]);
    expect(watchesReducer(listed, { type: "removed", id: "nope" })).toBe(listed);
  });
});

describe("watchOf", () => {
  it("finds the watch on a card, else undefined", () => {
    const state = run({ type: "list", items: [watch("w1", "a", true)] });
    expect(watchOf(state, "a")?.subtree).toBe(true);
    expect(watchOf(state, "b")).toBeUndefined();
  });
});
