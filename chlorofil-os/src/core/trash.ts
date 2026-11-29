/**
 * Bins (spec 01-model §4, 02-card-types §4, 05-shell §4.6, §4.7, decision 159): the trash's data,
 * why a card cannot be trashed, archived, restored or deleted for good, where a restore puts it,
 * which trash items purge removes, the items a bin's view lists, and the types' `onDelete` hooks a
 * permanent delete runs. Pure apart from those hooks; purge takes `now` instead of reading a
 * clock. No framework.
 */
import { isPlainObject, jsonEqual } from "./jsonSchema";
import { type CardId, type CardNode, liveChildren, type WorkspaceState } from "./model";
import { selectPathEntries } from "./pathContext";
import {
  lockedRefusal,
  messageOf,
  NOT_DELETABLE,
  NOT_FOUND,
  type Refusal,
  refuse,
} from "./refusal";
import { arrivalProblem, binnedProblem, deleteBlocker, lockProblem, restoreBlocker } from "./rules";
import { dataValid, type DeletedCardInfo, getCardType } from "./registry";
import { selectInboundLinks } from "./links";
import { selectBacklinks } from "./refs";
import { type CardLayoutOptions, LAYOUT_NAMES, type LayoutName, layoutSpecProblem } from "./view";
import {
  selectArchiveOwner,
  selectBinItems,
  selectBinOf,
  selectDescendantCount,
  selectHomePath,
  selectInBin,
  selectNode,
  selectParent,
  selectPath,
  selectTrash,
} from "./selectors";
/**
 * The trash card's data (spec 02-card-types §4): items older than `retentionDays` are purged;
 * `layout` (with `layoutOptions`) shows the items in a shell layout instead of the bin's own list
 * (spec 03-views §3, decision 188).
 */
export interface TrashData {
  readonly retentionDays: number;
  readonly layout?: LayoutName;
  readonly layoutOptions?: CardLayoutOptions;
}

export const DEFAULT_RETENTION_DAYS = 30;
export const MAX_RETENTION_DAYS = 365;
const DAY_MS = 86_400_000;

/** An integer number of days from 1 to 365. */
export function isRetention(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= MAX_RETENTION_DAYS;
}

/**
 * Whether `data` is trash data: a retention, and when present a layout name and layout options
 * a children layout accepts.
 */
export function isTrashData(data: unknown): data is TrashData {
  if (!isPlainObject(data) || !isRetention(data["retentionDays"])) return false;
  const { layout, layoutOptions } = data;
  if (layout !== undefined && !LAYOUT_NAMES.some((name) => name === layout)) return false;
  return (
    layoutOptions === undefined ||
    layoutSpecProblem({ source: "children", layout: "grid", options: layoutOptions }) === undefined
  );
}

/** The trash's retention; the default while its data is invalid. */
function retentionOf(trash: CardNode): number {
  return isTrashData(trash.data) ? trash.data.retentionDays : DEFAULT_RETENTION_DAYS;
}

/** When `item` of `trash` is removed for good (ms since the epoch); NaN without a valid time. */
function purgeTime(trash: CardNode, item: CardNode): number {
  return Date.parse(item.binned?.at ?? "") + retentionOf(trash) * DAY_MS;
}

function notInTrash(cardId: CardId, reason: string): Refusal {
  return refuse("notInTrash", reason, { cardId });
}

/** A trash tool in a workspace without one (spec 05-shell §4.6). */
export const NO_TRASH = refuse("notFound", "This workspace has no trash");
const HOLDS_TRASH = refuse("intoItself", "This card holds the trash");
const EMPTY_FIRST = refuse("trashNotEmpty", "Empty the trash first");

/** `archive` with no archive owner above the card (spec 01-model §4). */
export function noArchive(cardId: CardId): Refusal {
  return refuse("noArchive", "No card above this one keeps an archive", { cardId });
}

/**
 * The `locked` refusal when `id`'s parent is locked: its child list is part of it (spec 01-model
 * §5).
 */
function parentLocked(tree: CardNode, id: CardId): Refusal | undefined {
  const parent = selectParent(tree, id);
  return parent && lockProblem(tree, parent.id) ? lockedRefusal(parent.id) : undefined;
}

/**
 * Why card `id` cannot be moved to the trash (spec 01-model §4), or true: no trash, the root, the
 * trash itself, a card already binned (`alreadyInTrash` / `alreadyArchived`), not deletable
 * (`notDeletable`, a lock on it), a card holding the trash, a locked parent.
 */
export function trashProblem(tree: CardNode, id: CardId): true | Refusal {
  const node = selectNode(tree, id);
  if (!node) return NOT_FOUND;
  const trash = selectTrash(tree);
  if (!trash) return NO_TRASH;
  if (id === tree.id || id === trash.id) return NOT_DELETABLE;
  const binned = binnedProblem(tree, id);
  if (binned) return binned;
  const blocked = deleteBlocker(tree, node);
  if (blocked) return blocked;
  if (selectPath(tree, trash.id).some((n) => n.id === id)) return HOLDS_TRASH;
  return parentLocked(tree, id) ?? true;
}

/**
 * Why card `id` cannot be archived (spec 01-model §4), or true: the root or a card with no archive
 * owner above it (`noArchive`), a card already binned (an owner's own archive items included), a
 * card holding the trash, a locked parent. `canDelete`, `controls.delete` and a lock on the card
 * itself do not apply: an archive is a bin operation, not a delete.
 */
export function archiveProblem(tree: CardNode, id: CardId): true | Refusal {
  if (!selectNode(tree, id)) return NOT_FOUND;
  const binned = binnedProblem(tree, id);
  if (binned) return binned;
  if (!selectArchiveOwner(tree, id)) return noArchive(id);
  const trash = selectTrash(tree);
  if (trash && selectPath(tree, trash.id).some((n) => n.id === id)) return HOLDS_TRASH;
  return parentLocked(tree, id) ?? true;
}

/**
 * Whether `id` is a bin item: a direct child of the trash card or an archived child of its owner.
 */
function isBinItem(tree: CardNode, id: CardId): boolean {
  return selectBinOf(tree, id) !== undefined;
}

/**
 * Where restoring bin item `id` puts it (spec 01-model §4): `binned.from` at `binned.index` among
 * its live children (clamped) when the card may arrive there (`arrivalProblem`: not gone, binned,
 * locked, closed, full or refusing the type), else the end of the bin owner (root for the trash,
 * the archive owner for an archive). The refusal when `id` is no bin item, when its bin lies in
 * another bin, when its subtree holds a `singleton` type that has a card outside the bins (no
 * fallback), or the owner's arrival refusal when the owner refuses it too. The card's own move
 * flags are not checked: a restore is not a move.
 */
export function restorePlace(
  tree: CardNode,
  id: CardId,
): { readonly parentId: CardId; readonly index: number } | Refusal {
  const node = selectNode(tree, id);
  if (!node) return NOT_FOUND;
  const holder = selectBinOf(tree, id);
  if (!holder) return notInTrash(id, "Only an item of a bin can be restored");
  const outer = binnedProblem(tree, holder.id);
  if (outer) return outer;
  const blocked = restoreBlocker(tree, node);
  if (blocked) return blocked;
  const { binned } = node;
  const from = binned && selectNode(tree, binned.from);
  if (binned && from && arrivalProblem(tree, from.id, node.type, true) === true) {
    return { parentId: from.id, index: Math.min(binned.index, liveChildren(from).length) };
  }
  const owner = node.binned?.bin === "archive" ? holder : tree;
  const fallback = arrivalProblem(tree, owner.id, node.type, true);
  return fallback === true ? { parentId: owner.id, index: liveChildren(owner).length } : fallback;
}

/**
 * Why `workspace.card.delete` refuses card `id` (spec 07-commands §5 bin rules), or true. A bin
 * item (trash or archive) always may go; otherwise a card that is not deletable (`deleteBlocker`);
 * with a trash, also anything but a bin item (`notInTrash`), or the trash itself while it holds
 * items.
 */
export function deleteProblem(tree: CardNode, id: CardId): true | Refusal {
  const node = selectNode(tree, id);
  if (!node) return NOT_FOUND;
  if (isBinItem(tree, id)) return true;
  const blocked = deleteBlocker(tree, node);
  if (blocked) return blocked;
  const trash = selectTrash(tree);
  if (!trash)
    return selectInBin(tree, id) ? notInTrash(id, "Only a bin item can be deleted") : true;
  if (id === trash.id) return trash.children.length > 0 ? EMPTY_FIRST : true;
  const bin = selectInBin(tree, id);
  if (bin) return notInTrash(id, `Only an item of the ${bin} can be deleted permanently`);
  return notInTrash(id, "Move it to the trash first");
}

/** Items of the trash whose `binned.at` + retention is at or before `now` (spec 05-shell §4.6). */
export function expiredItems(tree: CardNode, now: Date): CardId[] {
  const trash = selectTrash(tree);
  if (!trash) return [];
  return trash.children.filter((item) => purgeTime(trash, item) <= now.getTime()).map((c) => c.id);
}

/** One item of a bin as its view lists it (spec 03-views §1, DS §3.11). */
export type BinItem = Readonly<{
  id: CardId;
  title: string;
  type: string;
  /** ISO time it entered the bin. */
  at: string;
  /** Home path of where Restore puts it ("From …"); "" when it cannot be restored. */
  location: string;
  /**
   * Why Restore is refused (spec 05-shell §4.6: e.g. `singletonExists`); absent when it may run.
   */
  refusal?: Refusal;
  /** ISO time purge removes it; "" in an archive (no purge) or when `at` is not a time. */
  purgeAt: string;
  /** Cards inside it. */
  count: number;
  /** Cards outside the bin that reference it or link into it: they resolve `inBin` meanwhile. */
  refs: number;
}>;

const itemsByTree = new WeakMap<CardNode, Map<CardId, readonly BinItem[]>>();
const previousItems = new Map<CardId, readonly BinItem[]>();
const byTime = new WeakMap<CardNode, readonly CardNode[]>();

/** Cards outside any bin that reference `id` or link into its subtree. */
function outsideRefs(tree: CardNode, id: CardId): number {
  const holders = new Set([...selectInboundLinks(tree, id), ...selectBacklinks(tree, id)]);
  return [...holders].filter((holder) => !selectInBin(tree, holder)).length;
}

/**
 * The items of bin `binId` (the trash, an archive owner), newest first; the same array while they
 * are equal; empty for a card that is no bin. The order is kept per bin card, so an edit
 * elsewhere does not sort again.
 */
export function selectBinView(tree: CardNode, binId: CardId): readonly BinItem[] {
  let perBin = itemsByTree.get(tree);
  const cached = perBin?.get(binId);
  if (cached) return cached;
  const bin = selectNode(tree, binId);
  const trash = bin && bin === selectTrash(tree) ? bin : undefined;
  const at = (n: CardNode) => n.binned?.at ?? "";
  let order = bin && byTime.get(bin);
  if (bin && !order) {
    order = [...selectBinItems(tree, binId)].sort((a, b) => at(b).localeCompare(at(a)));
    byTime.set(bin, order);
  }
  const items = (order ?? []).map((item): BinItem => {
    const place = restorePlace(tree, item.id);
    const time = trash ? purgeTime(trash, item) : NaN;
    return {
      id: item.id,
      title: item.title,
      type: item.type,
      at: at(item),
      location: "parentId" in place ? selectHomePath(tree, place.parentId) : "",
      ...("parentId" in place ? {} : { refusal: place }),
      purgeAt: Number.isNaN(time) ? "" : new Date(time).toISOString(),
      count: selectDescendantCount(tree, item.id),
      refs: outsideRefs(tree, item.id),
    };
  });
  const previous = previousItems.get(binId);
  const next = previous && jsonEqual(previous, items) ? previous : items;
  previousItems.set(binId, next);
  if (!perBin) {
    perBin = new Map<CardId, readonly BinItem[]>();
    itemsByTree.set(tree, perBin);
  }
  perBin.set(binId, next);
  return next;
}

/** The trash's items as its view lists them (`selectBinView` of the trash); empty without one. */
export function selectTrashItems(tree: CardNode): readonly BinItem[] {
  const trash = selectTrash(tree);
  return trash ? selectBinView(tree, trash.id) : NO_ITEMS;
}

const NO_ITEMS: readonly BinItem[] = [];

/** A card a permanent delete removes, with the info its type's `onDelete` gets. */
export interface DeletedCard {
  readonly node: CardNode;
  readonly info: DeletedCardInfo;
}

/**
 * Every card of the subtrees `ids` in `state`, children first (spec 02-card-types §2.1), with its
 * info: `path` is root..parent at the time of the delete.
 */
export function deletedCards(state: WorkspaceState, ids: readonly CardId[]): DeletedCard[] {
  const out: DeletedCard[] = [];
  const walk = (node: CardNode) => {
    node.children.forEach(walk);
    const { id, type, title } = node;
    out.push({ node, info: { id, type, title, path: selectPathEntries(state, id) } });
  };
  for (const id of ids) {
    const node = selectNode(state.tree, id);
    if (node) walk(node);
  }
  return out;
}

/** An `onDelete` that threw or rejected (spec 02-card-types §2.1). */
export interface DeleteHookFailure {
  readonly card: DeletedCardInfo;
  readonly message: string;
}

const failureListeners = new Set<(failure: DeleteHookFailure) => void>();

/** Called for every failed `onDelete`, for the shell's announcement. Returns unsubscribe. */
export function onDeleteHookFailed(listener: (failure: DeleteHookFailure) => void): () => void {
  failureListeners.add(listener);
  return () => {
    failureListeners.delete(listener);
  };
}

function failed(card: DeletedCardInfo, error: unknown): void {
  console.error(error);
  const failure = { card, message: messageOf(error) };
  for (const listener of [...failureListeners]) listener(failure);
}

/**
 * Runs each card's `onDelete` in order (spec 02-card-types §2.1), for registered types with valid
 * data. A throw or a rejection is logged and reported; nothing is rolled back.
 */
export function runDeleteHooks(cards: readonly DeletedCard[]): void {
  for (const { node, info } of cards) {
    const def = getCardType(node.type);
    if (!def?.onDelete || !dataValid(def, node.data)) continue;
    try {
      const done = def.onDelete(node.data, info);
      if (done instanceof Promise) done.catch((error: unknown) => failed(info, error));
    } catch (error) {
      failed(info, error);
    }
  }
}
