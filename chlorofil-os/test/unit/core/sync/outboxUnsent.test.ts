/**
 * Deleting a card the server never had, with cards inside it (spec 06-persistence-sync §7.1 step
 * 2): nothing under it is left in the outbox to be refused `parent-not-found`, and a card the
 * server has that was moved into it is deleted there too.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import type { WireWrite } from "@/core/sync/diff";
import { EMPTY_SYNC, enqueue, type SyncState, viewOf } from "@/core/sync/outbox";
import { wire } from "./engineRig";

const tombstone = (id: string): WireWrite => ({ id, deleted: true });

let minted = 0;
const newId = () => `m${String((minted += 1))}`;

const saved = (state: SyncState, ...writes: WireWrite[]): SyncState => ({
  ...state,
  outbox: enqueue(state, writes, newId),
});

const server: SyncState = {
  ...EMPTY_SYNC,
  shadow: new Map(
    [wire(ROOT_ID, { parentId: null }), wire("x")].map((c) => [c.id, { ...c, rev: "r1" }]),
  ),
};

describe("deleting an unsent card", () => {
  it("drops the creates queued inside it, at any depth", () => {
    const created = saved(
      server,
      wire("p"),
      wire("c", { parentId: "p" }),
      wire("d", { parentId: "c" }),
      wire("other"),
    );
    const undone = saved(created, tombstone("p"));
    expect(undone.outbox.map((p) => p.record.id)).toEqual(["other"]);
  });

  it("deletes a card of the server that was moved into it", () => {
    const moved = saved(
      server,
      wire("p"),
      wire("c", { parentId: "p" }),
      wire("x", { parentId: "c" }),
    );
    const undone = saved(moved, tombstone("p"));
    expect(undone.outbox.map((p) => [p.record, p.baseRev])).toEqual([[tombstone("x"), "r1"]]);
    expect([...viewOf(undone).keys()]).toEqual([ROOT_ID]);
  });

  it("keeps a card moved out of it in the same change", () => {
    const moved = saved(server, wire("p"), wire("x", { parentId: "p" }));
    const undone = saved(moved, wire("x"), tombstone("p"));
    expect(undone.outbox.map((p) => p.record)).toEqual([wire("x")]);
  });
});
