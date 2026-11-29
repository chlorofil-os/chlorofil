/**
 * Function references (spec 02-card-types §2.5, decision 160): `registerFunction`, `evaluate`
 * (nested, identity kept), the type's and the workspace's allow / deny lists, `null` for an
 * unknown, denied, throwing or non-conforming call, facts and data evaluated where read while
 * stored data keeps the reference, filter operands evaluated per query run, and the policy of the
 * workspace the shell shows with more than one (decision 203).
 */
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  evaluate,
  followFunctionWorkspace,
  functionsRevision,
  isFnRef,
  registerFunction,
  setFunctionPolicy,
  setFunctionWorkspace,
} from "@/core/functions";
import { isPlainObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { queryCards } from "@/core/query";
import { createStore } from "@/core/store";
import { isRefusal } from "@/core/refusal";
import { type CardTypeDef, registerCardType, setSummaryClock } from "@/core/registry";
import { selectNode, selectSummary } from "@/core/selectors";
import { apply, build, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const NOW = "2026-10-14T12:00:00.000Z";
setSummaryClock(() => new Date(NOW));

const offs = [
  registerFunction({
    name: "add",
    description: "Adds a and b.",
    argsSchema: {
      type: "object",
      properties: { a: { type: "number" }, b: { type: "number" } },
      required: ["a", "b"],
    },
    run: (args) => {
      const { a, b } = args as { a: number; b: number };
      return a + b;
    },
  }),
  registerFunction({
    name: "today",
    description: "The evaluation date.",
    argsSchema: { type: "object" },
    run: (_args, env) => env.now.slice(0, 10),
  }),
  registerFunction({
    name: "boom",
    description: "Throws.",
    argsSchema: { type: "object" },
    run: () => {
      throw new Error("boom");
    },
  }),
];

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

type Bag = Readonly<Record<string, unknown>>;

/** Publishes its `value` as the fact `calc.value`; `boom` is denied for it. */
const calcType: CardTypeDef<Bag> = {
  type: "calc",
  label: "Calc",
  icon: { name: "calculator" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  acceptsChildren: false,
  functions: { deny: ["boom", "today"] },
  summarize: (data) => ({ facts: { "calc.value": (data["value"] ?? null) as never } }),
  views: { thumbnail: VIEW, full: VIEW },
};

registerCardType(calcType);

afterEach(() => {
  setFunctionPolicy("ws", undefined);
  setFunctionWorkspace(undefined);
});

afterAll(() => {
  for (const off of offs) off();
});

describe("evaluate", () => {
  it("replaces references deeply, arguments first, and keeps an unchanged value's identity", () => {
    const plain = { a: [1, { b: 2 }] };
    expect(evaluate(plain, { now: NOW })).toBe(plain);
    expect(isFnRef({ fn: "add", args: {} })).toBe(true);
    expect(isFnRef({ fn: "add", args: {}, x: 1 })).toBe(false);
    const nested = { total: { fn: "add", args: { a: { fn: "add", args: { a: 1, b: 2 } }, b: 4 } } };
    expect(evaluate(nested, { now: NOW })).toEqual({ total: 7 });
    expect(evaluate({ fn: "today", args: {} }, { now: NOW })).toBe("2026-10-14");
  });

  it("gives null for an unknown, denied, throwing or non-conforming call, logged once", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(evaluate({ fn: "nope", args: {} }, { now: NOW })).toBeNull();
    expect(evaluate({ fn: "nope", args: {} }, { now: NOW })).toBeNull();
    expect(evaluate({ fn: "boom", args: {} }, { now: NOW })).toBeNull();
    expect(evaluate({ fn: "add", args: { a: "1", b: 2 } }, { now: NOW })).toBeNull();
    expect(
      evaluate({ fn: "add", args: { a: 1, b: 2 } }, { now: NOW, policy: { deny: ["add"] } }),
    ).toBeNull();
    expect(
      evaluate({ fn: "add", args: { a: 1, b: 2 } }, { now: NOW, policy: { allow: ["x"] } }),
    ).toBeNull();
    expect(spy.mock.calls.filter((c) => String(c[0]).includes("nope"))).toHaveLength(1);
    spy.mockRestore();
  });

  it("applies the active workspace's policy, deny winning", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setFunctionWorkspace("ws");
    setFunctionPolicy("ws", { deny: ["add"] });
    expect(evaluate({ fn: "add", args: { a: 1, b: 1 } }, { now: NOW })).toBeNull();
    setFunctionPolicy("ws", { allow: ["add"] });
    expect(evaluate({ fn: "add", args: { a: 1, b: 1 } }, { now: NOW })).toBe(2);
    expect(evaluate({ fn: "today", args: {} }, { now: NOW })).toBeNull();
    spy.mockRestore();
  });

  it("follows the shown workspace's policy across switches", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setFunctionPolicy("ws", { deny: ["add"] });
    const root = createStore((_s: { active: string }, next: string) => ({ active: next }), {
      active: "other",
    });
    const off = followFunctionWorkspace(root);
    const sum = { fn: "add", args: { a: 1, b: 1 } };
    expect(evaluate(sum, { now: NOW })).toBe(2);
    const before = functionsRevision();
    root.dispatch("ws");
    expect(functionsRevision()).toBeGreaterThan(before);
    expect(evaluate(sum, { now: NOW })).toBeNull();
    root.dispatch("other");
    expect(evaluate(sum, { now: NOW })).toBe(2);
    off();
    root.dispatch("ws");
    expect(evaluate(sum, { now: NOW })).toBe(2);
    spy.mockRestore();
  });
});

describe("registerFunction", () => {
  it("refuses a duplicate or invalid name", () => {
    const def = { description: "", argsSchema: {}, run: () => null };
    expect(() => registerFunction({ ...def, name: "add" })).toThrow(/duplicate/);
    expect(() => registerFunction({ ...def, name: "Bad name" })).toThrow(/invalid/);
  });

  it("returns the function that unregisters it", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const call = { fn: "one", args: {} };
    const off = registerFunction({
      name: "one",
      description: "Gives 1.",
      argsSchema: { type: "object" },
      run: () => 1,
    });
    expect(evaluate(call, { now: NOW })).toBe(1);
    off();
    expect(evaluate(call, { now: NOW })).toBeNull();
    spy.mockRestore();
  });
});

describe("function references in data and facts", () => {
  const state = apply(
    build(),
    {
      type: "addChild",
      id: "c1",
      parentId: ROOT_ID,
      cardType: "calc",
      data: { value: { fn: "add", args: { a: 2, b: 3 } } },
      stamp: STAMP,
    },
    {
      type: "addChild",
      id: "c2",
      parentId: ROOT_ID,
      cardType: "calc",
      data: { value: { fn: "today", args: {} } },
      stamp: STAMP,
    },
  );

  it("evaluates where read; stored data keeps the reference; a denied name reads null", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(selectSummary(state.tree, "c1").facts).toEqual({ "calc.value": 5 });
    expect(selectNode(state.tree, "c1")?.data).toEqual({
      value: { fn: "add", args: { a: 2, b: 3 } },
    });
    expect(selectSummary(state.tree, "c2").facts).toEqual({ "calc.value": null });
    spy.mockRestore();
  });

  it("evaluates a filter operand once per query run", () => {
    let calls = 0;
    const off = registerFunction({
      name: "five",
      description: "Gives 5, counting its calls.",
      argsSchema: { type: "object" },
      run: () => {
        calls += 1;
        return 5;
      },
    });
    const three = apply(state, {
      type: "addChild",
      id: "c3",
      parentId: ROOT_ID,
      cardType: "calc",
      data: { value: 5 },
      stamp: STAMP,
    });
    const result = queryCards(three.tree, ROOT_ID, {
      where: [{ fact: "calc.value", op: "eq", value: { fn: "five", args: {} } }],
    });
    off();
    expect(isRefusal(result) ? result.code : result.items.map((i) => i.meta.id)).toEqual([
      "c1",
      "c3",
    ]);
    expect(calls).toBe(1);
  });

  it("recomputes summaries when a function is registered", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const later = apply(state, {
      type: "setData",
      id: "c1",
      data: { value: { fn: "triple", args: { n: 2 } } },
      stamp: STAMP,
    });
    expect(selectSummary(later.tree, "c1").facts).toEqual({ "calc.value": null });
    const off = registerFunction({
      name: "triple",
      description: "Triples n.",
      argsSchema: { type: "object", properties: { n: { type: "number" } }, required: ["n"] },
      run: (args) => (args as { n: number }).n * 3,
    });
    expect(selectSummary(later.tree, "c1").facts).toEqual({ "calc.value": 6 });
    off();
    spy.mockRestore();
  });
});
