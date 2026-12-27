/**
 * A push refused as a whole for its content (400, 413; spec 06-persistence-sync §5.4, §7.1 step 3):
 * the change at fault is found, by the problem's `errors` pointers or by sending less, and
 * handled as a `rejected` one: dropped, its card restored, reported once. The others go through.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { SyncStatus } from "@/core/model";
import { createMemoryCacheStore } from "@/core/sync/cache";
import type { SyncMode } from "@/core/sync/connection";
import { createSyncEngine } from "@/core/sync/engine";
import type { Persisted } from "@/core/sync/persisted";
import { ProblemError } from "@/core/sync/problem";
import { registerTestTypes } from "../fixtures";
import { applied, edited, page, record, rig, ROOT, type Sent, settled } from "./engineRig";

registerTestTypes();

const IDS = ["a", "b", "c", "d"];

let running: SyncMode | null = null;
afterEach(() => {
  running?.stop();
  running = null;
});

const refusal = (status: number, title: string, more: object = {}) =>
  new ProblemError({
    type: `urn:chlorofil:problem:${status === 413 ? "payload-too-large" : "validation-failed"}`,
    title,
    status,
    ...more,
  });

/** An engine showing `a`–`d`, on an open stream; `push` answers every batch. */
async function started(push: (batch: readonly Sent[]) => Promise<unknown>) {
  const { net, transport } = rig({ streams: true });
  net.pull = () => Promise.resolve(page([ROOT, ...IDS.map((id) => record(id, `${id}1`))], "c1"));
  net.push = push;
  const engine = createSyncEngine(transport, createMemoryCacheStore());
  running = engine;
  const statuses: SyncStatus[] = [];
  engine.channel.onStatus((s) => statuses.push(s));
  let shown = await engine.load();
  engine.channel.listeners.add((state) => {
    shown = state;
  });
  engine.start();
  await settled();
  return {
    net,
    engine,
    statuses,
    save: (state: Persisted) => {
      shown = state;
      engine.save(state);
    },
    loaded: () => shown,
    titles: () => shown?.tree.children.map((c) => c.title),
    rejected: () => statuses.flatMap((s) => s.rejected ?? []),
    batches: () => net.sent.map((batch) => batch.map((m) => m.record.id).join("")),
  };
}

const bad = (m: Sent) => m.record.title === "Bad";

/** `state` with `a`–`d` renamed to `titles`. */
const renamed = (state: Persisted | null, titles: readonly [string, string, string, string]) => {
  const [a, b, c, d] = titles;
  return edited(edited(edited(edited(state, "a", a), "b", b), "c", c), "d", d);
};

describe("a push refused as a whole", () => {
  it("drops the change the problem points at and sends the others", async () => {
    const t = await started((batch) => {
      const at = batch.findIndex(bad);
      return at < 0
        ? Promise.resolve(applied(batch))
        : Promise.reject(
            refusal(400, "Invalid request", {
              errors: [{ pointer: `/mutations/${String(at)}/record/title`, detail: "bad title" }],
            }),
          );
    });
    t.save(renamed(t.loaded(), ["A2", "Bad", "C2", "D2"]));
    await settled();
    expect(t.batches()).toEqual(["abcd", "acd"]);
    expect(t.titles()).toEqual(["A2", "b", "C2", "D2"]);
    expect(t.rejected()).toEqual([
      { id: "b", title: "Bad", code: "validation-failed", message: "Invalid request" },
    ]);
    expect(t.statuses.at(-1)).toMatchObject({ state: "saved", pending: 0 });
  });

  it.each([400, 413])("finds the change by sending less without a pointer (%i)", async (status) => {
    const t = await started((batch) =>
      batch.some(bad)
        ? Promise.reject(refusal(status, "Refused"))
        : Promise.resolve(applied(batch)),
    );
    t.save(renamed(t.loaded(), ["A2", "B2", "Bad", "D2"]));
    await settled();
    expect(t.titles()).toEqual(["A2", "B2", "c", "D2"]);
    expect(t.rejected().map((r) => r.id)).toEqual(["c"]);
    expect(t.statuses.at(-1)).toMatchObject({ state: "saved", pending: 0 });
    t.save(edited(t.loaded(), "a", "A3"));
    await settled();
    expect(t.titles()?.[0]).toBe("A3");
    expect(t.statuses.at(-1)).toMatchObject({ state: "saved", pending: 0 });
  });

  it("splits a push that is only too large together, and drops nothing", async () => {
    const t = await started((batch) =>
      batch.length > 1
        ? Promise.reject(refusal(413, "Too large"))
        : Promise.resolve(applied(batch)),
    );
    t.save(renamed(t.loaded(), ["A2", "B2", "C2", "D2"]));
    await settled();
    expect(t.titles()).toEqual(["A2", "B2", "C2", "D2"]);
    expect(t.rejected()).toEqual([]);
    expect(t.statuses.at(-1)).toMatchObject({ state: "saved", pending: 0 });
  });

  it("drops the cards created inside a refused new card", async () => {
    const t = await started((batch) =>
      batch.some(bad) ? Promise.reject(refusal(400, "Refused")) : Promise.resolve(applied(batch)),
    );
    const state = edited(t.loaded(), "a", "A2");
    const [a] = state.tree.children;
    if (!a) throw new Error("no card a");
    const child = { ...a, id: "n1", title: "Child", children: [] };
    const made = { ...a, id: "n", title: "Bad", children: [child] };
    const tree = { ...state.tree, children: [...state.tree.children, made] };
    t.save({ ...state, tree });
    await settled();
    expect(t.titles()).toEqual(["A2", "b", "c", "d"]);
    expect(t.rejected().map((r) => r.id)).toEqual(["n"]);
    expect(t.statuses.at(-1)).toMatchObject({ state: "saved", pending: 0 });
  });

  it("keeps every change on a 401, which is no fault of theirs", async () => {
    const t = await started(() => Promise.reject(refusal(401, "Unauthenticated")));
    t.save(renamed(t.loaded(), ["A2", "B2", "C2", "D2"]));
    await settled();
    expect(t.rejected()).toEqual([]);
    expect(t.statuses.at(-1)).toMatchObject({ state: "error", pending: 4 });
  });
});
