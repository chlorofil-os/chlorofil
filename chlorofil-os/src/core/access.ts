/**
 * Roles on cards (spec 06-persistence-sync §9.3, §5.2 L4): which cards the caller may only view,
 * the capabilities the shell shows for them, and the refusal a change to one gets. The roles come
 * from the storage adapter through `SyncStatus.access`; without them (the local adapter, a backend
 * without L4) every card is editable. Pure, no framework.
 */
import { cardArgs } from "./callerPolicy";
import { isPlainObject } from "./jsonSchema";
import {
  type CardCapabilities,
  capabilitiesOf,
  type CardId,
  type CardNode,
  type Role,
  type WorkspaceState,
} from "./model";
import { changedPath, hiddenPaths } from "./privatePaths";
import { type Refusal, refuse } from "./refusal";
import { getCardType } from "./registry";
import { selectNode, selectParent, selectPath } from "./selectors";
import type { WorkspaceAction } from "./workspace";

const RANK: Readonly<Record<Role, number>> = { viewer: 1, editor: 2, owner: 3 };

/** The spec 01-model §3 actions that change only this device's UI state, never a card. */
const UI_ACTIONS = [
  "focus",
  "select",
  "togglePanel",
  "activateDockTab",
  "setDockWidth",
  "setDockHeight",
  "setPanelWidth",
  "setShellLayout",
  "setRowExpanded",
  "pin",
  "unpin",
  "movePin",
  "setSectionCollapsed",
  "dismissActions",
  "setTheme",
  "setSystemTheme",
  "setSingleKeys",
  "setDebugMode",
  "setToolApproval",
  "setSyncStatus",
  "setOversize",
  "notify",
  "dismissNotice",
  "tick",
] as const satisfies readonly WorkspaceAction["type"][];

const UI_ACTION_SET: ReadonlySet<string> = new Set(UI_ACTIONS);

/** The actions that change a slot's dock card (decision 247). */
const DOCK_ACTIONS: ReadonlySet<string> = new Set(["dock", "undock", "activateDockTab"]);

/** An action that changes only this device's UI state. */
export type UiAction = Extract<WorkspaceAction, { type: (typeof UI_ACTIONS)[number] }>;

/** Whether `action` changes only this device's UI state, never a card (spec 01-model §3). */
export function isUiAction(action: WorkspaceAction): action is UiAction {
  return UI_ACTION_SET.has(action.type);
}

/**
 * The caller's effective role on card `id` (spec 06-persistence-sync §5.2): the highest role listed
 * in `access.roles` for the card and its ancestors, null when none is (or the card is not in the
 * tree); undefined without access control.
 */
export function selectRole(state: WorkspaceState, id: CardId): Role | null | undefined {
  const roles = state.sync?.access?.roles;
  if (!roles) return undefined;
  let best: Role | null = null;
  for (const node of selectPath(state.tree, id)) {
    const role = Object.hasOwn(roles, node.id) ? roles[node.id] : null;
    if (role && (!best || RANK[role] > RANK[best])) best = role;
  }
  return best;
}

/**
 * Whether the caller's role on the root is known (decision 267): always without access control,
 * else once the adapter has answered one for the root, none included (spec 06-persistence-sync
 * §9.1: until then every card is read-only).
 */
export function selectRootRoleKnown(state: WorkspaceState): boolean {
  const roles = state.sync?.access?.roles;
  return !roles || Object.hasOwn(roles, state.tree.id);
}

/**
 * Whether the caller may only view card `id` (role `viewer` or none, spec 06-persistence-sync
 * §9.3).
 */
export function selectReadOnly(state: WorkspaceState, id: CardId): boolean {
  const role = selectRole(state, id);
  return role !== undefined && role !== "owner" && role !== "editor";
}

/**
 * The capabilities the shell honours for `node`: its own (spec 01-model §1), with rename, move and
 * delete off when the caller may only view it. The one source for editable titles, drag and the
 * rename and move paths.
 */
export function effectiveCapabilities(node: CardNode, readOnly: boolean): CardCapabilities {
  const caps = capabilitiesOf(node);
  return readOnly ? { ...caps, canRename: false, canMove: false, canDelete: false } : caps;
}

/** `effectiveCapabilities` of card `id` in `state`; undefined when it is not in the tree. */
export function selectCapabilities(
  state: WorkspaceState,
  id: CardId,
): CardCapabilities | undefined {
  const node = selectNode(state.tree, id);
  return node ? effectiveCapabilities(node, selectReadOnly(state, id)) : undefined;
}

/** The refusal of a change to card `id`, which the caller may only view. */
export function readOnlyRefusal(id: CardId): Refusal {
  return refuse("readOnly", "You can only view this card", { cardId: id });
}

/**
 * Why a tool dispatching `action` with `args` will be refused for a card the caller may only
 * view, or true: the check before `canCall`, so the controls show disabled. Every action but the
 * UI-state ones counts; the card arguments are checked (a copy's sources are only read, so for
 * `copy` the destination: `newParentId`, else each source's parent). The dock actions change the
 * dock card, a child of the root (decision 247), not the card they name, so they need the root. The
 * dispatch itself is checked again on every card it changes (`writeProblem`).
 */
export function readOnlyProblem(
  state: WorkspaceState,
  action: string | undefined,
  args: unknown,
): true | Refusal {
  if (!action || !state.sync?.access) return true;
  if (DOCK_ACTIONS.has(action)) {
    return selectReadOnly(state, state.tree.id) ? readOnlyRefusal(state.tree.id) : true;
  }
  if (UI_ACTION_SET.has(action)) return true;
  const named = cardArgs(args);
  const target = isPlainObject(args) ? args["newParentId"] : undefined;
  const ids =
    action !== "copy"
      ? named
      : typeof target === "string"
        ? [target]
        : named.map((source) => selectParent(state.tree, source)?.id);
  for (const id of ids) {
    if (id !== undefined && selectReadOnly(state, id)) return readOnlyRefusal(id);
  }
  return true;
}

/** A card's place and fields, for `changedCards`. */
interface Seen {
  readonly node: CardNode;
  readonly parentId: CardId | null;
}

function indexTree(tree: CardNode): Map<CardId, Seen> {
  const out = new Map<CardId, Seen>();
  const walk = (node: CardNode, parentId: CardId | null) => {
    out.set(node.id, { node, parentId });
    for (const child of node.children) walk(child, node.id);
  };
  walk(tree, null);
  return out;
}

/** The cards `after` adds, removes, re-parents or changes a field of, against `before`. */
function changedCards(before: CardNode, after: CardNode): CardId[] {
  const a = indexTree(before);
  const b = indexTree(after);
  const changed: CardId[] = [];
  for (const [id, was] of a) {
    const now = b.get(id);
    const x = was.node;
    const y = now?.node;
    if (
      !now ||
      !y ||
      now.parentId !== was.parentId ||
      x.title !== y.title ||
      x.autoTitle !== y.autoTitle ||
      x.type !== y.type ||
      x.data !== y.data ||
      x.capabilities !== y.capabilities ||
      x.tile !== y.tile ||
      x.binned !== y.binned
    ) {
      changed.push(id);
    }
  }
  for (const id of b.keys()) if (!a.has(id)) changed.push(id);
  return changed;
}

/**
 * Why `after` writes a private path of card `id` the caller may not see (spec 01-model §8,
 * decision 165): `privatePath` naming the path, else undefined. Without roles nothing is hidden.
 */
function privateWrite(
  before: WorkspaceState,
  after: WorkspaceState,
  id: CardId,
): Refusal | undefined {
  const was = selectNode(before.tree, id);
  const now = selectNode(after.tree, id);
  if (!was || !now || was.data === now.data) return undefined;
  const hidden = hiddenPaths(getCardType(now.type)?.privatePaths, selectRole(before, id));
  const path = changedPath(hidden, was.data, now.data);
  return path
    ? refuse("privatePath", `Only an ${path.level} may change this value`, {
        cardId: id,
        path: path.path,
        level: path.level,
      })
    : undefined;
}

/**
 * Why the dispatch that turns `before` into `after` is refused (spec 06-persistence-sync §9.3), or
 * true: it changes a card the caller may only view, where it was or where it is now (a new card by
 * its parent), or one of `touched` (a reorder), or writes a private path below the caller's grant
 * (§9.4). Every tool's dispatch passes here, whatever its arguments.
 */
export function writeProblem(
  before: WorkspaceState,
  after: WorkspaceState,
  touched: readonly CardId[],
): true | Refusal {
  if (!before.sync?.access || after.tree === before.tree) return true;
  for (const id of new Set([...touched, ...changedCards(before.tree, after.tree)])) {
    const was = selectNode(before.tree, id) !== undefined && selectReadOnly(before, id);
    const now = selectNode(after.tree, id) !== undefined && selectReadOnly(after, id);
    if (was || now) return readOnlyRefusal(id);
    const hidden = privateWrite(before, after, id);
    if (hidden) return hidden;
  }
  return true;
}
