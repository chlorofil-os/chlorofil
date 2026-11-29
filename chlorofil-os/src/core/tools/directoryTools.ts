/**
 * The directory tools (spec 07-commands §5, decision 108): `workspace.directory.list`,
 * `.create`, `.rename`, `.open` and `.delete`, registered by every boot with a directory. They
 * change the root store and the storage through the boot's `WorkspaceLifecycle`, need no shell,
 * write no audit entry and are not undoable (a workspace delete is hard).
 */
import type { CommandRegistry } from "../commandTypes";
import type { WorkspaceId } from "../model";
import { type Refusal, refuse } from "../refusal";
import { ToolError } from "../toolResults";
import type { WorkspaceDirectory, WorkspaceEntry, WorkspacesStore } from "../workspaces";
import { DESTRUCTIVE, IDEMPOTENT, MUTATING, NO_ARGS, READ_ONLY } from "./common";

/**
 * What the tools change, implemented by the boot (shell-common/workspacesBoot.ts). `open`: the
 * switch (flush the active workspace, load the target, activate it); `rename`: through the slice
 * when loaded, else the directory; `remove`: the hard delete, opening the most recently opened
 * other first when it is the active one; `listed`: the directory's listing into the root store.
 */
export interface WorkspaceLifecycle {
  readonly root: WorkspacesStore;
  readonly directory: WorkspaceDirectory;
  readonly open: (id: WorkspaceId) => Promise<true | Refusal>;
  readonly rename: (id: WorkspaceId, title: string) => Promise<void>;
  readonly remove: (id: WorkspaceId) => Promise<true | Refusal>;
  readonly listed: () => Promise<readonly WorkspaceEntry[]>;
}

export const WORKSPACE_NOT_FOUND = refuse("notFound", "Workspace not found");
export const LAST_WORKSPACE = refuse("lastWorkspace", "The last workspace cannot be deleted");
export const NOT_SAVED = refuse(
  "notSaved",
  "The current workspace could not be saved, so it stays open",
);
const NOT_MANAGED = refuse("refused", "Workspaces can be added or deleted with an L1 backend only");

const TITLE = { type: "string", minLength: 1, maxLength: 200 } as const;
const WORKSPACE_ID = { type: "string", minLength: 1, maxLength: 128 } as const;

const ENTRY = {
  type: "object",
  properties: {
    id: { type: "string" },
    title: { type: "string" },
    createdAt: { type: "string" },
    openedAt: { type: "string" },
    pending: { type: "boolean" },
    active: { type: "boolean" },
  },
  required: ["id", "title"],
} as const;

/** Registers the directory tools; returns the unregister. */
export function registerDirectoryTools(
  registry: CommandRegistry,
  lifecycle: WorkspaceLifecycle,
): () => void {
  const { root, directory } = lifecycle;
  const known = (id: WorkspaceId): true | Refusal =>
    root.getState().directory.some((entry) => entry.id === id) ? true : WORKSPACE_NOT_FOUND;
  const manages = () => directory.manages?.() ?? true;
  const entryOut = (entry: WorkspaceEntry) => ({
    id: entry.id,
    title: entry.title,
    createdAt: entry.createdAt,
    openedAt: entry.openedAt,
    ...(entry.pending ? { pending: true } : {}),
    ...(entry.id === root.getState().active ? { active: true } : {}),
  });
  const fail = (result: true | Refusal) => {
    if (result !== true) throw new ToolError(result);
  };

  const offs = [
    registry.register({
      name: "workspace.directory.list",
      title: "List workspaces",
      description:
        "Lists the workspaces: id, title (the root's), when created and last opened on this device, pending changes, which one is open.",
      inputSchema: NO_ARGS,
      outputSchema: {
        type: "object",
        properties: { workspaces: { type: "array", items: ENTRY } },
        required: ["workspaces"],
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      handler: async () => {
        await lifecycle.listed();
        return { workspaces: root.getState().directory.map(entryOut) };
      },
    }),
    registry.register({
      name: "workspace.directory.create",
      title: "New workspace",
      description:
        "Creates an empty workspace titled title (default: a numbered name) and opens it unless open is false.",
      inputSchema: {
        type: "object",
        properties: { title: TITLE, open: { type: "boolean" } },
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      canCall: () => (manages() ? true : NOT_MANAGED),
      handler: async ({ title, open }) => {
        const entry = await directory.create(title === undefined ? {} : { title });
        await lifecycle.listed();
        if (open !== false) fail(await lifecycle.open(entry.id));
        const listed = root.getState().directory.find((e) => e.id === entry.id) ?? entry;
        return { workspace: entryOut(listed) };
      },
    }),
    registry.register({
      name: "workspace.directory.rename",
      title: "Rename workspace",
      description: "Renames a workspace: its root card's title.",
      inputSchema: {
        type: "object",
        properties: { workspaceId: WORKSPACE_ID, title: TITLE },
        required: ["workspaceId", "title"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant"],
      canCall: ({ workspaceId }) => known(workspaceId),
      handler: async ({ workspaceId, title }) => {
        await lifecycle.rename(workspaceId, title);
        return { workspaceId, title };
      },
    }),
    registry.register({
      name: "workspace.directory.open",
      title: "Open workspace",
      description:
        "Opens a workspace: saves the current one first (refused when that fails), then shows the other.",
      inputSchema: {
        type: "object",
        properties: { workspaceId: WORKSPACE_ID },
        required: ["workspaceId"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui"],
      canCall: ({ workspaceId }) => known(workspaceId),
      handler: async ({ workspaceId }) => {
        fail(await lifecycle.open(workspaceId));
        return { workspaceId };
      },
    }),
    registry.register({
      name: "workspace.directory.delete",
      title: "Delete workspace",
      description:
        "Deletes a workspace and every card in it, for good (not undoable); never the last one. Deleting the open one opens the most recently opened other.",
      inputSchema: {
        type: "object",
        properties: { workspaceId: WORKSPACE_ID },
        required: ["workspaceId"],
        additionalProperties: false,
      },
      annotations: DESTRUCTIVE,
      exposedTo: ["ui"],
      canCall: ({ workspaceId }) => {
        if (!manages()) return NOT_MANAGED;
        const exists = known(workspaceId);
        if (exists !== true) return exists;
        return root.getState().directory.length > 1 ? true : LAST_WORKSPACE;
      },
      handler: async ({ workspaceId }) => {
        fail(await lifecycle.remove(workspaceId));
        return { workspaceId };
      },
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}
