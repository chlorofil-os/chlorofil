/**
 * Private data paths (spec 01-model §8, 06-persistence-sync §9.4, decision 165): JSON Pointers into
 * a card's `data` visible only to a grant level. Here the pure halves: removing paths from data,
 * which paths a role may not see, and whether a write changed one. Pure, no framework.
 */
import { isPlainObject, jsonEqual } from "./jsonSchema";
import type { Role } from "./model";

/** One private path of a type: a JSON Pointer into its data and the lowest role that sees it. */
export interface PrivatePath {
  readonly path: string;
  readonly level: "editor" | "owner";
}

/** The roles in order: a higher one may do all a lower one may. */
export const RANK: Readonly<Record<Role, number>> = { viewer: 1, editor: 2, owner: 3 };

/** Whether `value` is a JSON Pointer naming a value inside data (`/a/0/b`; not the whole data). */
function isDataPointer(value: unknown): value is string {
  return typeof value === "string" && /^(\/([^~/]|~[01])*)+$/.test(value);
}

/** Whether `value` is a valid `privatePaths` list (spec 02-card-types §2.1). */
export function isPrivatePaths(value: unknown): value is readonly PrivatePath[] {
  return (
    Array.isArray(value) &&
    value.every(
      (p) =>
        isPlainObject(p) &&
        isDataPointer(p["path"]) &&
        (p["level"] === "editor" || p["level"] === "owner") &&
        Object.keys(p).length === 2,
    )
  );
}

/** The reference tokens of a pointer, unescaped (`~1` → `/`, `~0` → `~`). */
function tokensOf(pointer: string): string[] {
  return pointer
    .split("/")
    .slice(1)
    .map((t) => t.replace(/~1/g, "/").replace(/~0/g, "~"));
}

/** `data` without the value at `tokens`; `data` itself when nothing is there. */
function without(data: unknown, tokens: readonly string[]): unknown {
  const [head, ...rest] = tokens;
  if (head === undefined) return data;
  if (Array.isArray(data)) {
    const list: readonly unknown[] = data;
    const at = /^(0|[1-9]\d*)$/.test(head) ? Number(head) : -1;
    if (at < 0 || at >= list.length) return list;
    if (rest.length === 0) return list.filter((_, i) => i !== at);
    const inner = without(list[at], rest);
    return inner === list[at] ? list : list.map((v, i) => (i === at ? inner : v));
  }
  if (!isPlainObject(data) || !Object.hasOwn(data, head)) return data;
  if (rest.length === 0) {
    const { [head]: _removed, ...kept } = data;
    return kept;
  }
  const inner = without(data[head], rest);
  return inner === data[head] ? data : { ...data, [head]: inner };
}

/** `data` with the value at every pointer of `paths` removed; `data` itself when none is there. */
export function stripPaths(data: unknown, paths: readonly PrivatePath[] | undefined): unknown {
  let out = data;
  for (const { path } of paths ?? []) out = without(out, tokensOf(path));
  return out;
}

/** The paths of `paths` a caller with `role` may not see (null = none); none without roles. */
export function hiddenPaths(
  paths: readonly PrivatePath[] | undefined,
  role: Role | null | undefined,
): readonly PrivatePath[] {
  if (role === undefined || !paths) return [];
  return paths.filter((p) => !role || RANK[role] < RANK[p.level]);
}

/** The value at `pointer` in `data`, undefined when absent. */
function valueAt(data: unknown, pointer: string): unknown {
  let at: unknown = data;
  for (const token of tokensOf(pointer)) {
    if (Array.isArray(at)) at = at[Number(token)];
    else if (isPlainObject(at) && Object.hasOwn(at, token)) at = at[token];
    else return undefined;
  }
  return at;
}

/**
 * The first of `hidden` whose value differs between `before` and `after` (a write of a private
 * path below its grant level, spec 01-model §8), else undefined.
 */
export function changedPath(
  hidden: readonly PrivatePath[],
  before: unknown,
  after: unknown,
): PrivatePath | undefined {
  return hidden.find((p) => !jsonEqual(valueAt(before, p.path), valueAt(after, p.path)));
}
