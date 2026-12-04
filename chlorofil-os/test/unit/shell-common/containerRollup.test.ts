/**
 * The container rollup (spec 04-facts-query §1.2, decisions 148, 277): number facts summed by key,
 * from a child whose type names `rollupFacts` only those; a container child's sums pass through;
 * registration refuses a `rollupFacts` that is not a list of names.
 */
import { afterAll, describe, expect, it } from "vitest";
import { type ChildSummary, isPlainObject, registerCardType, type Summary } from "@/core";
import { containerDefinition, sumFacts } from "@/shell-common/containerData";

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

const base = {
  icon: { name: "box" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  acceptsChildren: false,
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
} as const;

const unregister = [
  registerCardType({ ...base, type: "rollup-ranked", label: "Ranked", rollupFacts: ["hours"] }),
  registerCardType({ ...base, type: "rollup-plain", label: "Plain" }),
];
afterAll(() => {
  for (const off of unregister) off();
});

/** A child summary of a card of `type` publishing `facts`. */
function child(type: string, facts: Summary["facts"]): ChildSummary {
  const meta = { id: type, title: type, type, number: "1", childCount: 0, locked: false };
  return { meta: meta as unknown as ChildSummary["meta"], summary: facts ? { facts } : {} };
}

describe("container rollup facts (decision 277)", () => {
  it("sums only the named facts of a type with rollupFacts", () => {
    expect(
      sumFacts([
        child("rollup-ranked", { hours: 2, priority: 3, done: 0.5 }),
        child("rollup-ranked", { hours: 5, priority: 1 }),
      ]),
    ).toEqual({ hours: 7 });
  });

  it("sums every number fact of a type without rollupFacts", () => {
    expect(
      sumFacts([
        child("rollup-plain", { hours: 1, priority: 2, label: "x" }),
        child("rollup-ranked", { hours: 3, priority: 4 }),
      ]),
    ).toEqual({ hours: 4, priority: 2 });
  });

  it("passes a container child's sums through", () => {
    const inner = containerDefinition.summarize(
      {},
      [child("rollup-ranked", { hours: 2, priority: 4 })],
      { now: "2026-10-01T00:00:00.000Z" },
    );
    expect(inner.facts).toEqual({ hours: 2 });
    expect(
      sumFacts([child("container", inner.facts), child("rollup-plain", { hours: 1 })]),
    ).toEqual({ hours: 3 });
  });

  it("refuses a rollupFacts that is not a list of names", () => {
    expect(() =>
      registerCardType({
        ...base,
        type: "rollup-bad",
        label: "Bad",
        rollupFacts: [1] as unknown as string[],
      }),
    ).toThrow(/rollupFacts/);
  });
});
