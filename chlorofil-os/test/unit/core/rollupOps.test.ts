/**
 * Non-sum rollups (spec 04-facts-query §1.2, decision 302): `rollupFacts` entries with `op` `min`
 * or `max` keep the least or greatest number or string through nested rollups at any depth, a
 * plain name still sums, a fact's op is one across the registry, and registration refuses a second
 * op for the same fact or an entry that is not one.
 */
import { afterAll, describe, expect, it } from "vitest";
import { isPlainObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import {
  type CardTypeDef,
  type ChildSummary,
  registerCardType,
  type RollupFact,
  rollupOpOf,
  type Summary,
} from "@/core/registry";
import { rollUpFacts } from "@/core/rollup";
import { selectSummary } from "@/core/selectors";
import { apply, build, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

type Bag = Readonly<Record<string, unknown>>;

const base = {
  icon: { name: "box" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  views: { thumbnail: VIEW, full: VIEW },
} as const;

/** A leaf publishing its data as facts and rolling them up as `rollupFacts` says. */
const quoteType: CardTypeDef<Bag> = {
  ...base,
  type: "rq-quote",
  label: "Quote",
  acceptsChildren: false,
  rollupFacts: [
    { fact: "rq.premium", op: "min" },
    { fact: "rq.renewal", op: "min" },
    { fact: "rq.limit", op: "max" },
    "rq.count",
  ],
  summarize: (data) => ({ facts: data as never }),
};

/** A group with no `rollupFacts` whose own summary is the core rollup of its children. */
const groupType: CardTypeDef<Bag> = {
  ...base,
  type: "rq-group",
  label: "Group",
  acceptsChildren: "any",
  summarize: (_data, children) => ({ facts: rollUpFacts(children) ?? {} }),
};

const unregister = [registerCardType(quoteType), registerCardType(groupType)];
afterAll(() => {
  for (const off of unregister) off();
});

/** A child summary of a card of `type` publishing `facts`. */
function child(type: string, facts: Summary["facts"]): ChildSummary {
  const meta = { id: type, title: type, type, number: "1", childCount: 0, locked: false };
  return { meta: meta as unknown as ChildSummary["meta"], summary: facts ? { facts } : {} };
}

describe("rollUpFacts ops (decision 302)", () => {
  it("keeps the least and greatest values and sums plain names", () => {
    expect(
      rollUpFacts([
        child("rq-quote", {
          "rq.premium": 120,
          "rq.renewal": "2027-03-01",
          "rq.limit": 5,
          "rq.count": 1,
        }),
        child("rq-quote", {
          "rq.premium": 80,
          "rq.renewal": "2027-01-15",
          "rq.limit": 9,
          "rq.count": 1,
        }),
      ]),
    ).toEqual({ "rq.premium": 80, "rq.renewal": "2027-01-15", "rq.limit": 9, "rq.count": 2 });
  });

  it("leaves out facts a type's list does not name and values an op does not take", () => {
    expect(
      rollUpFacts([
        child("rq-quote", { "rq.premium": { ref: "x" }, "rq.count": "one", other: 4 }),
        child("rq-quote", { "rq.premium": 50 }),
      ]),
    ).toEqual({ "rq.premium": 50 });
  });

  it("ranks numbers below strings", () => {
    expect(
      rollUpFacts([
        child("rq-quote", { "rq.premium": "n/a", "rq.limit": "n/a" }),
        child("rq-quote", { "rq.premium": 70, "rq.limit": 3 }),
      ]),
    ).toEqual({ "rq.premium": 70, "rq.limit": "n/a" });
  });

  it("rolls a group child's facts up by the registry's op", () => {
    expect(rollupOpOf("rq.renewal")).toBe("min");
    expect(rollupOpOf("unnamed")).toBe("sum");
    expect(
      rollUpFacts([
        child("rq-group", { "rq.renewal": "2027-05-01", "rq.count": 3, hours: 2 }),
        child("rq-group", { "rq.renewal": "2027-02-01", "rq.count": 1, hours: 1 }),
      ]),
    ).toEqual({ "rq.renewal": "2027-02-01", "rq.count": 4, hours: 3 });
  });

  it("reaches the top of a nested tree through the store's summaries", () => {
    const state = apply(
      build(
        ["g", ROOT_ID, "rq-group"],
        ["g1", "g", "rq-group"],
        ["g2", "g1", "rq-group"],
        ["q1", "g2", "rq-quote"],
        ["q2", "g1", "rq-quote"],
        ["q3", "g", "rq-quote"],
      ),
      ...(
        [
          ["q1", { "rq.premium": 30, "rq.renewal": "2027-09-01", "rq.count": 1 }],
          ["q2", { "rq.premium": 90, "rq.renewal": "2026-12-31", "rq.count": 1 }],
          ["q3", { "rq.premium": 60, "rq.renewal": "2027-04-01", "rq.count": 1 }],
        ] as const
      ).map(([id, data]) => ({ type: "setData" as const, id, data, stamp: STAMP })),
    );
    expect(selectSummary(state.tree, "g2").facts).toEqual({
      "rq.premium": 30,
      "rq.renewal": "2027-09-01",
      "rq.count": 1,
    });
    expect(selectSummary(state.tree, "g").facts).toEqual({
      "rq.premium": 30,
      "rq.renewal": "2026-12-31",
      "rq.count": 3,
    });
  });
});

describe("rollupFacts registration (decision 302)", () => {
  const def = (type: string, rollupFacts: readonly RollupFact[]): CardTypeDef<Bag> => ({
    ...base,
    type,
    label: type,
    acceptsChildren: false,
    rollupFacts,
    summarize: () => ({}),
  });

  it("refuses a second op for a fact another type rolls up", () => {
    expect(() => registerCardType(def("rq-other", [{ fact: "rq.premium", op: "max" }]))).toThrow(
      /rq\.premium rolls up otherwise in rq-quote/,
    );
  });

  it("accepts the same op for the same fact", () => {
    const off = registerCardType(def("rq-same", [{ fact: "rq.premium", op: "min" }]));
    off();
  });

  it("refuses an entry that is neither a name nor a fact and a known op", () => {
    expect(() =>
      registerCardType(def("rq-bad", [{ fact: "x", op: "avg" } as unknown as RollupFact])),
    ).toThrow(/rollupFacts/);
  });
});
