/**
 * References (spec 01-model §7, 04-facts-query §4, decision 151): a `{ ref: CardId }` value
 * anywhere in a card's data or summary facts names another card of the workspace. Ids are stable,
 * so a reference follows moves and needs no write; it resolves `inBin` while the target or an
 * ancestor is in a bin, `ok` again after a restore, `missing` once purged, and `noAccess` without a
 * grant on the target (L4). Backlinks list the holders. Pure selectors, memoised; no framework.
 */
import { selectRole } from "./access";
import { isPlainObject } from "./jsonSchema";
import { lastValueMap } from "./lastValues";
import type { CardId, CardNode, CardRef, WorkspaceState } from "./model";
import { cardRead, type CardRead } from "./query";
import { selectBinItem, selectBinOf, selectCardMeta, selectNode, selectSummary } from "./selectors";

/** A reference resolved (spec 04-facts-query §4). */
export type RefRead =
  | { readonly state: "ok"; readonly card: CardRead }
  | { readonly state: "inBin"; readonly cardId: CardId; readonly bin: CardId }
  | { readonly state: "missing"; readonly cardId: CardId }
  | { readonly state: "noAccess"; readonly cardId: CardId };

/**
 * Whether `value` is a reference: an object whose only key is `ref`, a string (spec 01-model §1.1).
 */
export function isCardRef(value: unknown): value is CardRef {
  return (
    isPlainObject(value) && typeof value["ref"] === "string" && Object.keys(value).length === 1
  );
}

const NO_REFS: readonly CardId[] = [];
const refsCache = new WeakMap<object, readonly CardId[]>();

/**
 * The ids `value` references, in document order, each once (an empty id is none); memoised per
 * object.
 */
export function refsIn(value: unknown): readonly CardId[] {
  if (typeof value !== "object" || value === null) return NO_REFS;
  const known = refsCache.get(value);
  if (known) return known;
  const found: CardId[] = [];
  const walk = (item: unknown) => {
    if (isCardRef(item)) {
      if (item.ref !== "" && !found.includes(item.ref)) found.push(item.ref);
    } else if (Array.isArray(item)) {
      item.forEach(walk);
    } else if (isPlainObject(item)) {
      Object.values(item).forEach(walk);
    }
  };
  walk(value);
  const refs = found.length === 0 ? NO_REFS : found;
  refsCache.set(value, refs);
  return refs;
}

/**
 * The references in a card's `data`, in document order, each once (spec 04-facts-query §4
 * `selectRefs`).
 */
export function selectRefs(node: CardNode): readonly CardId[] {
  return refsIn(node.data);
}

/** The references in card `id`'s data and then its summary facts, each once. */
export function selectCardRefs(tree: CardNode, id: CardId): readonly CardId[] {
  const node = selectNode(tree, id);
  if (!node) return NO_REFS;
  const own = refsIn(node.data);
  const facts = refsIn(selectSummary(tree, id).facts);
  if (facts.length === 0) return own;
  if (own.length === 0) return facts;
  return [...own, ...facts.filter((ref) => !own.includes(ref))];
}

const lastRef = lastValueMap<RefRead>();
const lastMissing = new Map<CardId, RefRead>();

/** `next`, or the card's previous resolution while it is equal (rule 3 of spec 03-views §1). */
function stable(id: CardId, next: RefRead, known: ReadonlyMap<CardId, RefRead>): RefRead {
  const prev = known.get(id);
  if (
    prev?.state === next.state &&
    (prev.state !== "ok" || (next.state === "ok" && prev.card === next.card)) &&
    (prev.state !== "inBin" || (next.state === "inBin" && prev.bin === next.bin))
  ) {
    return prev;
  }
  return next;
}

/**
 * Card `id` resolved in `tree` alone (no grants): what summaries see (`env.refs`, decision 152),
 * the same for every caller. A card absent from the tree is `missing`.
 */
export function resolveRefIn(tree: CardNode, id: CardId): RefRead {
  const meta = selectCardMeta(tree, id);
  if (!meta) {
    const missing = stable(id, { state: "missing", cardId: id }, lastMissing);
    lastMissing.set(id, missing);
    return missing;
  }
  const item = selectBinItem(tree, id);
  const bin = item && selectBinOf(tree, item.id)?.id;
  const next: RefRead =
    bin === undefined
      ? { state: "ok", card: cardRead(tree, id, meta) }
      : { state: "inBin", cardId: id, bin };
  const read = stable(id, next, lastRef);
  lastRef.set(id, read);
  return read;
}

const noAccess = new Map<CardId, RefRead>();

/**
 * A reference resolved for the session (spec 04-facts-query §4 `resolveRef`, `ctx.resolve`): as
 * `resolveRefIn`, and with roles (L4) `noAccess` for a target absent from the store or without a
 * grant (spec 06-persistence-sync §9.5). The read scope does not apply.
 */
export function resolveRef(state: WorkspaceState, ref: CardRef): RefRead {
  const id = ref.ref;
  if (state.sync?.access && (!selectNode(state.tree, id) || selectRole(state, id) === null)) {
    const read = noAccess.get(id) ?? { state: "noAccess", cardId: id };
    noAccess.set(id, read);
    return read;
  }
  return resolveRefIn(state.tree, id);
}

const NO_BACKLINKS: readonly CardId[] = [];
const backlinksCache = new WeakMap<CardNode, ReadonlyMap<CardId, readonly CardId[]>>();

/**
 * Cards whose data or facts hold a reference to `id`, link cards included, in tree order (spec
 * 01-model §2): unscoped, for the shell (delete dialogs, Settings). One map per tree, built in a
 * single walk.
 */
export function selectBacklinks(tree: CardNode, id: CardId): readonly CardId[] {
  let byTarget = backlinksCache.get(tree);
  if (!byTarget) {
    const map = new Map<CardId, CardId[]>();
    const walk = (node: CardNode) => {
      for (const target of selectCardRefs(tree, node.id)) {
        const holders = map.get(target);
        if (holders) holders.push(node.id);
        else map.set(target, [node.id]);
      }
      node.children.forEach(walk);
    };
    walk(tree);
    byTarget = map;
    backlinksCache.set(tree, map);
  }
  return byTarget.get(id) ?? NO_BACKLINKS;
}

/**
 * `value` with every reference whose target `to` maps re-pointed (spec 01-model §7 copy); the same
 * object when none is.
 */
export function repointRefs(value: unknown, to: (id: CardId) => CardId | undefined): unknown {
  if (isCardRef(value)) {
    const next = to(value.ref);
    return next === undefined || next === value.ref ? value : { ref: next };
  }
  if (Array.isArray(value)) {
    let out: unknown[] | undefined;
    value.forEach((item: unknown, i) => {
      const next = repointRefs(item, to);
      if (next !== item) (out ??= [...(value as unknown[])])[i] = next;
    });
    return out ?? value;
  }
  if (!isPlainObject(value)) return value;
  let out: Record<string, unknown> | undefined;
  for (const [key, item] of Object.entries(value)) {
    const next = repointRefs(item, to);
    if (next !== item) (out ??= { ...value })[key] = next;
  }
  return out ?? value;
}
