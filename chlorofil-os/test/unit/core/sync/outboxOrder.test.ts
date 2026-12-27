/**
 * The outbox's order when an unsent mutation takes a later change (spec 06-persistence-sync §7.1
 * steps 2–3): the server applies a batch in order and deletes whole subtrees, so a delete goes
 * after the moves out of the card, and a move after the create or move it depends on.
 */
import { describe, expect, it } from "vitest";
import { createdStamps, ROOT_ID, UNSTAMPED } from "@/core/model";
import { changesBetween, isTombstone, type WireCard } from "@/core/sync/diff";
import { EMPTY_SYNC, enqueue, type SyncState, viewOf } from "@/core/sync/outbox";

/** A live wire record of card `id` under root, with `fields` on top. */
const wire = (id: string, fields: Partial<WireCard> = {}): WireCard => ({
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
});

const ROOT = wire(ROOT_ID, { parentId: null });

/** A sync state whose shadow holds the root and `cards`, all at rev `r1`. */
const serverHas = (...cards: WireCard[]): SyncState => ({
  ...EMPTY_SYNC,
  shadow: new Map([ROOT, ...cards].map((c) => [c.id, { ...c, rev: "r1" }])),
});

let minted = 0;
const newId = () => `m${String((minted += 1))}`;

/** `state` after one save that puts `cards` and removes `gone`, as the engine diffs it. */
function saved(state: SyncState, cards: readonly WireCard[], gone: readonly string[] = []) {
  const view = viewOf(state);
  const next = new Map(view);
  for (const card of cards) next.set(card.id, card);
  for (const id of gone) next.delete(id);
  return { ...state, outbox: enqueue(state, changesBetween(view, next), newId) };
}

/** What a server applying `state`'s outbox in order ends with; a refused mutation throws. */
function pushed(state: SyncState): string[] {
  const cards = new Map<string, string | null>();
  for (const r of state.shadow.values()) if (!isTombstone(r)) cards.set(r.id, r.parentId);
  const inside = (id: string, top: string): boolean => {
    for (let at: string | null | undefined = id; at; at = cards.get(at))
      if (at === top) return true;
    return false;
  };
  for (const { record } of state.outbox) {
    if (isTombstone(record)) {
      for (const id of [...cards.keys()].filter((c) => inside(c, record.id))) cards.delete(id);
      continue;
    }
    const { id, parentId } = record;
    if (state.shadow.has(id) && !cards.has(id)) throw new Error(`${id}: deleted before`);
    if (parentId !== null && !cards.has(parentId)) throw new Error(`${id}: parent-not-found`);
    if (parentId !== null && inside(parentId, id)) throw new Error(`${id}: move-cycle`);
    cards.set(id, parentId);
  }
  return [...cards].map(([id, parentId]) => `${parentId ?? ""}/${id}`).sort();
}

describe("the order of coalesced mutations", () => {
  it("deletes a renamed card after the move out of it", () => {
    let state = serverHas(wire("p"), wire("c", { parentId: "p" }));
    state = saved(state, [wire("p", { title: "P2" })]);
    state = saved(state, [wire("c")]);
    state = saved(state, [], ["p"]);
    expect(state.outbox.map((p) => p.record.id)).toEqual(["c", "p"]);
    expect(pushed(state)).toEqual([`/${ROOT_ID}`, `${ROOT_ID}/c`]);
  });

  it("moves a renamed card after the create of its new parent", () => {
    let state = serverHas(wire("x"));
    state = saved(state, [wire("x", { title: "X2" })]);
    state = saved(state, [wire("n")]);
    state = saved(state, [wire("x", { title: "X2", parentId: "n" })]);
    expect(pushed(state)).toEqual([`/${ROOT_ID}`, "n/x", `${ROOT_ID}/n`].sort());
  });

  it("keeps a create before what was put inside it when it moves later", () => {
    let state = serverHas(wire("old"));
    state = saved(state, [wire("p")]);
    state = saved(state, [wire("c", { parentId: "p" }), wire("old", { parentId: "p" })]);
    state = saved(state, [wire("d", { parentId: "c" })]);
    state = saved(state, [wire("n")]);
    state = saved(state, [wire("p", { parentId: "n" })]);
    expect(pushed(state)).toEqual(
      [`/${ROOT_ID}`, `${ROOT_ID}/n`, "n/p", "p/c", "p/old", "c/d"].sort(),
    );
  });

  it("moves a card into a former child of it after that child left", () => {
    let state = serverHas(wire("a"), wire("b", { parentId: "a" }));
    state = saved(state, [wire("a", { title: "A2" })]);
    state = saved(state, [wire("b")]);
    state = saved(state, [wire("a", { title: "A2", parentId: "b" })]);
    expect(pushed(state)).toEqual([`/${ROOT_ID}`, `${ROOT_ID}/b`, "b/a"].sort());
  });

  it("keeps the place, the mutation id and the base of a change that moves nothing", () => {
    let state = serverHas(wire("a"), wire("b"));
    state = saved(state, [wire("a", { title: "A2" })]);
    const [first] = state.outbox;
    state = saved(state, [wire("b", { title: "B2" })]);
    state = saved(state, [wire("a", { title: "A3" })]);
    expect(state.outbox.map((p) => p.record.id)).toEqual(["a", "b"]);
    expect(state.outbox[0]).toMatchObject({ mutationId: first?.mutationId, baseRev: "r1" });
  });
});
