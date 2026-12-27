/**
 * Undo and history tools (spec 07-commands §5, spec 07-commands §7): `workspace.undo` reverses the
 * newest undoable audit entry (with `entryId`, only while that entry is the newest);
 * `workspace.redo` applies the entry the newest undo reversed again (decision 284);
 * `workspace.history.list` lists entries with the cards they touched and whether Undo would reverse
 * them now. A scoped caller only sees and undoes changes within its scope. Card history (§7.3,
 * decision 162): `workspace.card.history` lists who changed a card (or its subtree), when and what,
 * from the backend's feature `history` when it serves one, else this device's audit log;
 * `workspace.card.history.restore` writes a version's title, `autoTitle`, data and capabilities
 * back as a new, logged and undoable version.
 */
import {
  type AuditEntry,
  type AuditLog,
  CHANGED_SINCE,
  type CardHistoryEntry,
  cardHistory,
  newestRedoable,
  newestUndoable,
  planRedo,
  planRestore,
  planUndo,
  REDO_TOOL,
  type VersionFields,
  versionAfter,
} from "../audit";
import type { CommandRegistry, ToolEnv } from "../commandTypes";
import { isDockCardId } from "../dock";
import { isLinkData } from "../links";
import { ToolError } from "../toolResults";
import type { CardId, WorkspaceState } from "../model";
import { isRefusal, NOT_FOUND, type Refusal, refuse } from "../refusal";
import { dataValid, getCardType } from "../registry";
import { editProblem, invalidData } from "../rules";
import { selectNode } from "../selectors";
import { CARD_ID, commit, MUTATING, NO_ARGS, READ_ONLY } from "./common";

/**
 * The backend's card history (feature `history`, spec 06-persistence-sync §11), as the adapter
 * offers it: on while `available`; `list` newest first; `version` the fields of version `rev`
 * (undefined when the backend no longer has it).
 */
export interface ServerHistory {
  readonly available: () => boolean;
  readonly list: (
    cardId: CardId,
    subtree: boolean,
    limit: number,
  ) => Promise<readonly CardHistoryEntry[]>;
  readonly version: (cardId: CardId, rev: string) => Promise<VersionFields | undefined>;
}

/** `structuredContent` of `workspace.card.history`. */
export const CARD_HISTORY_OUTPUT = {
  type: "object",
  properties: {
    entries: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          at: { type: "string" },
          by: { type: "string" },
          caller: { type: "string" },
          tool: { type: "string" },
          cards: {
            type: "array",
            items: {
              type: "object",
              properties: { id: { type: "string" }, title: { type: "string" } },
              required: ["id", "title"],
            },
          },
          changes: {
            type: "array",
            items: {
              type: "object",
              properties: {
                cardId: { type: "string" },
                fields: { type: "array", items: { type: "string" } },
              },
              required: ["cardId", "fields"],
            },
          },
        },
        required: ["id", "at", "caller", "tool", "cards", "changes"],
      },
    },
  },
  required: ["entries"],
} as const;

/** `structuredContent` of `workspace.card.history.restore`: the card and whether it changed. */
export const HISTORY_RESTORE_OUTPUT = {
  type: "object",
  properties: { id: { type: "string" }, restored: { type: "boolean" } },
  required: ["id", "restored"],
} as const;

/** `invalidArguments` naming why `entryId` gives no version of the card. */
function noVersion(details: string): Refusal {
  return refuse("invalidArguments", `Invalid arguments: ${details}`, { details });
}

/** Why card `cardId` cannot take an older version in `state`: gone, in a bin or locked. */
function restorable({ tree }: WorkspaceState, cardId: CardId): true | Refusal {
  if (!selectNode(tree, cardId)) return NOT_FOUND;
  return editProblem(tree, cardId);
}

/**
 * Writes `version` to card `cardId` as one `applyRecords` (logged, undoable), checked and placed on
 * the store's state now: the version may have been loaded meanwhile (decision 304).
 */
function writeVersion(env: ToolEnv, cardId: CardId, version: VersionFields) {
  const state = env.current();
  const allowed = restorable(state, cardId);
  if (isRefusal(allowed)) throw new ToolError(allowed);
  const node = selectNode(state.tree, cardId);
  if (!node) throw new ToolError(NOT_FOUND);
  const def = getCardType(node.type);
  if (def && !dataValid(def, version.data)) throw new ToolError(invalidData(def));
  const record = planRestore(state.tree, cardId, version);
  if (!record) return { id: cardId, restored: false };
  commit(
    env,
    { type: "applyRecords", upserts: [record], deletes: [], stamp: env.stamp() },
    "The version could not be restored",
    state,
  );
  return { id: cardId, restored: true };
}

/** `structuredContent` of `workspace.undo`: the entry undone, with its tool's title. */
export const UNDO_OUTPUT = {
  type: "object",
  properties: {
    undid: {
      type: "object",
      properties: { id: { type: "string" }, tool: { type: "string" }, title: { type: "string" } },
      required: ["id", "tool", "title"],
    },
  },
  required: ["undid"],
} as const;

/** `structuredContent` of `workspace.redo`: the entry applied again, with its tool's title. */
export const REDO_OUTPUT = {
  type: "object",
  properties: {
    redid: {
      type: "object",
      properties: { id: { type: "string" }, tool: { type: "string" }, title: { type: "string" } },
      required: ["id", "tool", "title"],
    },
  },
  required: ["redid"],
} as const;

const NOTHING_TO_UNDO = refuse("nothingToUndo", "Nothing to undo");
const NOTHING_TO_REDO = refuse("nothingToRedo", "Nothing to redo");
const CHANGED = refuse("changedSince", CHANGED_SINCE);
const CHANGED_REDO = refuse("changedSince", "Changed since; cannot redo");
const NOT_NEWEST = refuse("notNewest", "A newer change must be undone first");

/**
 * Every card `entry` touched lies in the caller's scope (spec 07-commands §4); always true without
 * a scope. A card no longer in the tree counts by its nearest recorded ancestor that still exists,
 * a dock tab by the card it shows (decision 247).
 */
function entryInScope(entry: AuditEntry, env: ToolEnv): boolean {
  if (env.scope === undefined) return true;
  const records = new Map([...entry.before, ...entry.after].map((r) => [r.id, r]));
  const covered = (id: CardId, depth: number): boolean => {
    if (selectNode(env.state.tree, id)) return env.inScope(id);
    const parentId = records.get(id)?.parentId;
    if (parentId === undefined || parentId === null || depth > records.size) return false;
    return covered(parentId, depth + 1);
  };
  const cards = [...records.values()].map((r) =>
    r.parentId !== null && isDockCardId(r.parentId) && isLinkData(r.data)
      ? r.data.target.ref
      : r.id,
  );
  return cards.every((id) => covered(id, 0));
}

/**
 * Registers the tools; returns their unregister functions. `server` gives the backend's card
 * history while the mount has one.
 */
export function registerHistoryTools(
  registry: CommandRegistry,
  audit: AuditLog,
  server: () => ServerHistory | undefined = () => undefined,
): (() => void)[] {
  const remote = () => {
    const source = server();
    return source?.available() ? source : undefined;
  };
  const toolTitle = (name: string) =>
    registry.listTools("ui").find((t) => t.name === name)?.title ?? name;
  return [
    registry.register({
      name: "workspace.undo",
      title: "Undo",
      description:
        "Reverses the newest change made on this device that is not undone yet, unless a card it touched changed since. With entryId, only when that history entry is the newest. workspace.redo applies it again.",
      inputSchema: {
        type: "object",
        properties: { entryId: { type: "string", minLength: 1, maxLength: 128 } },
        additionalProperties: false,
      },
      outputSchema: UNDO_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      sync: true,
      canCall: ({ entryId }, env) => {
        const entry = newestUndoable(audit.getEntries());
        if (!entry) return NOTHING_TO_UNDO;
        if (entryId !== undefined && entry.id !== entryId) return NOT_NEWEST;
        if (!entryInScope(entry, env)) {
          return refuse("undoOutsideScope", "The newest change touches cards outside scope");
        }
        const plan = planUndo(entry, env.state.tree);
        return typeof plan === "string" ? CHANGED : true;
      },
      handler: (_args, env) => {
        const entry = newestUndoable(audit.getEntries());
        if (!entry) throw new ToolError(NOTHING_TO_UNDO);
        const action = planUndo(entry, env.state.tree);
        if (typeof action === "string") throw new ToolError(CHANGED);
        commit(env, action, CHANGED);
        audit.markUndone(entry.id, env.callId);
        return { undid: { id: entry.id, tool: entry.tool, title: toolTitle(entry.tool) } };
      },
      _meta: { "chlorofil/action": "applyRecords", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: REDO_TOOL,
      title: "Redo",
      description:
        "Applies again the change the newest undo of this device reversed, unless a change other than an undo or a redo was made since or a card it touched changed. Repeated, it applies the undone changes again in the order they were undone.",
      inputSchema: NO_ARGS,
      outputSchema: REDO_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      sync: true,
      canCall: (_args, env) => {
        const redoable = newestRedoable(audit.getEntries());
        if (!redoable) return NOTHING_TO_REDO;
        if (!entryInScope(redoable.entry, env)) {
          return refuse("undoOutsideScope", "The undone change touches cards outside scope");
        }
        return typeof planRedo(redoable.entry, env.state.tree) === "string" ? CHANGED_REDO : true;
      },
      handler: (_args, env) => {
        const redoable = newestRedoable(audit.getEntries());
        if (!redoable) throw new ToolError(NOTHING_TO_REDO);
        const action = planRedo(redoable.entry, env.state.tree);
        if (typeof action === "string") throw new ToolError(CHANGED_REDO);
        commit(env, action, CHANGED_REDO);
        audit.markRedone(redoable.undo.id, env.callId);
        const { id, tool } = redoable.entry;
        return { redid: { id, tool, title: toolTitle(tool) } };
      },
      _meta: { "chlorofil/action": "applyRecords", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "workspace.history.list",
      title: "List history",
      description:
        "The newest changes made on this device, newest first: caller, tool, the cards touched (id and title) and whether undo would reverse the entry now; no snapshots.",
      inputSchema: {
        type: "object",
        properties: { limit: { type: "integer", minimum: 1, maximum: 50, default: 20 } },
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant"],
      sync: true,
      /** A scoped caller sees only changes within its scope. */
      handler: ({ limit = 20 }, env) => {
        const all = audit.getEntries();
        const newest = newestUndoable(all);
        const undoable =
          newest &&
          entryInScope(newest, env) &&
          typeof planUndo(newest, env.state.tree) !== "string"
            ? newest.id
            : undefined;
        return {
          entries: all
            .filter((e) => entryInScope(e, env))
            .slice(-limit)
            .reverse()
            .map((e) => ({
              id: e.id,
              at: e.at,
              caller: e.caller,
              tool: e.tool,
              title: toolTitle(e.tool),
              args: e.args,
              cards: [...new Map([...e.before, ...e.after].map((r) => [r.id, r.title]))].map(
                ([id, title]) => ({ id, title }),
              ),
              undoable: e.id === undoable,
              ...(e.undoneBy === undefined ? {} : { undoneBy: e.undoneBy }),
            })),
        };
      },
      _meta: { "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "workspace.card.history",
      title: "History",
      description:
        "Who changed a card (with subtree, also the cards inside it), when and what, newest first: tool, caller, the cards touched and the fields changed per card. From the backend's history when it keeps one, else the changes made on this device.",
      inputSchema: {
        type: "object",
        properties: {
          cardId: CARD_ID,
          subtree: { type: "boolean", default: false },
          limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
        },
        required: ["cardId"],
        additionalProperties: false,
      },
      outputSchema: CARD_HISTORY_OUTPUT,
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      canCall: ({ cardId }, env) => (selectNode(env.state.tree, cardId) ? true : NOT_FOUND),
      handler: async ({ cardId, subtree = false, limit = 20 }, env) => {
        const source = remote();
        const entries = source
          ? await source.list(cardId, subtree, limit)
          : cardHistory(audit.getEntries(), env.state.tree, cardId, subtree, limit);
        return { entries: entries.map((e) => ({ ...e })) };
      },
      _meta: { "chlorofil/operationId": "getHistory" },
    }),

    registry.register({
      name: "workspace.card.history.restore",
      title: "Restore version",
      description:
        "Writes a card's title, autoTitle, data and capabilities as they were after a history entry (entryId from workspace.card.history) back to the card as a new version; its place stays. Undoable.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, entryId: { type: "string", minLength: 1, maxLength: 128 } },
        required: ["cardId", "entryId"],
        additionalProperties: false,
      },
      outputSchema: HISTORY_RESTORE_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      canCall: ({ cardId, entryId }, env) => {
        const allowed = restorable(env.state, cardId);
        if (allowed !== true) return allowed;
        if (remote()) return true;
        const version = versionAfter(audit.getEntries(), cardId, entryId);
        return typeof version === "string" ? noVersion(version) : true;
      },
      handler: async ({ cardId, entryId }, env) => {
        const local = versionAfter(audit.getEntries(), cardId, entryId);
        const source = remote();
        const version =
          typeof local !== "string" ? local : source && (await source.version(cardId, entryId));
        if (!version) throw new ToolError(noVersion(typeof local === "string" ? local : entryId));
        return writeVersion(env, cardId, version);
      },
      _meta: { "chlorofil/action": "applyRecords", "chlorofil/operationId": "patchCard" },
    }),
  ];
}
