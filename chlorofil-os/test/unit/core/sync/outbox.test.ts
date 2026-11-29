/**
 * The sync-mode outbox and shadow (spec 06-persistence-sync §7): `enqueue` coalescing, `settle` of
 * a push response (applied, rejected, conflicts), the per-record three-way `mergeRecord`, `receive`
 * and `viewOf`.
 */
import { describe, expect, it } from "vitest";
import { createdStamps, ROOT_ID, UNSTAMPED } from "@/core/model";
import type { ServerRecord, WireCard, WireWrite } from "@/core/sync/diff";
import {
  EMPTY_SYNC,
  enqueue,
  mergeRecord,
  type Pending,
  type PushOutcome,
  receive,
  settle,
  type SyncState,
  viewOf,
} from "@/core/sync/outbox";

/** A live wire record of card `id` under root, with `fields` on top. */
function wire(id: string, fields: Partial<WireCard> = {}): WireCard {
  return {
    id,
    parentId: ROOT_ID,
    orderKey: "V",
    type: "container",
    title: id,
    autoTitle: false,
    data: {},
    capabilities: {},
    ...createdStamps(UNSTAMPED),
    ...fields,
  };
}

/** `record` as the server acknowledged it at `rev`. */
const at = (record: WireWrite, rev: string): ServerRecord => ({ ...record, rev });

const tombstone = (id: string): WireWrite => ({ id, deleted: true });

/** A sync state whose shadow holds `records`. */
function shadowOf(...records: ServerRecord[]): SyncState {
  return { ...EMPTY_SYNC, shadow: new Map(records.map((r) => [r.id, r])) };
}

/** Mutation ids `m1`, `m2`, … */
function counter(): () => string {
  let n = 0;
  return () => `m${String((n += 1))}`;
}

const NO_OUTCOME: PushOutcome = { applied: [], conflicts: [], rejected: [] };

describe("enqueue (spec 06-persistence-sync §7)", () => {
  it("queues a create with no base and an update from the shadow's rev", () => {
    const state = shadowOf(at(wire("a"), "r1"));
    const outbox = enqueue(state, [wire("b"), wire("a", { title: "A2" })], counter());
    expect(outbox).toEqual([
      { mutationId: "m1", baseRev: null, base: null, record: wire("b") },
      { mutationId: "m2", baseRev: "r1", base: wire("a"), record: wire("a", { title: "A2" }) },
    ]);
  });

  it("coalesces an unsent mutation: the latest record, the first base", () => {
    const newId = counter();
    const state = shadowOf(at(wire("a"), "r1"));
    const once = { ...state, outbox: enqueue(state, [wire("a", { title: "A2" })], newId) };
    const twice = enqueue(once, [wire("a", { title: "A3" })], newId);
    expect(twice).toEqual([
      { mutationId: "m1", baseRev: "r1", base: wire("a"), record: wire("a", { title: "A3" }) },
    ]);
  });

  it("never coalesces into a mutation already sent", () => {
    const sent: Pending = {
      mutationId: "m0",
      baseRev: "r1",
      base: wire("a"),
      record: wire("a"),
      sent: true,
    };
    const state = { ...shadowOf(at(wire("a"), "r1")), outbox: [sent] };
    const outbox = enqueue(state, [wire("a", { title: "A2" })], counter());
    expect(outbox.map((p) => p.mutationId)).toEqual(["m0", "m1"]);
  });

  it("drops the create of a card deleted before the server had it", () => {
    const newId = counter();
    const created = { ...EMPTY_SYNC, outbox: enqueue(EMPTY_SYNC, [wire("b")], newId) };
    expect(enqueue(created, [tombstone("b")], newId)).toEqual([]);
    expect(enqueue(EMPTY_SYNC, [tombstone("b")], newId)).toEqual([]);
  });

  it("queues the delete of a card the server has", () => {
    const outbox = enqueue(shadowOf(at(wire("a"), "r1")), [tombstone("a")], counter());
    expect(outbox).toEqual([
      { mutationId: "m1", baseRev: "r1", base: wire("a"), record: tombstone("a") },
    ]);
  });
});

describe("settle (spec 06-persistence-sync §7 step 3)", () => {
  it("applied: the shadow takes the record at its new rev and later mutations rebase on it", () => {
    const sent: Pending = {
      mutationId: "m1",
      baseRev: "r1",
      base: wire("a"),
      record: wire("a", { title: "A1" }),
      sent: true,
    };
    const later: Pending = {
      mutationId: "m2",
      baseRev: "r1",
      base: wire("a"),
      record: wire("a", { title: "A2" }),
    };
    const state = { ...shadowOf(at(wire("a"), "r1"), at(wire("c"), "r1")), outbox: [sent, later] };
    const out = settle(
      state,
      [sent],
      { ...NO_OUTCOME, applied: [{ mutationId: "m1", rev: "r2", alsoDeleted: ["c"] }] },
      counter(),
    );
    expect(out.state.shadow.get("a")).toEqual(at(wire("a", { title: "A1" }), "r2"));
    expect(out.state.shadow.get("c")).toEqual({ id: "c", deleted: true, rev: "" });
    expect(out.state.outbox).toEqual([
      { ...later, baseRev: "r2", base: wire("a", { title: "A1" }) },
    ]);
    expect(out.acked).toEqual([["a", "r2"]]);
    expect(out.conflicts).toEqual([]);
  });

  it("keeps the mutations the response does not mention", () => {
    const pending: Pending = { mutationId: "m1", baseRev: null, base: null, record: wire("a") };
    const state = { ...EMPTY_SYNC, outbox: [pending] };
    expect(settle(state, [pending], NO_OUTCOME, counter()).state.outbox).toEqual([pending]);
  });

  it("rejected: drops the card's mutations and the creates queued under a rejected create", () => {
    const create: Pending = {
      mutationId: "m1",
      baseRev: null,
      base: null,
      record: wire("a"),
      sent: true,
    };
    const child: Pending = {
      mutationId: "m2",
      baseRev: null,
      base: null,
      record: wire("b", { parentId: "a" }),
    };
    const grandchild: Pending = {
      mutationId: "m3",
      baseRev: null,
      base: null,
      record: wire("c", { parentId: "b" }),
    };
    const other: Pending = { mutationId: "m4", baseRev: null, base: null, record: wire("d") };
    const state = { ...EMPTY_SYNC, outbox: [create, child, grandchild, other] };
    const out = settle(
      state,
      [create],
      {
        ...NO_OUTCOME,
        rejected: [
          { mutationId: "m1", problem: { type: "urn:chlorofil:problem:forbidden", title: "No" } },
        ],
      },
      counter(),
    );
    expect(out.rejected).toEqual([{ id: "a", title: "a", code: "forbidden", message: "No" }]);
    expect(out.state.outbox).toEqual([other]);
  });

  it("conflict with a deleted card: the local edit is dropped with a notice", () => {
    const sent: Pending = {
      mutationId: "m1",
      baseRev: "r1",
      base: wire("a"),
      record: wire("a", { title: "Mine" }),
      sent: true,
    };
    const state = { ...shadowOf(at(wire("a"), "r1")), outbox: [sent] };
    const out = settle(
      state,
      [sent],
      { ...NO_OUTCOME, conflicts: [{ mutationId: "m1", current: null }] },
      counter(),
    );
    expect(out.dropped).toEqual([{ id: "a", title: "Mine" }]);
    expect(out.state.outbox).toEqual([]);
    expect(out.state.shadow.get("a")).toEqual({ id: "a", deleted: true, rev: "" });
  });

  it("conflict on one field: the server's value, the local one held, nothing re-queued", () => {
    const sent: Pending = {
      mutationId: "m1",
      baseRev: "r1",
      base: wire("a"),
      record: wire("a", { title: "Mine" }),
      sent: true,
    };
    const state = { ...shadowOf(at(wire("a"), "r1")), outbox: [sent] };
    const current = at(wire("a", { title: "Theirs" }), "r2");
    const out = settle(
      state,
      [sent],
      { ...NO_OUTCOME, conflicts: [{ mutationId: "m1", current }] },
      counter(),
    );
    expect(out.conflicts).toEqual([{ id: "a", title: "Theirs", fields: ["title"] }]);
    expect(out.held.get("a")).toEqual({ title: "Mine" });
    expect(out.state.outbox).toEqual([]);
    expect(out.state.shadow.get("a")).toEqual(current);
  });

  it("conflict on different fields: merged and re-queued against the server's rev", () => {
    const sent: Pending = {
      mutationId: "m1",
      baseRev: "r1",
      base: wire("a"),
      record: wire("a", { data: { k: 1 } }),
      sent: true,
    };
    const state = { ...shadowOf(at(wire("a"), "r1")), outbox: [sent] };
    const current = at(wire("a", { title: "Theirs" }), "r2");
    const out = settle(
      state,
      [sent],
      { ...NO_OUTCOME, conflicts: [{ mutationId: "m1", current }] },
      () => "m9",
    );
    expect(out.conflicts).toEqual([]);
    expect(out.state.outbox).toEqual([
      {
        mutationId: "m9",
        baseRev: "r2",
        base: wire("a", { title: "Theirs" }),
        record: wire("a", { title: "Theirs", data: { k: 1 } }),
      },
    ]);
  });
});

describe("mergeRecord (spec 06-persistence-sync §7)", () => {
  const base = wire("a");

  it("takes each field from the side that changed it", () => {
    const local = wire("a", { data: { k: 1 } });
    const current = wire("a", { title: "Theirs" });
    expect(mergeRecord(base, local, current)).toEqual({
      record: wire("a", { title: "Theirs", data: { k: 1 } }),
      fields: [],
      held: {},
    });
  });

  it("takes the server's value when both changed a field differently, holding the local one", () => {
    const merged = mergeRecord(base, wire("a", { title: "Mine" }), wire("a", { title: "Theirs" }));
    expect(merged.record.title).toBe("Theirs");
    expect(merged.fields).toEqual(["title"]);
    expect(merged.held).toEqual({ title: "Mine" });
  });

  it("is no conflict when both sides made the same change", () => {
    const same = wire("a", { title: "Same" });
    expect(mergeRecord(base, same, same).fields).toEqual([]);
  });

  it("merges the place (parent and order key) as one field", () => {
    const local = wire("a", { orderKey: "W" });
    const current = wire("a", { parentId: "b" });
    const merged = mergeRecord(base, local, current);
    expect(merged.fields).toEqual(["place"]);
    expect(merged.record).toMatchObject({ parentId: "b", orderKey: "V" });
    expect(merged.held).toEqual({ parentId: ROOT_ID, orderKey: "W" });
    expect(mergeRecord(base, local, base).record.orderKey).toBe("W");
  });

  it("without a base, every difference is a conflict", () => {
    const merged = mergeRecord(null, wire("a", { data: { k: 1 } }), wire("a", { title: "T" }));
    expect(merged.fields).toEqual(["title", "data"]);
    expect(merged.record).toEqual(wire("a", { title: "T" }));
  });
});

describe("receive and viewOf (spec 06-persistence-sync §7 step 4, rebase)", () => {
  it("drops an unsent edit of a card the server deleted, with a notice", () => {
    const edit: Pending = {
      mutationId: "m1",
      baseRev: "r1",
      base: wire("a"),
      record: wire("a", { title: "Mine" }),
    };
    const state = { ...shadowOf(at(wire("a"), "r1")), outbox: [edit] };
    const out = receive(state, [at(tombstone("a"), "r2")], () => false);
    expect(out.changed).toBe(true);
    expect(out.dropped).toEqual([{ id: "a", title: "Mine" }]);
    expect(out.state.outbox).toEqual([]);
  });

  it("skips a record at the shadow's rev", () => {
    const state = shadowOf(at(wire("a"), "r1"));
    expect(receive(state, [at(wire("a"), "r1")], () => false).changed).toBe(false);
  });

  it("shows the shadow with the outbox on top", () => {
    const root = at(wire(ROOT_ID, { parentId: null }), "r0");
    const state: SyncState = {
      ...shadowOf(root, at(wire("a"), "r1"), at(wire("b"), "r1")),
      outbox: [
        { mutationId: "m1", baseRev: "r1", base: wire("a"), record: wire("a", { title: "A2" }) },
        { mutationId: "m2", baseRev: "r1", base: wire("b"), record: tombstone("b") },
        { mutationId: "m3", baseRev: null, base: null, record: wire("c") },
      ],
    };
    const view = viewOf(state);
    expect([...view.keys()].sort()).toEqual(["a", "c", ROOT_ID].sort());
    expect(view.get("a")?.title).toBe("A2");
  });
});
