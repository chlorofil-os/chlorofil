/**
 * Bin tools (spec 05-shell §4.6, §4.7, 07-commands §5, decision 159): `workspace.card.trash`,
 * `workspace.card.archive` and `workspace.card.restore` (into a bin and back, from either bin,
 * logged and undoable like a move), `workspace.trash.empty` and `workspace.trash.purge`
 * (permanent deletes of trash items: not logged, not undoable, the types' `onDelete` hooks run
 * after the commit). Purge reads the call's clock (`env.now`).
 */
import { selectReadOnly } from "../access";
import type { AuditEntry } from "../audit";
import { type BlobStore, orphanedBlobs, removeBlobs } from "../blobs";
import type { CommandRegistry, ToolEnv } from "../commandTypes";
import type { CardId, WorkspaceState } from "../model";
import { isRefusal, type Refusal, refuse } from "../refusal";
import { ToolError } from "../toolResults";
import type { WorkspaceAction } from "../workspace";
import { selectDisplayNumber, selectParent, selectTrash } from "../selectors";
import {
  deletedCards,
  expiredItems,
  archiveProblem,
  NO_TRASH,
  restorePlace,
  runDeleteHooks,
  trashProblem,
} from "../trash";
import { MOVE_OUTPUT, topmost } from "./cardTools";
import {
  CARD_ID,
  CARD_IDS,
  commit,
  DESTRUCTIVE,
  idsOf,
  MUTATING,
  NO_ARGS,
  planSteps,
} from "./common";

/** `structuredContent` of `workspace.trash.empty` and `workspace.trash.purge`: items removed. */
export const DELETED_OUTPUT = {
  type: "object",
  properties: { deleted: { type: "integer", minimum: 0 } },
  required: ["deleted"],
} as const;

const TRASH_EMPTY = refuse("refused", "The trash is empty");

/** `cardId` or `cardIds` (spec 07-commands §5.2). */
const CARD_ARGS = {
  type: "object",
  properties: { cardId: CARD_ID, cardIds: CARD_IDS },
  additionalProperties: false,
} as const;

/**
 * An id-list trash tool's call (spec 07-commands §5.2): every card checked by `problem` on the
 * state the ones before it left, then each dispatched by `actionOf`; the first card's place.
 */
function eachCard(
  problem: (state: WorkspaceState, id: CardId) => true | Refusal,
  actionOf: (id: CardId, env: ToolEnv) => WorkspaceAction,
  reason: string,
) {
  const steps = (state: WorkspaceState, args: { cardId?: string; cardIds?: readonly string[] }) => {
    const ids = idsOf(args);
    return isRefusal(ids) ? ids : topmost(state, ids);
  };
  return {
    canCall: (args: { cardId?: string; cardIds?: readonly string[] }, env: ToolEnv) => {
      const ids = steps(env.state, args);
      if (isRefusal(ids)) return ids;
      const planned = planSteps(
        env.state,
        ids,
        (id, state) => problem(state, id),
        (id) => actionOf(id, env),
        (id) => id,
      );
      return isRefusal(planned) ? planned : true;
    },
    handler: (args: { cardId?: string; cardIds?: readonly string[] }, env: ToolEnv) => {
      const ids = steps(env.state, args);
      if (isRefusal(ids)) throw new ToolError(ids);
      let state = env.state;
      for (const id of ids) state = commit(env, actionOf(id, env), reason, state);
      return placeOf(state, ids[0] ?? "");
    },
  };
}

/** The card's place in `state`, as `MOVE_OUTPUT`. */
function placeOf({ tree }: WorkspaceState, id: CardId) {
  return {
    id,
    parentId: selectParent(tree, id)?.id ?? "",
    number: selectDisplayNumber(tree, id),
  };
}

/**
 * Deletes the trash items `ids` for good in one `applyRecords`, then runs their `onDelete` hooks
 * and removes from `blobs` the blobs they orphan, no card and no other card's undo entry of
 * `history` holding them (spec 06-persistence-sync §10, decision 200);
 * items the caller may only view (spec 06-persistence-sync §9.3) are skipped, not refused. Returns
 * how many items it removed (the count `purged` and the Empty trash dialog word).
 */
function removeItems(
  env: ToolEnv,
  all: readonly CardId[],
  blobs: BlobStore | undefined,
  history: readonly AuditEntry[],
): { deleted: number } {
  const ids = all.filter((id) => !selectReadOnly(env.state, id));
  if (ids.length === 0) return { deleted: 0 };
  const cards = deletedCards(env.state, ids);
  const after = commit(
    env,
    { type: "applyRecords", upserts: [], deletes: ids },
    "The trash could not be emptied",
  );
  runDeleteHooks(cards);
  removeBlobs(blobs, orphanedBlobs(cards, after.tree, history));
  return { deleted: ids.length };
}

/**
 * Registers the tools; `blobs` the backend's blob store, `history` the workspace's undo history
 * (decision 200). Returns their unregister functions.
 */
export function registerTrashTools(
  registry: CommandRegistry,
  blobs: () => BlobStore | undefined = () => undefined,
  history: () => readonly AuditEntry[] = () => [],
): (() => void)[] {
  return [
    registry.register({
      name: "workspace.card.trash",
      title: "Move to trash",
      description:
        "Moves a card (cardId), or several (cardIds, all or none), and every card inside them to the end of the trash card, remembering where each was. Undo or workspace.card.restore brings them back. Fails when the workspace has no trash.",
      inputSchema: CARD_ARGS,
      outputSchema: MOVE_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      ...eachCard(
        (state, id) => trashProblem(state.tree, id),
        (id, env) => ({ type: "trash", id, stamp: env.stamp() }),
        "The card could not be moved to the trash",
      ),
      _meta: { "chlorofil/action": "trash", "chlorofil/operationId": "moveCard" },
    }),

    registry.register({
      name: "workspace.card.archive",
      title: "Archive",
      description:
        "Moves a card (cardId), or several (cardIds, all or none), into the archive of the nearest card above it that keeps one, remembering where each was: out of query, search and rollups, never purged. Undo or workspace.card.restore brings them back.",
      inputSchema: CARD_ARGS,
      outputSchema: MOVE_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      sync: true,
      ...eachCard(
        (state, id) => archiveProblem(state.tree, id),
        (id, env) => ({ type: "archive", id, stamp: env.stamp() }),
        "The card could not be archived",
      ),
      _meta: { "chlorofil/action": "archive", "chlorofil/operationId": "moveCard" },
    }),

    registry.register({
      name: "workspace.card.restore",
      title: "Restore",
      description:
        "Puts a bin item (cardId), or several (cardIds, all or none), from the trash or an archive back where it was (its former parent at its former position), or at the end of its bin's owner (the root for the trash) when that parent is gone, binned, locked, closed, full or no longer accepts it.",
      inputSchema: CARD_ARGS,
      outputSchema: MOVE_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      ...eachCard(
        (state, id) => {
          const place = restorePlace(state.tree, id);
          return "parentId" in place ? true : place;
        },
        (id, env) => ({ type: "restore", id, stamp: env.stamp() }),
        "The card could not be restored",
      ),
      _meta: { "chlorofil/action": "restore", "chlorofil/operationId": "moveCard" },
    }),

    registry.register({
      name: "workspace.trash.empty",
      title: "Empty trash",
      description:
        "Deletes every item of the trash card for good, with every card inside them. Cannot be undone.",
      inputSchema: NO_ARGS,
      outputSchema: DELETED_OUTPUT,
      annotations: DESTRUCTIVE,
      exposedTo: ["ui", "assistant"],
      sync: true,
      canCall: (_args, { state }) => {
        const trash = selectTrash(state.tree);
        if (!trash) return NO_TRASH;
        return trash.children.length > 0 ? true : TRASH_EMPTY;
      },
      handler: (_args, env) =>
        removeItems(
          env,
          selectTrash(env.state.tree)?.children.map((c) => c.id) ?? [],
          blobs(),
          history(),
        ),
      _meta: { "chlorofil/action": "applyRecords", "chlorofil/operationId": "deleteCard" },
    }),

    registry.register({
      name: "workspace.trash.purge",
      title: "Purge trash",
      description:
        "Deletes for good the trash items kept longer than the trash's retention (retentionDays). Run at boot and hourly.",
      inputSchema: NO_ARGS,
      outputSchema: DELETED_OUTPUT,
      annotations: { ...DESTRUCTIVE, idempotentHint: true },
      exposedTo: ["ui"],
      sync: true,
      handler: (_args, env) =>
        removeItems(env, expiredItems(env.state.tree, env.now()), blobs(), history()),
      _meta: { "chlorofil/action": "applyRecords", "chlorofil/clientOnly": true },
    }),
  ];
}
