/**
 * What all shells do with more than one workspace (decisions 107, 108): the hash
 * sync's workspaces, opening a card in its workspace (inbox items, push targets), the "Opened
 * <title>" announcement, and the Manage workspaces dialog's rows. Every switch is the registry's
 * `workspace.directory.open` with caller `ui`.
 */
import {
  type CardId,
  type CommandRegistry,
  watch,
  type WorkspaceId,
  type WorkspacesHandle,
} from "@/core";
import { type AppInbox, createAppInbox } from "@/core/assistant/appInbox";
import type { HashWorkspaces } from "@/core/browser/history";
import type { ShareApi } from "@/core/browser/shareClient";
import { toolReason } from "./controls";
import { fill, type ShellStrings, typeNameOf } from "./strings";

/** Opens workspace `id` (a registry call); true once it is the active one. */
async function openWorkspace(registry: CommandRegistry, id: WorkspaceId): Promise<boolean> {
  const result = await registry.callTool("workspace.directory.open", { workspaceId: id }, "ui");
  return !result.isError;
}

/**
 * The hash sync's workspaces (core/browser/history.ts): `onNotFound` says "Workspace not found".
 */
export function hashWorkspaces(
  handle: WorkspacesHandle,
  registry: CommandRegistry,
  onNotFound: () => void,
): HashWorkspaces {
  return {
    active: () => handle.root.getState().active,
    known: handle.known,
    open: (id) => openWorkspace(registry, id),
    onNotFound,
  };
}

/**
 * Focuses `cardId` in workspace `workspaceId` (an inbox item, a push target; spec 05-shell
 * §5): that workspace is opened first when it is another listed one; an unlisted one, or
 * without workspaces one other than `current`, is ignored.
 */
export async function focusIn(
  registry: CommandRegistry,
  handle: WorkspacesHandle | null,
  target: { readonly cardId?: CardId; readonly workspaceId?: WorkspaceId },
  current?: WorkspaceId,
): Promise<void> {
  const { cardId, workspaceId } = target;
  if (!cardId) return;
  if (handle && workspaceId !== undefined && workspaceId !== handle.root.getState().active) {
    if (!handle.known(workspaceId) || !(await openWorkspace(registry, workspaceId))) return;
  } else if (!handle && workspaceId && current !== undefined && workspaceId !== current) {
    return;
  }
  await registry.callTool("workspace.nav.focus", { cardId }, "ui");
}

/**
 * Calls `announce` with "Opened <title>" after each switch (decision 108), "Opened <tenant>:
 * <title>" after a tenant switch (decision 317); nothing for the empty state (decision 319). Returns
 * the unsubscribe.
 */
export function announceSwitches(
  handle: WorkspacesHandle,
  strings: ShellStrings,
  announce: (text: string) => void,
): () => void {
  return watch(
    handle.root,
    (state) => `${state.activeTenant}\n${state.active}`,
    (_next, previous, state) => {
      if (state.active === "") return;
      const title = state.directory.find((entry) => entry.id === state.active)?.title ?? "";
      if (previous.startsWith(`${state.activeTenant}\n`)) {
        announce(fill(strings.openedWorkspace, { title }));
        return;
      }
      const tenant = state.tenants.find((t) => t.id === state.activeTenant)?.name ?? "";
      announce(fill(strings.openedTenant, { tenant, title }));
    },
  );
}

/** One row of the Manage workspaces dialog. */
export interface WorkspaceRow {
  readonly id: WorkspaceId;
  readonly title: string;
  readonly active: boolean;
  /** Changes not taken by the backend yet (decision 105). */
  readonly pending: boolean;
  /** Why Delete is disabled ("The last workspace cannot be deleted"), else null. */
  readonly deleteReason: string | null;
}

/** The Manage workspaces dialog's rows (decision 108), in the directory's order. */
export function workspaceRows(
  handle: WorkspacesHandle,
  registry: CommandRegistry,
  strings: ShellStrings,
): readonly WorkspaceRow[] {
  const { active, directory } = handle.root.getState();
  return directory.map((entry) => ({
    id: entry.id,
    title: entry.title,
    active: entry.id === active,
    pending: entry.pending === true,
    deleteReason: toolReason(registry, strings, "workspace.directory.delete", {
      workspaceId: entry.id,
    }),
  }));
}

/** The New workspace form's root type select: its options and the one chosen first. */
interface RootTypeChoices {
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

/**
 * The root types a new workspace may have (spec 05-shell §1.3, decision 298), the mount's
 * `rootType` chosen; null with one, so the form shows no select.
 */
export function rootTypeChoices(
  handle: Pick<WorkspacesHandle, "rootType" | "rootTypes"> | null | undefined,
  strings: ShellStrings,
): RootTypeChoices | null {
  if (!handle || handle.rootTypes.length < 2) return null;
  return {
    value: handle.rootType,
    options: handle.rootTypes.map((type) => ({ value: type, label: typeNameOf(strings, type) })),
  };
}

/**
 * The New workspace form's `workspace.directory.create` arguments: the title unless blank and,
 * when `form` has the root type select (named `rootType`), its value.
 */
export function newWorkspaceArgs(title: string, form: HTMLFormElement): Record<string, string> {
  const trimmed = title.trim();
  const rootType = new FormData(form).get("rootType");
  return {
    ...(trimmed ? { title: trimmed } : {}),
    ...(typeof rootType === "string" ? { rootType } : {}),
  };
}

/**
 * The share API of whichever workspace is active (spec 06-persistence-sync §9.3): each call goes to
 * its adapter, so a shell that wires share once follows a switch. Not available in a workspace
 * without one; its requests reject there.
 */
export function activeShare(handle: WorkspacesHandle): ShareApi {
  const current = () => handle.storage.get().workspace.share;
  const share = () => {
    const api = current();
    return api ? Promise.resolve(api) : Promise.reject(new Error("No sharing in this workspace."));
  };
  return {
    available: () => current()?.available() ?? false,
    permissions: async (cardId) => (await share()).permissions(cardId),
    grants: async (cardId) => (await share()).grants(cardId),
    grant: async (cardId, principal, role) => (await share()).grant(cardId, principal, role),
    revokeGrant: async (cardId, grantId) => (await share()).revokeGrant(cardId, grantId),
    links: async (cardId) => (await share()).links(cardId),
    createLink: async (cardId, role, expiresAt) =>
      (await share()).createLink(cardId, role, expiresAt),
    revokeLink: async (cardId, linkId) => (await share()).revokeLink(cardId, linkId),
    redeem: handle.redeem,
  };
}

/**
 * Calls `changed` when what the active workspace's backend offers may have changed (decision 129):
 * its capabilities arrived or changed, or another workspace, with its own services, became active.
 * Returns the stop.
 */
export function followCapabilities(handle: WorkspacesHandle, changed: () => void): () => void {
  const follow = () => handle.storage.get().workspace.services?.onCapabilities(changed);
  let off = follow();
  const offSwitch = handle.storage.subscribe(() => {
    off?.();
    off = follow();
    changed();
  });
  return () => {
    offSwitch();
    off?.();
  };
}

/**
 * The app inbox (spec 02-card-types §5.2) of the active workspace: one per workspace, since card
 * ids are unique per workspace only (decision 108); without workspaces, one.
 */
export function workspaceAppInbox(handle: WorkspacesHandle | null | undefined): AppInbox {
  if (!handle) return createAppInbox();
  const inboxes = new Map<WorkspaceId, AppInbox>();
  const current = () => {
    const id = handle.root.getState().active;
    const found = inboxes.get(id) ?? createAppInbox();
    inboxes.set(id, found);
    return found;
  };
  return {
    post: (assistant, input) => current().post(assistant, input),
    forget: (app) => current().forget(app),
    contexts: (assistant) => current().contexts(assistant),
    takeMessages: (assistant) => current().takeMessages(assistant),
  };
}
