/**
 * Server-backed tools (spec 07-commands §2, §6.1, decision 304): an action with `load` is async,
 * awaits it and runs its pure `run` with the loaded JSON on the card's data of that moment (one
 * audit entry whose `before` is the state before its change); an abort is `declined`, a throw
 * `actionFailed`, a card gone meanwhile `notFound`; a batch action takes no `load`; a host tool's
 * handler gets the call's `signal` and the store's state now, and settling after an abort with no
 * change is `declined`.
 */
import { describe, expect, it } from "vitest";
import { isPlainObject, type JsonValue } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { refusalOfResult } from "@/core/refusal";
import {
  type ActionLoadIO,
  batchAction,
  cardAction,
  type CardTypeDef,
  registerCardType,
} from "@/core/registry";
import { build, card, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

type Bag = Readonly<Record<string, unknown>>;

/** One pending `load`: what it got and how to settle it. */
interface Pending {
  readonly data: unknown;
  readonly args: unknown;
  readonly io: ActionLoadIO;
  readonly resolve: (value: JsonValue) => void;
  readonly reject: (error: Error) => void;
}

const pending: Pending[] = [];

/** The newest pending load, once the call has reached it. */
async function nextLoad(): Promise<Pending> {
  for (let i = 0; i < 20 && pending.length === 0; i++) await Promise.resolve();
  const next = pending.shift();
  if (!next) throw new Error("no load is pending");
  return next;
}

const adopt = cardAction<Bag, { type: "object"; properties: { key: { type: "string" } } }>({
  title: "Adopt",
  description: "Fetches a value and keeps it",
  inputSchema: { type: "object", properties: { key: { type: "string" } } },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  load: (data, args, io) =>
    new Promise<JsonValue>((resolve, reject) => {
      pending.push({ data, args, io, resolve, reject });
    }),
  run: (data, _args, loaded) => ({
    data: { ...data, value: loaded ?? null },
    result: { loaded: loaded ?? null },
  }),
});

const remoteType: CardTypeDef<Bag> = {
  type: "rq-remote",
  label: "Remote",
  icon: { name: "cloud" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  acceptsChildren: false,
  summarize: () => ({}),
  actions: { adopt },
  views: { thumbnail: VIEW, full: VIEW },
};
registerCardType(remoteType);

/** Root ▸ `r` (a remote card), root ▸ `c`. */
function setup() {
  const h = harness(build(["r", ROOT_ID, "rq-remote"], ["c", ROOT_ID]));
  return h;
}

describe("async card actions (decision 304)", () => {
  it("awaits load, then runs with the loaded value as one undoable call", async () => {
    const { registry, store, audit } = setup();
    const done = registry.callTool("card.rq-remote.adopt", { cardId: "r", key: "k1" }, "ui");
    const load = await nextLoad();
    expect(load.args).toEqual({ key: "k1" });
    expect(load.io.cardId).toBe("r");
    expect(card(store.getState(), "r").data).toEqual({});
    load.resolve({ price: 42 });
    const result = await done;
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({ loaded: { price: 42 } });
    expect(card(store.getState(), "r").data).toEqual({ value: { price: 42 } });
    expect(audit.getEntries().map((e) => e.tool)).toEqual(["card.rq-remote.adopt"]);
    await registry.callTool("workspace.undo", {}, "ui");
    expect(card(store.getState(), "r").data).toEqual({});
  });

  it("is not sync", () => {
    const { registry } = setup();
    expect(() => registry.callToolSync("card.rq-remote.adopt", { cardId: "r" }, "ui")).toThrow(
      /not synchronous/,
    );
  });

  it("runs on the data of the moment it resolves; undo keeps a change made meanwhile", async () => {
    const { registry, store } = setup();
    const done = registry.callTool("card.rq-remote.adopt", { cardId: "r" }, "ui");
    const load = await nextLoad();
    await registry.callTool("workspace.card.setData", { cardId: "r", data: { note: "x" } }, "ui");
    load.resolve(7);
    await done;
    expect(card(store.getState(), "r").data).toEqual({ note: "x", value: 7 });
    await registry.callTool("workspace.undo", {}, "ui");
    expect(card(store.getState(), "r").data).toEqual({ note: "x" });
  });

  it("refuses declined when the call aborts while loading, and changes nothing", async () => {
    const { registry, store } = setup();
    const abort = new AbortController();
    const done = registry.callTool("card.rq-remote.adopt", { cardId: "r" }, "assistant", {
      signal: abort.signal,
    });
    const load = await nextLoad();
    expect(load.io.signal).toBe(abort.signal);
    abort.abort();
    load.reject(new Error("aborted"));
    const result = await done;
    expect(refusalOfResult(result)?.code).toBe("declined");
    expect(card(store.getState(), "r").data).toEqual({});
  });

  it("refuses actionFailed when load throws", async () => {
    const { registry } = setup();
    const done = registry.callTool("card.rq-remote.adopt", { cardId: "r" }, "ui");
    (await nextLoad()).reject(new Error("503 from the API"));
    const refusal = refusalOfResult(await done);
    expect(refusal?.code).toBe("actionFailed");
    expect(refusal?.params["message"]).toBe("503 from the API");
  });

  it("refuses notFound when the card is gone once loaded", async () => {
    const { registry } = setup();
    const done = registry.callTool("card.rq-remote.adopt", { cardId: "r" }, "ui");
    const load = await nextLoad();
    await registry.callTool("workspace.card.delete", { cardId: "r" }, "ui");
    load.resolve(1);
    expect(refusalOfResult(await done)?.code).toBe("notFound");
  });

  it("refuses load on a batch action at registration", () => {
    const batched = {
      ...batchAction<Bag, { type: "object"; properties: Record<string, never> }>({
        title: "Batch",
        description: "Batch",
        inputSchema: { type: "object", properties: {} },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        run: (items) => ({ data: {}, result: items.length }),
      }),
      load: () => Promise.resolve(null),
    };
    expect(() =>
      registerCardType<Bag>({ ...remoteType, type: "rq-batch", actions: { batched } }),
    ).toThrow(/actions\.batched\.load/);
  });
});

describe("host tools (decision 304)", () => {
  it("get the call's signal and the store's state after an await", async () => {
    const { registry, store } = setup();
    let release: () => void = () => undefined;
    const seen: { aborted?: boolean; sameState?: boolean } = {};
    registry.register({
      name: "app.test.wait",
      title: "Wait",
      description: "Waits for the test",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false },
      exposedTo: ["ui", "assistant"],
      handler: async (_args, env) => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        seen.aborted = env.signal?.aborted === true;
        seen.sameState = env.current() === store.getState() && env.current() !== env.state;
        return null;
      },
    });
    const abort = new AbortController();
    const done = registry.callTool("app.test.wait", {}, "assistant", { signal: abort.signal });
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await registry.callTool("workspace.card.rename", { cardId: "c", title: "Renamed" }, "ui");
    abort.abort();
    release();
    expect(refusalOfResult(await done)?.code).toBe("declined");
    expect(seen).toEqual({ aborted: true, sameState: true });
    expect(registry.listTools("assistant").some((t) => t.name === "app.test.wait")).toBe(true);
  });
});
