/**
 * The container rollup (spec 04-facts-query §1.2, decisions 148, 277, 302): children's facts
 * rolled up key by key, summed by default, by `min` or `max` where a type's `rollupFacts` says so.
 * Pure; reads only the card-type registry.
 */
import type { JsonValue } from "./jsonSchema";
import {
  type ChildSummary,
  getCardType,
  rollupEntry,
  type RollupOp,
  rollupOpOf,
  type Summary,
} from "./registry";

type Ordered = number | string;

/** Whether a fact value takes part in `op`: numbers for `sum`, numbers and strings otherwise. */
function takes(op: RollupOp, value: JsonValue): value is Ordered {
  return typeof value === "number" || (op !== "sum" && typeof value === "string");
}

/** `a` before `b` in the rollup order: numbers below strings, then by value (decision 302). */
function before(a: Ordered, b: Ordered): boolean {
  if (typeof a !== typeof b) return typeof a === "number";
  return a < b;
}

/** `current` and `value` combined by `op`. */
function combine(op: RollupOp, current: Ordered | undefined, value: Ordered): Ordered {
  if (current === undefined) return value;
  if (op === "sum") return Number(current) + Number(value);
  if (op === "min") return before(value, current) ? value : current;
  return before(current, value) ? value : current;
}

/**
 * The op a child's fact `key` rolls up by, or undefined when the child's type keeps it out: the
 * type's own entry when its `rollupFacts` names the key, out when the list leaves it out, else the
 * op the registry gives the key (`rollupOpOf`), so a container child's rollup passes through.
 */
function opFor(type: string, key: string): RollupOp | undefined {
  const own = getCardType(type)?.rollupFacts;
  if (!own) return rollupOpOf(key);
  const entry = own.map(rollupEntry).find((e) => e.fact === key);
  return entry?.op;
}

/**
 * The children's facts rolled up by key (spec 04-facts-query §1.2, decision 302): the container
 * type's summary facts, and a helper for a type's own `summarize`. Values an op does not take are
 * left out; a key with no value taken is absent.
 */
export function rollUpFacts(children: readonly ChildSummary[]): Summary["facts"] {
  const facts: Record<string, Ordered> = {};
  for (const { meta, summary } of children) {
    for (const [key, value] of Object.entries(summary.facts ?? {})) {
      const op = opFor(meta.type, key);
      if (op === undefined || !takes(op, value)) continue;
      facts[key] = combine(op, facts[key], value);
    }
  }
  return facts;
}
