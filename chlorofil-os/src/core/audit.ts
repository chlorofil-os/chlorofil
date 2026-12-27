/**
 * Audit log and undo (spec 07-commands §7). Pure: the registry records an entry for every mutating
 * tool call that changed cards; undo turns the newest entry back into an `applyRecords` action.
 * Persisted per device by core/browser/storage.ts through the debounced save loop.
 */
import { isUiAction, type UiAction } from "./access";
import { snapshotOf, subtreeIds } from "./cardInfo";
import type { Caller } from "./commandTypes";
import { changedDockTabs } from "./dock";
import { isJsonValue, isPlainObject, jsonEqual, type JsonValue, stringProp } from "./jsonSchema";
import { type CardId, type CardNode, type CardSnapshot, ROOT_ID } from "./model";
import { selectBinOf, selectInBin, selectNode, selectTrash } from "./selectors";
import { createStore } from "./store";
import { parseTileSpan } from "./tiles";
import { cardFields, parseBinned, parseCapabilities } from "./validate";
import type { WorkspaceAction } from "./workspace";

/**
 * Source of a pre-approval that skipped the confirmation dialog (spec 07-commands §7.1, decision
 * 265).
 */
export type AuditApproval = "session" | "always" | "policy";

export interface AuditEntry {
  /** The call id (ToolEnv.callId). */
  readonly id: string;
  /** ISO time. */
  readonly at: string;
  readonly caller: Caller;
  readonly tool: string;
  readonly args: JsonValue;
  /** Touched cards before the call (absent = created). */
  readonly before: readonly CardSnapshot[];
  /** Touched cards after it (absent = deleted). */
  readonly after: readonly CardSnapshot[];
  /** Id of the `workspace.undo` entry that reversed it; cleared when that undo is redone. */
  readonly undoneBy?: string;
  /** On a `workspace.undo` entry: id of the `workspace.redo` entry that reversed it. */
  readonly redoneBy?: string;
  /** Pre-approval source when the confirmation dialog was skipped (decision 265). */
  readonly approval?: AuditApproval;
}

export const UNDO_TOOL = "workspace.undo";
export const REDO_TOOL = "workspace.redo";
export const MAX_AUDIT_ENTRIES = 200;
/**
 * Serialised size limit, counted as `JSON.stringify(entries).length` (spec 07-commands §7: 1MB).
 */
export const MAX_AUDIT_LENGTH = 1_048_576;
const COALESCE_MS = 1000;
/**
 * Calls of these tools on the same card by the same caller within 1s are one entry (spec
 * 07-commands §7).
 */
const COALESCING_TOOLS: ReadonlySet<string> = new Set(["workspace.card.setData"]);

export const CHANGED_SINCE = "Changed since; cannot undo";

/* -------------------------------------------------------------------------- */
/* What an action touched                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Cards whose snapshots an accepted action changed (spec 07-commands §7): the renamed, created,
 * moved, trashed, archived or restored card (ids from the action); for `delete` the whole subtree;
 * for `copy` every copied card (the copy of the source and everything inside it); for `dock` and
 * `undock` the tab's link, created or deleted (§5.3, decision 247). A dock tab that goes with the
 * card it shows counts with it, so undo brings both back. UI-only actions
 * and `replaceWorkspace` (import, not undoable) touch no card and are not logged, nor are cards
 * that were in a bin when deleted, or the trash itself: a permanent delete is not undoable (spec
 * 02-card-types §4, 05-shell §4.6).
 */
export function touchedBy(action: WorkspaceAction, before: CardNode, after: CardNode): CardId[] {
  if (isUiAction(action)) return [];
  const tabs = changedDockTabs(before, after);
  if (action.type === "dock" || action.type === "undock") return tabs;
  const cards = touchedCards(action, before, after);
  return cards.length === 0 ? [] : [...new Set([...cards, ...tabs])];
}

/** The cards themselves an action other than a UI or dock one changed (`touchedBy`). */
function touchedCards(
  action: Exclude<WorkspaceAction, UiAction | { type: "dock" | "undock" }>,
  before: CardNode,
  after: CardNode,
): CardId[] {
  switch (action.type) {
    case "rename":
    case "setData":
    case "setTile":
      return [action.id];
    case "runCardAction":
      return [...action.ids];
    case "addChild":
      return selectNode(after, action.id) && !selectNode(before, action.id) ? [action.id] : [];
    case "delete":
      return selectInBin(before, action.id) ||
        selectBinOf(before, action.id) ||
        selectTrash(before)?.id === action.id
        ? []
        : subtreeIds(before, action.id);
    case "move":
    case "trash":
    case "archive":
    case "restore":
      return [action.id];
    case "copy": {
      const created = Object.hasOwn(action.ids, action.id) ? action.ids[action.id] : undefined;
      return created === undefined ? [] : subtreeIds(after, created);
    }
    case "applyRecords":
      return [
        ...action.upserts.map((r) => r.id),
        ...action.deletes.flatMap((id) => (selectInBin(before, id) ? [] : subtreeIds(before, id))),
      ];
    case "replaceWorkspace":
      return [];
  }
}

export function snapshotsOf(tree: CardNode, ids: Iterable<CardId>): CardSnapshot[] {
  return [...ids].flatMap((id) => snapshotOf(tree, id) ?? []);
}

/* -------------------------------------------------------------------------- */
/* Undo                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The newest entry that can still be undone: not undone, and not itself an undo or a redo (spec
 * 07-commands §7).
 */
export function newestUndoable(entries: readonly AuditEntry[]): AuditEntry | undefined {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (!entry || entry.undoneBy !== undefined) continue;
    if (entry.tool !== UNDO_TOOL && entry.tool !== REDO_TOOL) return entry;
  }
  return undefined;
}

/** What `workspace.redo` reverses: an undo of this device and the entry it undid. */
export interface Redoable {
  readonly undo: AuditEntry;
  readonly entry: AuditEntry;
}

/**
 * The newest undo that can still be redone, with the entry it undid (spec 07-commands §7.2,
 * decision 284): no change other than undos and redos was recorded after it, and it is not
 * redone. Undos are redone newest first, so the entries return in the order they were undone.
 */
export function newestRedoable(entries: readonly AuditEntry[]): Redoable | undefined {
  for (let i = entries.length - 1; i >= 0; i--) {
    const undo = entries[i];
    if (!undo || undo.tool === REDO_TOOL) continue;
    if (undo.tool !== UNDO_TOOL) return undefined;
    if (undo.redoneBy !== undefined) continue;
    const entry = entries.find((e) => e.undoneBy === undo.id);
    if (entry) return { undo, entry };
  }
  return undefined;
}

/**
 * The action that reverses `entry`, or `CHANGED_SINCE` if any card it touched changed after it
 * (locally or by another tab): every `after` snapshot must still hold, cards it deleted must
 * still be gone, and cards it created must not have gained children since.
 */
export function planUndo(entry: AuditEntry, tree: CardNode): WorkspaceAction | string {
  for (const record of entry.after) {
    const current = snapshotOf(tree, record.id);
    if (!current || !jsonEqual(current, record)) return CHANGED_SINCE;
  }
  const afterIds = new Set(entry.after.map((r) => r.id));
  const beforeIds = new Set(entry.before.map((r) => r.id));
  if (entry.before.some((r) => !afterIds.has(r.id) && selectNode(tree, r.id))) {
    return CHANGED_SINCE;
  }
  const created = entry.after.filter((r) => !beforeIds.has(r.id));
  const deletes = new Set(created.map((r) => r.id));
  if (created.some((r) => selectNode(tree, r.id)?.children.some((c) => !deletes.has(c.id)))) {
    return CHANGED_SINCE;
  }
  const tops = created.filter((r) => r.parentId === null || !deletes.has(r.parentId));
  return { type: "applyRecords", upserts: entry.before, deletes: tops.map((r) => r.id) };
}

/**
 * The action that applies undone `entry` again (decision 284), or `CHANGED_SINCE`: the undo of
 * the entry read backwards, so every `before` snapshot must still hold, cards the entry created
 * must still be gone and cards it deleted must not have gained children since the undo.
 */
export function planRedo(entry: AuditEntry, tree: CardNode): WorkspaceAction | string {
  return planUndo({ ...entry, before: entry.after, after: entry.before }, tree);
}

/* -------------------------------------------------------------------------- */
/* Card history                                                               */
/* -------------------------------------------------------------------------- */

/** One change of a card's history (spec 07-commands §7.3, decision 162). */
export interface CardHistoryEntry {
  /** The audit entry id, or a backend `CardVersion.rev`. */
  readonly id: string;
  readonly at: string;
  /** The principal who made it, when known. */
  readonly by?: string;
  readonly caller: Caller;
  readonly tool: string;
  readonly cards: readonly { readonly id: CardId; readonly title: string }[];
  readonly changes: readonly { readonly cardId: CardId; readonly fields: readonly string[] }[];
}

/** The fields history reports changed: the merge fields, `place`, and `created` / `deleted`. */
const HISTORY_FIELDS = ["title", "autoTitle", "data", "capabilities", "tile", "binned"] as const;

/** What changed on one card between its two snapshots (either may be absent). */
export function changedFields(
  before: CardSnapshot | undefined,
  after: CardSnapshot | undefined,
): string[] {
  if (!before) return ["created"];
  if (!after) return ["deleted"];
  const fields: string[] = HISTORY_FIELDS.filter((f) => !jsonEqual(before[f], after[f]));
  if (before.parentId !== after.parentId || before.index !== after.index) fields.push("place");
  return fields;
}

/**
 * The cards a history of `cardId` covers: the card, with `subtree` also every card now inside it
 * and any recorded card whose recorded parent is one of those (cards since deleted).
 */
function coveredBy(
  tree: CardNode,
  entries: readonly AuditEntry[],
  cardId: CardId,
  subtree: boolean,
): ReadonlySet<CardId> {
  const ids = new Set(subtree ? subtreeIds(tree, cardId) : [cardId]);
  if (!subtree) return ids;
  for (let grown = true; grown; ) {
    grown = false;
    for (const entry of entries) {
      for (const r of [...entry.before, ...entry.after]) {
        if (!ids.has(r.id) && r.parentId !== null && ids.has(r.parentId)) {
          ids.add(r.id);
          grown = true;
        }
      }
    }
  }
  return ids;
}

/**
 * Card `cardId`'s history from the local audit log (spec 07-commands §7.3): every entry that
 * touched it (with `subtree`, a card inside it), newest first, at most `limit`; who (`by`, the
 * principal of the change's stamp), when, the tool and caller, and what changed per card. Undone
 * entries and undos are listed too: they are versions.
 */
export function cardHistory(
  entries: readonly AuditEntry[],
  tree: CardNode,
  cardId: CardId,
  subtree: boolean,
  limit: number,
): CardHistoryEntry[] {
  const covered = coveredBy(tree, entries, cardId, subtree);
  const out: CardHistoryEntry[] = [];
  for (let i = entries.length - 1; i >= 0 && out.length < limit; i--) {
    const entry = entries[i];
    if (!entry) continue;
    const before = new Map(entry.before.map((r) => [r.id, r]));
    const after = new Map(entry.after.map((r) => [r.id, r]));
    const ids = [...new Set([...before.keys(), ...after.keys()])].filter((id) => covered.has(id));
    if (ids.length === 0) continue;
    const by = entry.after.find((r) => ids.includes(r.id))?.updatedBy;
    out.push({
      id: entry.id,
      at: entry.at,
      ...(by === undefined ? {} : { by }),
      caller: entry.caller,
      tool: entry.tool,
      cards: ids.map((id) => ({ id, title: (after.get(id) ?? before.get(id))?.title ?? "" })),
      changes: ids.map((id) => ({
        cardId: id,
        fields: changedFields(before.get(id), after.get(id)),
      })),
    });
  }
  return out;
}

/** The fields a history restore writes (spec 07-commands §7.3): not the place, not the bin. */
export type VersionFields = Pick<CardSnapshot, "title" | "autoTitle" | "data" | "capabilities">;

/**
 * Card `cardId`'s fields after audit entry `entryId` (spec 07-commands §7.3); a string naming why
 * there are none: the entry is unknown, did not touch the card, or deleted it.
 */
export function versionAfter(
  entries: readonly AuditEntry[],
  cardId: CardId,
  entryId: string,
): VersionFields | string {
  const entry = entries.find((e) => e.id === entryId);
  if (!entry) return `No history entry ${entryId}`;
  const record = entry.after.find((r) => r.id === cardId);
  if (record) return record;
  return entry.before.some((r) => r.id === cardId)
    ? "That change deleted the card"
    : "That change did not touch this card";
}

/**
 * The `applyRecords` that writes `version` to live card `cardId` as a new version (spec 07-commands
 * §7.3): its current snapshot with the version's title, `autoTitle`, data and capabilities; its
 * place and bin stay. Undefined when the card is gone or already holds those values.
 */
export function planRestore(
  tree: CardNode,
  cardId: CardId,
  version: VersionFields,
): CardSnapshot | undefined {
  const current = snapshotOf(tree, cardId);
  if (!current) return undefined;
  const next: CardSnapshot = {
    ...current,
    title: version.title,
    autoTitle: version.autoTitle,
    data: version.data,
    capabilities: version.capabilities,
  };
  return jsonEqual(next, current) ? undefined : next;
}

/* -------------------------------------------------------------------------- */
/* The log                                                                    */
/* -------------------------------------------------------------------------- */

export interface AuditLog {
  /** Oldest first. A new array after every change. */
  readonly getEntries: () => readonly AuditEntry[];
  /** `subscribe`-shaped; the listener gets no argument: read `getEntries()`. */
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * Appends `entry`, or merges it into the last entry (`setData` coalescing, spec 07-commands §7),
   * and returns the id it is stored under: the last entry's when merged. Undefined if the size
   * limit dropped it.
   */
  readonly record: (entry: AuditEntry) => string | undefined;
  readonly markUndone: (id: string, by: string) => void;
  /** Marks undo entry `undoId` redone by `by`; the entry it undid is undoable again. */
  readonly markRedone: (undoId: string, by: string) => void;
  /** Empties the log (the workspace it described was replaced). */
  readonly clear: () => void;
}

type AuditAction =
  | { type: "record"; entry: AuditEntry }
  | { type: "markUndone"; id: string; by: string }
  | { type: "markRedone"; undoId: string; by: string }
  | { type: "clear" };

/**
 * Coalescing keeps the first `before` and the last entry's id (other tabs may already have stored
 * it, `mergeEntries`); the 1s span rolls, so continuous typing is one step.
 */
function auditReducer(entries: readonly AuditEntry[], action: AuditAction): readonly AuditEntry[] {
  switch (action.type) {
    case "record": {
      const { entry } = action;
      const last = entries.at(-1);
      if (last && coalesces(last, entry)) {
        const merged: AuditEntry = { ...last, at: entry.at, args: entry.args, after: entry.after };
        return limitEntries([...entries.slice(0, -1), merged]);
      }
      return limitEntries([...entries, entry]);
    }
    case "markUndone": {
      if (!entries.some((e) => e.id === action.id && e.undoneBy === undefined)) return entries;
      return entries.map((e) => (e.id === action.id ? { ...e, undoneBy: action.by } : e));
    }
    case "markRedone": {
      const undo = entries.find((e) => e.id === action.undoId);
      if (undo?.tool !== UNDO_TOOL || undo.redoneBy !== undefined) return entries;
      return entries.map((e) =>
        e.id === action.undoId ? { ...e, redoneBy: action.by } : withoutUndo(e, action.undoId),
      );
    }
    case "clear":
      return entries.length === 0 ? entries : [];
  }
}

/** `entry` no longer undone when undo `undoId` undid it; the same object otherwise. */
function withoutUndo(entry: AuditEntry, undoId: string): AuditEntry {
  if (entry.undoneBy !== undoId) return entry;
  const { undoneBy: _undoneBy, ...rest } = entry;
  return rest;
}

function coalesces(last: AuditEntry, next: AuditEntry): boolean {
  return (
    COALESCING_TOOLS.has(next.tool) &&
    last.tool === next.tool &&
    last.caller === next.caller &&
    last.undoneBy === undefined &&
    stringProp(last.args, "cardId") !== undefined &&
    stringProp(last.args, "cardId") === stringProp(next.args, "cardId") &&
    Date.parse(next.at) - Date.parse(last.at) <= COALESCE_MS
  );
}

/** Store-backed (core/store.ts): same snapshot/subscribe contract as the workspace store. */
export function createAuditLog(initial: readonly AuditEntry[] = []): AuditLog {
  const store = createStore(auditReducer, limitEntries(initial));
  return {
    getEntries: store.getState,
    subscribe: (listener) => store.subscribe(() => listener()),
    record: (entry) => {
      const last = store.getState().at(-1);
      const id = last && coalesces(last, entry) ? last.id : entry.id;
      store.dispatch({ type: "record", entry });
      return store.getState().some((e) => e.id === id) ? id : undefined;
    },
    markUndone: (id, by) => store.dispatch({ type: "markUndone", id, by }),
    markRedone: (undoId, by) => store.dispatch({ type: "markRedone", undoId, by }),
    clear: () => store.dispatch({ type: "clear" }),
  };
}

/* -------------------------------------------------------------------------- */
/* Size limits and merging                                                    */
/* -------------------------------------------------------------------------- */

/** Serialised length per entry object, so the 1MB check does not re-serialise the whole log. */
const lengths = new WeakMap<AuditEntry, number>();

function serialisedLength(entry: AuditEntry): number {
  let length = lengths.get(entry);
  if (length === undefined) {
    length = JSON.stringify(entry).length;
    lengths.set(entry, length);
  }
  return length;
}

/**
 * Drops the oldest entries until ≤ 200 remain and `JSON.stringify(entries).length` ≤ 1MB
 * (`[`, `]`, and a comma between entries). A single entry over the limit is dropped too.
 */
export function limitEntries(entries: readonly AuditEntry[]): readonly AuditEntry[] {
  let start = Math.max(0, entries.length - MAX_AUDIT_ENTRIES);
  let total = 2;
  for (let i = entries.length - 1; i >= start; i--) {
    const entry = entries[i];
    if (!entry) continue;
    total += serialisedLength(entry) + (i < entries.length - 1 ? 1 : 0);
    if (total > MAX_AUDIT_LENGTH) {
      start = i + 1;
      break;
    }
  }
  return start === 0 ? entries : entries.slice(start);
}

/**
 * Union of two logs of the same device (two tabs share one key), by id. An entry undone in
 * either copy stays undone, and an undo redone in either copy stays redone: the entry it undid
 * is then not undone, whichever copy it comes from. Ordered by time, then limited; entries with
 * the same time keep their recording order (stored first, then this tab's new ones; the sort is
 * stable).
 */
export function mergeEntries(
  stored: readonly AuditEntry[],
  mine: readonly AuditEntry[],
): readonly AuditEntry[] {
  const byId = new Map(stored.map((e) => [e.id, e]));
  for (const entry of mine) {
    const other = byId.get(entry.id);
    const marked =
      other !== undefined &&
      ((other.undoneBy !== undefined && entry.undoneBy === undefined) ||
        (other.redoneBy !== undefined && entry.redoneBy === undefined));
    byId.set(entry.id, marked ? other : entry);
  }
  const redone = new Set(
    [...byId.values()].filter((e) => e.redoneBy !== undefined).map((e) => e.id),
  );
  const merged = [...byId.values()]
    .map((e) =>
      e.undoneBy !== undefined && redone.has(e.undoneBy) ? withoutUndo(e, e.undoneBy) : e,
    )
    .sort((a, b) => a.at.localeCompare(b.at));
  return limitEntries(merged);
}

/* -------------------------------------------------------------------------- */
/* Load-time validation                                                       */
/* -------------------------------------------------------------------------- */

const CALLER_PATTERN = /^(ui|assistant|external|iframe:.+|card:.+)$/;

function isCaller(value: unknown): value is Caller {
  return typeof value === "string" && CALLER_PATTERN.test(value);
}

/** A stored snapshot; every field required, as on workspace load (`cardFields`). */
function parseSnapshot(value: unknown): CardSnapshot | undefined {
  if (!isPlainObject(value)) return undefined;
  const { id, parentId, index, title, capabilities } = value;
  if (typeof id !== "string" || typeof title !== "string") return undefined;
  if (parentId !== null && typeof parentId !== "string") return undefined;
  if (parentId === null && id !== ROOT_ID) return undefined;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0) return undefined;
  const fields = cardFields(value);
  if (typeof fields === "string" || !isJsonValue(fields.data)) return undefined;
  const caps = parseCapabilities(capabilities);
  if (typeof caps === "string") return undefined;
  const binned = value["binned"] === undefined ? undefined : parseBinned(value["binned"]);
  if (typeof binned === "string") return undefined;
  const tile = value["tile"] === undefined ? undefined : parseTileSpan(value["tile"]);
  if (typeof tile === "string") return undefined;
  return {
    id,
    parentId,
    index,
    title,
    ...fields,
    capabilities: caps,
    ...(tile ? { tile } : {}),
    ...(binned ? { binned } : {}),
  };
}

function parseSnapshots(value: unknown): CardSnapshot[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const list = value.map(parseSnapshot);
  return list.every((s) => s !== undefined) ? list : undefined;
}

const APPROVALS: readonly unknown[] = ["session", "always", "policy"];

/** Validates a parsed stored log; never throws. Every entry must be well-formed. */
export function parseAuditLog(raw: unknown): AuditEntry[] | string {
  if (!Array.isArray(raw)) return "audit log is not an array";
  const entries: AuditEntry[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) return "an audit entry is not an object";
    const { id, at, caller, tool, args, before, after, undoneBy, redoneBy, approval } = item;
    if (typeof id !== "string" || typeof at !== "string" || typeof tool !== "string") {
      return "an audit entry has no id, time or tool";
    }
    if (!isCaller(caller)) return `audit entry ${id} has an unknown caller`;
    if (!isJsonValue(args)) return `audit entry ${id} has non-JSON args`;
    const beforeList = parseSnapshots(before);
    const afterList = parseSnapshots(after);
    if (!beforeList || !afterList) return `audit entry ${id} has invalid snapshots`;
    if (undoneBy !== undefined && typeof undoneBy !== "string") {
      return `audit entry ${id} has an invalid undoneBy`;
    }
    if (redoneBy !== undefined && typeof redoneBy !== "string") {
      return `audit entry ${id} has an invalid redoneBy`;
    }
    if (approval !== undefined && !APPROVALS.includes(approval)) {
      return `audit entry ${id} has an invalid approval`;
    }
    entries.push({
      id,
      at,
      caller,
      tool,
      args,
      before: beforeList,
      after: afterList,
      ...(undoneBy === undefined ? {} : { undoneBy }),
      ...(redoneBy === undefined ? {} : { redoneBy }),
      ...(approval === undefined ? {} : { approval: approval as AuditApproval }),
    });
  }
  return entries;
}
