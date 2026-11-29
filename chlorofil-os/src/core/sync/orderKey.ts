/**
 * Fractional order keys (spec 06-persistence-sync §6), pure: digits `0-9A-Za-z` in ASCII order,
 * read as a base-62 fraction, never ending in `0`. Siblings sort by (orderKey, id), byte order.
 */

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Above this length a parent's children are re-keyed evenly (spec 06-persistence-sync §6). */
export const MAX_KEY_LENGTH = 64;

/** A digit's value; "" (past the end, padding) is 0. */
const value = (c: string) => DIGITS.indexOf(c);

/** A key between `a` and `b` (`b` null = +∞), `a < b`; the spec's `mid`. */
function mid(a: string, b: string | null): string {
  let i = 0;
  if (b !== null) while ((a.charAt(i) || "0") === b.charAt(i)) i++;
  const prefix = b === null ? "" : b.slice(0, i);
  const da = value(a.charAt(i));
  const db = b === null ? 62 : value(b.charAt(i));
  if (db - da > 1) return prefix + DIGITS.charAt((da + db) >> 1);
  if (b !== null && b.length > i + 1) return prefix + b.charAt(i);
  return prefix + DIGITS.charAt(da) + mid(a.slice(i + 1), null);
}

/**
 * A key strictly between `a` and `b` (null = open end), `a < b` (spec 06-persistence-sync §6
 * `keyBetween`).
 */
export function keyBetween(a: string | null, b: string | null): string {
  if (a === null) {
    if (b === null) return "V";
    const n = b.length - b.replace(/^0+/, "").length;
    const zeros = "0".repeat(n);
    const d = value(b.charAt(n));
    if (d >= 2) return zeros + DIGITS.charAt(d - 1);
    return b.length > n + 1 ? `${zeros}1` : `${zeros}0z`;
  }
  if (b === null) {
    const n = a.length - a.replace(/^z+/, "").length;
    return n === a.length ? `${a}1` : "z".repeat(n) + DIGITS.charAt(value(a.charAt(n)) + 1);
  }
  return mid(a, b);
}

/** Keys `"V"`, then each one after the last: an even re-key of `count` siblings. */
function evenKeys(count: number): string[] {
  const keys: string[] = [];
  for (let i = 0, key: string | null = null; i < count; i++)
    keys.push((key = keyBetween(key, null)));
  return keys;
}

/**
 * Keys for siblings `ids`, in order (spec 06-persistence-sync §6 "Reducer → keys"). `prior(id)` is
 * the key a child had under this same parent, else undefined. The longest run of children whose
 * prior keys are already in order keeps them (ties prefer the earlier children, so moving one card
 * changes only that card's key); every other child gets a key between its final neighbours. A key
 * that would exceed `MAX_KEY_LENGTH`, or no room between two equal kept keys, re-keys all of them
 * evenly.
 */
export function orderKeys(
  ids: readonly string[],
  prior: (id: string) => string | undefined,
): string[] {
  const n = ids.length;
  const keys = ids.map(prior);
  const after = (i: number, j: number) => {
    const a = keys[i] ?? "";
    const b = keys[j] ?? "";
    return a !== b ? a > b : (ids[i] ?? "") > (ids[j] ?? "");
  };
  const heads: number[] = [];
  const next: number[] = new Array<number>(n).fill(-1);
  for (let i = n - 1; i >= 0; i--) {
    if (keys[i] === undefined) continue;
    let lo = 0;
    let hi = heads.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (after(heads[m] ?? 0, i)) lo = m + 1;
      else hi = m;
    }
    next[i] = lo > 0 ? (heads[lo - 1] ?? -1) : -1;
    heads[lo] = i;
  }
  const kept = new Set<number>();
  for (let i = heads.at(-1) ?? -1; i >= 0; i = next[i] ?? -1) kept.add(i);
  const upper: (string | null)[] = new Array<string | null>(n).fill(null);
  for (let i = n - 1, bound: string | null = null; i >= 0; i--) {
    upper[i] = bound;
    if (kept.has(i)) bound = keys[i] ?? null;
  }
  const out: string[] = [];
  let previous: string | null = null;
  for (let i = 0; i < n; i++) {
    let key = kept.has(i) ? (keys[i] ?? null) : null;
    if (key === null) {
      const bound = upper[i] ?? null;
      if (previous !== null && bound !== null && previous >= bound) return evenKeys(n);
      key = keyBetween(previous, bound);
      if (key.length > MAX_KEY_LENGTH) return evenKeys(n);
    }
    out.push(key);
    previous = key;
  }
  return out;
}
