/**
 * Fractional order keys (spec 06-persistence-sync §6): `keyBetween` and the sibling re-key
 * `orderKeys`.
 */
import { describe, expect, it } from "vitest";
import { keyBetween, MAX_KEY_LENGTH, orderKeys } from "@/core/sync/orderKey";

/** A deterministic pseudo-random sequence in [0, 1) (mulberry32). */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("keyBetween (spec 06-persistence-sync §6)", () => {
  it("starts at V and steps around a key", () => {
    expect(keyBetween(null, null)).toBe("V");
    expect(keyBetween("V", null)).toBe("W");
    expect(keyBetween(null, "V")).toBe("U");
    expect(keyBetween("V", "W")).toBe("VV");
    expect(keyBetween("z", null)).toBe("z1");
    expect(keyBetween(null, "1")).toBe("0z");
  });

  it("stays strictly between its bounds and never ends in 0 over 500 random inserts", () => {
    const next = random(7);
    const keys: string[] = [];
    for (let i = 0; i < 500; i++) {
      const at = Math.floor(next() * (keys.length + 1));
      keys.splice(at, 0, keyBetween(keys[at - 1] ?? null, keys[at] ?? null));
    }
    expect(keys.every((k, i) => i === 0 || (keys[i - 1] ?? "") < k)).toBe(true);
    expect(keys.some((k) => k.endsWith("0"))).toBe(false);
  });

  it("grows by about one digit per insert at the same place", () => {
    let low = "V";
    const high = "W";
    for (let i = 0; i < 20; i++) low = keyBetween(low, high);
    expect(low.length).toBeLessThanOrEqual(22);
    expect(low < high).toBe(true);
  });
});

describe("orderKeys (spec 06-persistence-sync §6 'Reducer → keys')", () => {
  const priors = (keys: Readonly<Record<string, string>>) => (id: string) => keys[id];

  it("keys new siblings evenly", () => {
    expect(orderKeys(["a", "b", "c"], () => undefined)).toEqual(["V", "W", "X"]);
  });

  it("keeps keys that are already in order", () => {
    expect(orderKeys(["a", "b", "c"], priors({ a: "A", b: "B", c: "C" }))).toEqual(["A", "B", "C"]);
  });

  it("changes only the moved card's key", () => {
    const keys = orderKeys(["c", "a", "b"], priors({ a: "A", b: "B", c: "C" }));
    expect(keys.slice(1)).toEqual(["A", "B"]);
    expect((keys[0] ?? "") < "A").toBe(true);
  });

  it("puts a new card between its neighbours' keys", () => {
    const keys = orderKeys(["a", "n", "b"], priors({ a: "A", b: "B" }));
    expect(keys).toEqual(["A", keyBetween("A", "B"), "B"]);
  });

  it("re-keys evenly when two equal kept keys leave no room", () => {
    expect(orderKeys(["a", "n", "b"], priors({ a: "V", b: "V" }))).toEqual(["V", "W", "X"]);
  });

  it("re-keys evenly when a new key would exceed the maximum length", () => {
    const long = `V${"0".repeat(MAX_KEY_LENGTH - 2)}1`;
    expect(orderKeys(["a", "n", "b"], priors({ a: "V", b: long }))).toEqual(["V", "W", "X"]);
  });
});
