/**
 * "Manage workspaces…" (spec 05-shell §1.2). Each change is a `workspace.directory.*` call; opening
 * or creating a workspace closes the dialog. A directory that does not manage workspaces offers
 * open only (decision 324).
 */
import {
  type JsonObject,
  managesWorkspaces,
  type WorkspaceId,
  type WorkspacesHandle,
} from "@/core";
import { callUi, type Controller, createController, type ShellContext } from "./controller";
import { membersOffered } from "./tenancy";
import { type WorkspaceRow, workspaceRows } from "./workspaces";

/** A workspace being renamed or asked about; `title` is the typed one while renaming. */
interface WorkspaceRef {
  readonly id: WorkspaceId;
  readonly title: string;
}

/** The dialog's tabs, in order. */
export const MANAGE_TABS = ["workspaces", "members"] as const;
export type ManageTab = (typeof MANAGE_TABS)[number];

export interface ManageWorkspacesSnapshot {
  readonly rows: readonly WorkspaceRow[];
  /**
   * The directory lets users add, rename and delete workspaces; false: the rows only open theirs
   * (decision 324).
   */
  readonly manages: boolean;
  readonly editing: WorkspaceRef | null;
  /** The New workspace form shows. */
  readonly creating: boolean;
  readonly newTitle: string;
  readonly pendingDelete: WorkspaceRef | null;
  /** The tabs show: member writes are offered. */
  readonly tabs: boolean;
  readonly tab: ManageTab;
  /** The Members tab shows in place of the rows. */
  readonly onMembers: boolean;
}

export interface ManageWorkspacesController extends Controller<ManageWorkspacesSnapshot> {
  readonly selectTab: (tab: ManageTab) => void;
  readonly startRename: (row: WorkspaceRow) => void;
  readonly setRename: (title: string) => void;
  /** Commits the rename in progress (Enter, blur); nothing without one. */
  readonly saveRename: () => void;
  readonly cancelRename: () => void;
  readonly startCreate: () => void;
  readonly setNewTitle: (title: string) => void;
  readonly cancelCreate: () => void;
  /** Creates a workspace with `args` (`newWorkspaceArgs`) and closes. */
  readonly submitCreate: (args: JsonObject) => void;
  /** Opens `row`'s workspace unless it is the active one, and closes. */
  readonly open: (row: WorkspaceRow) => void;
  readonly askDelete: (row: WorkspaceRow) => void;
  readonly cancelDelete: () => void;
  readonly confirmDelete: () => void;
}

interface ManageWorkspacesOptions {
  /** The workspace directory; without one the dialog has no rows. */
  readonly workspaces: WorkspacesHandle | null;
  /** Opens with the New workspace form. */
  readonly create: boolean;
  readonly close: () => void;
}

export function createManageWorkspacesController(
  shell: Pick<ShellContext, "registry" | "config">,
  { workspaces, create, close }: ManageWorkspacesOptions,
): ManageWorkspacesController {
  const { registry, config } = shell;
  const listed = (tab: ManageTab) => {
    const tabs = membersOffered(registry);
    return {
      rows: workspaces ? workspaceRows(workspaces, registry, config.strings) : [],
      manages: !!workspaces && managesWorkspaces(workspaces.directory),
      tabs,
      tab,
      onMembers: tabs && tab === "members",
    };
  };
  const { controller, state } = createController<ManageWorkspacesSnapshot>(
    {
      ...listed("workspaces"),
      editing: null,
      creating: create && !!workspaces && managesWorkspaces(workspaces.directory),
      newTitle: "",
      pendingDelete: null,
    },
    () => {
      const read = () => {
        const next = listed(state.get().tab);
        patch(
          next.manages ? next : { ...next, editing: null, creating: false, pendingDelete: null },
        );
      };
      const { rows, tabs, manages } = state.get();
      const now = listed("workspaces");
      const moved = tabs !== now.tabs || manages !== now.manages;
      if (moved || JSON.stringify(rows) !== JSON.stringify(now.rows)) read();
      return [
        registry.onListChanged(read),
        ...(workspaces ? [workspaces.root.subscribe(read)] : []),
      ];
    },
  );
  const patch = (next: Partial<ManageWorkspacesSnapshot>) =>
    state.update((now) => ({ ...now, ...next }));
  const call = (name: string, args: JsonObject) =>
    void callUi(shell, `workspace.directory.${name}`, args);

  return {
    ...controller,
    selectTab: (tab) => patch(listed(tab)),
    startRename: ({ id, title }) => {
      if (state.get().manages) patch({ editing: { id, title } });
    },
    setRename: (title) =>
      state.update((now) => (now.editing ? { ...now, editing: { ...now.editing, title } } : now)),
    saveRename: () => {
      const { editing, rows } = state.get();
      if (!editing) return;
      const title = editing.title.trim();
      const row = rows.find(({ id }) => id === editing.id);
      if (title && row && title !== row.title) call("rename", { workspaceId: row.id, title });
      patch({ editing: null });
    },
    cancelRename: () => patch({ editing: null }),
    startCreate: () => {
      if (state.get().manages) patch({ creating: true });
    },
    setNewTitle: (newTitle) => patch({ newTitle }),
    cancelCreate: () => patch({ creating: false, newTitle: "" }),
    submitCreate: (args) => {
      call("create", args);
      patch({ creating: false, newTitle: "" });
      close();
    },
    open: ({ id, active }) => {
      if (!active) call("open", { workspaceId: id });
      close();
    },
    askDelete: ({ id, title }) => {
      if (state.get().manages) patch({ pendingDelete: { id, title } });
    },
    cancelDelete: () => patch({ pendingDelete: null }),
    confirmDelete: () => {
      const { pendingDelete } = state.get();
      if (pendingDelete) call("delete", { workspaceId: pendingDelete.id });
      patch({ pendingDelete: null });
    },
  };
}
