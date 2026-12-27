/**
 * Reducer and actions (spec 01-model §3). The only state transition. Rejected actions return the
 * same state object, so the store notifies nobody and nothing is persisted.
 */
import { type JsonObject, jsonEqual, type JsonValue } from "./jsonSchema";
import {
  DOCK_TYPE,
  type CardId,
  type CardNode,
  type CardSnapshot,
  capabilitiesOf,
  clampDockHeight,
  clampDockWidth,
  clampPanelWidth,
  createdStamps,
  DEBUG_MODES,
  type DebugMode,
  DEFAULT_CARD_TYPE,
  liveIndexOf,
  MAX_NOTICES,
  MAX_RECENT,
  type Notice,
  type PanelSection,
  ROOT_ID,
  SAVED_STATUS,
  type ShellLayout,
  type Stamp,
  type SyncStatus,
  type ThemeMode,
  type ThemePreference,
  touched,
  type DockPosition,
  type UiState,
  UNSTAMPED,
  type WorkspaceId,
  type WorkspaceState,
} from "./model";
import { copyTitle, normalizeTitle, suggestedTitle, withLinkTitles } from "./naming";
import { type CardTypeDef, dataValid, getCardType } from "./registry";
import { isRefusal } from "./refusal";
import { parseTileSpan, sameTileOverride, type TileOverride } from "./tiles";
import {
  addChildProblem,
  childTypeOf,
  deletable,
  dockProblem,
  editProblem,
  fieldsProblem,
  placeProblem,
  runCardAction,
  samePlace,
  storedData,
} from "./rules";
import {
  keepsDock,
  selectArchiveOwner,
  selectBinItem,
  selectBinOf,
  selectDockable,
  selectDocked,
  selectDockSlot,
  selectInBin,
  selectNode,
  selectParent,
  selectPath,
  selectStageCard,
  selectTrash,
  selectTrashCount,
} from "./selectors";
import { archiveProblem, restorePlace, trashProblem } from "./trash";
import {
  ancestorIds,
  applyRecords,
  copySubtree,
  insertAt,
  moveNode,
  placeAt,
  removeSubtree,
  updateNode,
} from "./tree";
import type { Store } from "./store";
import { linkTargetId } from "./links";
import {
  activateDockTabInTree,
  dockCardId,
  dockCardInTree,
  isDockCardId,
  prepareDockRecords,
  pruneDockTree,
  removeDockLink,
  selectDockActiveTargetId,
  selectDockNode,
} from "./dock";

/**
 * `delete` removes the subtree (spec 05-shell §4.6). `move` puts the card at `index` among
 * `newParentId`'s children (its final position, clamped); into a new parent an auto-titled card is
 * renamed by its type's naming rule (spec 02-card-types §6). `copy` inserts a deep copy at `index`
 * (spec 05-shell §4.9): `ids` maps every card of the source subtree to its copy's id. The reducer
 * is pure: new ids come in the action (the tool makes them), and an id already in the tree rejects
 * the action. `togglePanel` sets `ui.panelVisible` to `open` (the tool resolves a toggle against
 * the effective layout, spec 05-shell §1.2). `dock` adds a dockable card (`selectDockable`) as the
 * active tab of its slot, first moving the focus to its parent when it is the focused card or holds
 * it; `undock` drops the tab of `id`, else the slot's active tab (the slot closes with its last),
 * and focuses the card's parent. A `focus` on the docked card is no change: it is never the stage
 * card (spec 05-shell §1.2 "Dock"). `setShellLayout` clears panelVisible, so the panel starts at
 * the new layout's default. `pin` appends by default (spec 05-shell §2.3); `movePin` clamps the
 * index to the list. `applyRecords` writes snapshots and removes subtrees, all or nothing (spec
 * 01-model §3), dispatched only by undo (spec 07-commands §7). `replaceWorkspace` comes from
 * storage subscribe and import; it keeps `sync`. `setSyncStatus` is dispatched only by the
 * persistence loop (spec 06-persistence-sync §1.1); an equal status is no change. `setOversize`
 * likewise (spec 05-shell §10 persisted size warning); an unchanged flag is no change. `notify`
 * appends a notice (at most `MAX_NOTICES`, the oldest dropped) and `dismissNotice` removes one
 * (spec 05-shell §5). `addChild` creates card `id` of `cardType` (default "container") with `data`
 * or its default data, titled by the type's `suggestTitle` (spec 02-card-types §6), with the type's
 * `defaultCapabilities`, at `index` among the parent's children (clamped; default last): one
 * insert, an arrival only (spec 01-model §3). `setData` and `runCardAction` change only the named
 * card's data (spec 01-model §3, spec 07-commands §6); both are dispatched only by the registry.
 * `dismissActions` hides a card's recommended-actions strip (DS §3.9). `trash` moves a card to the
 * end of the trash and `archive` to the end of its nearest archive owner's children, each with
 * `binned` set (`at` comes from the tool's clock); `restore` puts a bin item back (spec 01-model
 * §4). Cards in a bin are read-only, and so are locked cards (spec 01-model §5): `rename`,
 * `setData` and `runCardAction` (but a `whileLocked` action) reject them. With more than one
 * workspace, `workspaceId` names the slice an action applies to (absent = the active one,
 * core/workspaces.ts); this reducer ignores it. Every action that changes a card's own record
 * carries the tool's `stamp` (decision 150): `addChild` and `copy` stamp the new cards' `created*`
 * and `updated*`, the others the changed card's `updated*` (`trash` and `archive` also take
 * `binned.at` from it); `applyRecords` with a stamp stamps every card it writes. `tick` (store
 * only) records the time a summary `wakeAt` passed (spec 04-facts-query §7), so subscribers read
 * the summaries again. `select` sets the multi-selection (spec 03-views §3.3, decision 157): live
 * siblings of one parent, each once; `[]` clears it. `runCardAction` runs a type's action on `ids`
 * (one card, or for a `batch` action several of one type) and applies every changed card's data
 * all-or-nothing as one step (decision 157).
 */
export type WorkspaceAction = (
  | { type: "focus"; id: CardId }
  | { type: "select"; ids: readonly CardId[] }
  | { type: "rename"; id: CardId; title: string; stamp: Stamp }
  | {
      type: "addChild";
      id: CardId;
      parentId: CardId;
      cardType?: string;
      title?: string;
      data?: unknown;
      index?: number;
      stamp: Stamp;
    }
  | { type: "setData"; id: CardId; data: unknown; stamp: Stamp }
  | { type: "setTile"; id: CardId; tile: TileOverride | undefined; stamp: Stamp }
  | {
      type: "runCardAction";
      ids: readonly CardId[];
      name: string;
      args: JsonObject;
      loaded?: JsonValue;
      stamp: Stamp;
    }
  | { type: "delete"; id: CardId }
  | { type: "trash"; id: CardId; stamp: Stamp }
  | { type: "archive"; id: CardId; stamp: Stamp }
  | { type: "restore"; id: CardId; stamp: Stamp }
  | { type: "move"; id: CardId; newParentId: CardId; index: number; stamp: Stamp }
  | {
      type: "copy";
      id: CardId;
      newParentId: CardId;
      index: number;
      ids: Readonly<Record<CardId, CardId>>;
      stamp: Stamp;
    }
  | { type: "togglePanel"; open: boolean }
  | { type: "dock"; id: CardId; position?: DockPosition }
  | { type: "undock"; id?: CardId; position?: DockPosition }
  | { type: "activateDockTab"; id: CardId; position?: DockPosition }
  | { type: "setDockWidth"; width: number }
  | { type: "setDockHeight"; height: number }
  | { type: "setPanelWidth"; width: number }
  | { type: "setShellLayout"; layout: ShellLayout }
  | { type: "setRowExpanded"; id: CardId; expanded: boolean }
  | { type: "pin"; id: CardId; index?: number }
  | { type: "unpin"; id: CardId }
  | { type: "movePin"; id: CardId; index: number }
  | { type: "setSectionCollapsed"; section: PanelSection; collapsed: boolean }
  | { type: "dismissActions"; id: CardId }
  | { type: "setTheme"; theme: ThemePreference }
  | { type: "setSystemTheme"; mode: ThemeMode }
  | { type: "setSingleKeys"; on: boolean }
  | { type: "setDebugMode"; mode: DebugMode; on: boolean }
  | { type: "setToolApproval"; key: string; allowed: boolean }
  | {
      type: "applyRecords";
      upserts: readonly CardSnapshot[];
      deletes: readonly CardId[];
      stamp?: Stamp;
    }
  | { type: "replaceWorkspace"; state: WorkspaceState }
  | { type: "setSyncStatus"; status: SyncStatus }
  | { type: "setOversize"; oversize: boolean }
  | { type: "notify"; notice: Notice }
  | { type: "dismissNotice"; id: string }
  | { type: "tick"; at: string }
) & {
  readonly workspaceId?: WorkspaceId;
};

/** The workspace store every shell, controller and binding shares. */
export type WorkspaceStore = Store<WorkspaceState, WorkspaceAction>;

export const initialTree: CardNode = {
  id: ROOT_ID,
  title: "ChloroFilOS Workspace",
  autoTitle: false,
  type: DEFAULT_CARD_TYPE,
  data: {},
  capabilities: { canDelete: false, canResize: false, canMove: false },
  ...createdStamps(UNSTAMPED),
  children: [],
};

/**
 * panelVisible and shellLayout stay unset, so the layout's defaults apply (spec 05-shell §1.2);
 * root's children are listed on first load.
 */
export const initialState: WorkspaceState = {
  tree: initialTree,
  ui: {
    focusId: ROOT_ID,
    expandedRows: [ROOT_ID],
    recent: [],
    pinned: [],
    theme: "dark",
  },
};

/**
 * The fresh workspace with a root of type `def` and its default data (spec 09-architecture §5
 * `rootType`); the built-in `container` root is `initialState` itself.
 */
export function initialStateFor(def: CardTypeDef): WorkspaceState {
  if (def.type === DEFAULT_CARD_TYPE) return initialState;
  return { ...initialState, tree: { ...initialTree, type: def.type, data: def.defaultData() } };
}

function withExpanded(rows: readonly CardId[], ids: readonly CardId[]): readonly CardId[] {
  const missing = ids.filter((id) => !rows.includes(id));
  return missing.length === 0 ? rows : [...rows, ...missing];
}

function pruneIds(ids: readonly CardId[], tree: CardNode): readonly CardId[] {
  const kept = ids.filter((id) => selectNode(tree, id));
  return kept.length === ids.length ? ids : kept;
}

/** `ids` without those that are gone or in a bin. */
function pruneHidden(ids: readonly CardId[], tree: CardNode): readonly CardId[] {
  const kept = ids.filter((id) => selectNode(tree, id) && !selectInBin(tree, id));
  return kept.length === ids.length ? ids : kept;
}

/**
 * `ui` made consistent with `tree` (spec 01-model §3), after an action and on load
 * (`parseWorkspace`, with `tree` as `previousTree`): ids that no longer name a card are pruned,
 * binned cards leave Recent, the expanded rows and the selection (pins stay, spec 05-shell §4.6),
 * and a focus that is gone or in a bin falls back: on load to its bin (as `focus`, its bin item
 * highlighted), after an action to the nearest ancestor of `previousFocus` in `previousTree` that
 * survives outside the bins (for a binned card there, of its item's former parent), else root. A
 * `binItem` that is no longer a bin item is dropped, and a docked card that is gone, in a bin, no
 * longer dockable (`canDock` off) or now the focus is undocked (spec 05-shell §1.2). Returns `ui`
 * itself when nothing changed.
 */
export function repairUi(
  ui: UiState,
  tree: CardNode,
  previousTree: CardNode,
  previousFocus: CardId,
): UiState {
  const shown = (id: CardId) => !!selectNode(tree, id) && !selectInBin(tree, id);
  let focusId = ui.focusId;
  let item = ui.binItem;
  if (!shown(focusId)) {
    const binItem = tree === previousTree ? selectBinItem(tree, focusId) : undefined;
    const bin = binItem && selectBinOf(tree, binItem.id);
    if (binItem && bin) {
      focusId = bin.id;
      item = binItem.id;
    } else {
      const from = selectBinItem(previousTree, previousFocus)?.binned?.from ?? previousFocus;
      const survivors = selectPath(previousTree, from).filter((n) => shown(n.id));
      focusId = survivors.at(-1)?.id ?? ROOT_ID;
    }
  }
  focusId = selectStageCard(tree, focusId);
  const expandedRows = pruneHidden(ui.expandedRows, tree);
  /**
   * The focus is never listed in Recent (spec 05-shell §2.9), including a focus that just fell
   * back.
   */
  const recent = pruneHidden(ui.recent, tree).filter((id) => id !== focusId);
  const pinned = pruneIds(ui.pinned, tree);
  const dismissed = ui.dismissedActions && pruneIds(ui.dismissedActions, tree);
  const selection = ui.selection && pruneHidden(ui.selection, tree);
  const keepItem = item !== undefined && selectBinOf(tree, item) !== undefined;
  const keepDock = keepsDock(tree, { ...ui, focusId });
  const keepBottom = keepsDock(tree, { ...ui, focusId }, "bottom");
  if (
    keepDock === (ui.dockedCardId !== undefined) &&
    keepBottom === (ui.bottomDockedCardId !== undefined) &&
    keepItem === (ui.binItem !== undefined) &&
    item === ui.binItem &&
    focusId === ui.focusId &&
    expandedRows === ui.expandedRows &&
    recent.length === ui.recent.length &&
    pinned === ui.pinned &&
    dismissed === ui.dismissedActions &&
    selection === ui.selection
  ) {
    return ui;
  }
  const { binItem: _item, dockedCardId, bottomDockedCardId, selection: _selection, ...rest } = ui;
  return {
    ...rest,
    ...(keepDock ? { dockedCardId } : {}),
    ...(keepBottom ? { bottomDockedCardId } : {}),
    focusId,
    expandedRows,
    recent,
    pinned,
    ...(dismissed ? { dismissedActions: dismissed } : {}),
    ...(selection && selection.length > 0 ? { selection } : {}),
    ...(keepItem && item !== undefined ? { binItem: item } : {}),
  };
}

/**
 * Recent after leaving `left` for `focusId` (spec 05-shell §2.9): `left` to the front,
 * deduplicated.
 */
function withRecent(recent: readonly CardId[], left: CardId, focusId: CardId): readonly CardId[] {
  return [left, ...recent.filter((id) => id !== left && id !== focusId)].slice(0, MAX_RECENT);
}

/** Whether action `name` of `type` runs on a locked card (`whileLocked`, spec 01-model §5). */
function whileLockedAction(type: string | undefined, name: string): boolean {
  const actions = type === undefined ? undefined : getCardType(type)?.actions;
  return !!actions && Object.hasOwn(actions, name) && actions[name]?.whileLocked === true;
}

function setTree(state: WorkspaceState, tree: CardNode): WorkspaceState {
  return tree === state.tree ? state : { ...state, tree };
}

/**
 * The reducer (spec 01-model §3). After any change to the tree, auto-titled link cards take their
 * target's title (spec 04-facts-query §6).
 */
export function reducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  const next = reduce(state, action);
  const prunedTree = next.tree === state.tree ? next.tree : pruneDockTree(next.tree);
  const pruned = prunedTree === next.tree ? next : { ...next, tree: prunedTree };
  const nextState = syncDockUi(pruned);
  return nextState.tree === state.tree ? nextState : withLinkTitles(nextState);
}

/**
 * The dock slots follow their dock cards (decisions 246, 247): `ui.dockedCardId` /
 * `bottomDockedCardId` name the card the slot shows, the target of its dock card's active link.
 * An active target that is the stage card or no longer dockable loses its link first (the next
 * tab shows; spec 05-shell §1.4: never the stage card). A slot naming a card in no dock card (a
 * stored or imported `ui`) gets a dock card holding it.
 */
function syncDockUi(state: WorkspaceState): WorkspaceState {
  let { tree, ui } = state;
  for (const position of ["side", "bottom"] as const) {
    let target = selectDockActiveTargetId(tree, position);
    const held = selectDocked(ui, position);
    if (
      target === undefined &&
      held !== undefined &&
      held !== ui.focusId &&
      selectDockable(tree, held) &&
      !tree.children.some(
        (c) => c.type === DOCK_TYPE && c.children.some((l) => linkTargetId(l) === held),
      )
    ) {
      const adopted = dockCardInTree(tree, held, position);
      if (adopted) {
        tree = adopted.tree;
        target = held;
      }
    }
    while (target !== undefined && (target === ui.focusId || !selectDockable(tree, target))) {
      tree = removeDockLink(tree, target, position);
      target = selectDockActiveTargetId(tree, position);
    }
    if (selectDocked(ui, position) === target) continue;
    ui =
      target === undefined
        ? withoutDocked(ui, position)
        : {
            ...ui,
            ...(position === "bottom" ? { bottomDockedCardId: target } : { dockedCardId: target }),
          };
  }
  return tree === state.tree && ui === state.ui ? state : { ...state, tree, ui };
}

/**
 * `state` with the restored dock tab `linkId` shown; a stage inside the card it shows moves to that
 * card's parent, as `dock` does (spec 05-shell §1.4: never the stage card).
 */
function showDockTab(state: WorkspaceState, linkId: CardId): WorkspaceState {
  const { ui } = state;
  const tree = activateDockTabInTree(state.tree, linkId);
  const link = selectNode(tree, linkId);
  const target = link && linkTargetId(link);
  const parent = target === undefined ? undefined : selectParent(tree, target);
  const holdsFocus = selectPath(tree, ui.focusId).some((n) => n.id === target);
  const shown = { ...state, tree };
  return parent && holdsFocus ? reduce(shown, { type: "focus", id: parent.id }) : shown;
}

/** `tree` without the dock card of `position` (closing the slot, every tab with it). */
function withoutDockCard(tree: CardNode, position: DockPosition): CardNode {
  const id = dockCardId(position);
  return tree.children.some((c) => c.id === id)
    ? { ...tree, children: tree.children.filter((c) => c.id !== id) }
    : tree;
}

/** `ui` with the dock slot `position` empty. */
function withoutDocked(ui: UiState, position: DockPosition): UiState {
  if (position === "bottom") {
    const { bottomDockedCardId: _bottom, ...rest } = ui;
    return rest;
  }
  const { dockedCardId: _side, ...rest } = ui;
  return rest;
}

/**
 * `focus` auto-expands every ancestor so the focused row is visible in the tree (spec 05-shell
 * §2.3); a binned card focuses its bin (the trash, the archive owner) with its bin item as
 * `binItem` (spec 01-model §3), and every other focus clears it (the bin again included). A
 * whitespace-only `rename` reverts (DS §2.2): a blank title is never persisted. A `rename` to the
 * title the card has only turns `autoTitle` off (spec 05-shell §4.3). An `addChild` with a
 * non-blank `title` starts with it (`autoTitle` off) when the type allows renaming, even when its
 * data is locked; otherwise the card gets its suggested title.
 */
function reduce(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  const { tree, ui } = state;
  switch (action.type) {
    case "focus": {
      const item = selectBinItem(tree, action.id)?.id;
      const bin = item === undefined ? undefined : selectBinOf(tree, item)?.id;
      const id = selectStageCard(tree, bin ?? action.id);
      const same = id === ui.focusId && item === ui.binItem;
      if (!selectNode(tree, id) || same || selectDockSlot(state, id) !== undefined) return state;
      const moved = id !== ui.focusId;
      const { binItem: _item, selection, ...rest } = ui;
      const keep = !moved && selection ? { selection } : {};
      const next: UiState = {
        ...rest,
        focusId: id,
        expandedRows: withExpanded(ui.expandedRows, ancestorIds(tree, id)),
        recent: moved ? withRecent(ui.recent, ui.focusId, id) : ui.recent,
        ...keep,
        ...(item === undefined ? {} : { binItem: item }),
      };
      return { ...state, ui: next };
    }

    case "select": {
      const ids = [...new Set(action.ids)];
      const current = ui.selection ?? [];
      if (ids.length === current.length && ids.every((id, i) => id === current[i])) return state;
      if (ids.length === 0) {
        const { selection: _cleared, ...rest } = ui;
        return { ...state, ui: rest };
      }
      const parents = new Set(ids.map((id) => selectParent(tree, id)?.id));
      const live = ids.every((id) => selectNode(tree, id) && !selectInBin(tree, id));
      if (!live || parents.size !== 1 || parents.has(undefined)) return state;
      return { ...state, ui: { ...ui, selection: ids } };
    }

    case "rename": {
      const node = selectNode(tree, action.id);
      const title = normalizeTitle(action.title);
      if (!node || !title || !capabilitiesOf(node).canRename) return state;
      if (title === node.title && !node.autoTitle) return state;
      if (editProblem(tree, action.id) !== true) return state;
      return setTree(
        state,
        updateNode(tree, action.id, (n) =>
          touched({ ...n, title, autoTitle: false }, action.stamp),
        ),
      );
    }

    case "addChild": {
      const { id, parentId, cardType, title, data } = action;
      if (selectNode(tree, id) || addChildProblem(tree, parentId, cardType, data) !== true) {
        return state;
      }
      const parentType = getCardType(selectNode(tree, parentId)?.type ?? "");
      const type = childTypeOf(parentType, cardType);
      const def = getCardType(type);
      if (!def) return state;
      const value = storedData(tree, type, data);
      const given =
        title === undefined || def.defaultCapabilities?.canRename === false
          ? ""
          : normalizeTitle(title);
      const node: CardNode = {
        id,
        title: given === "" ? suggestedTitle(state, parentId, def, value) : given,
        autoTitle: given === "",
        type,
        data: value === undefined ? def.defaultData() : value,
        capabilities: { ...def.defaultCapabilities },
        ...createdStamps(action.stamp),
        children: [],
      };
      return setTree(
        state,
        updateNode(tree, parentId, (n) => ({
          ...n,
          children: insertAt(n.children, Math.max(0, action.index ?? n.children.length), node),
        })),
      );
    }

    case "setData": {
      const node = selectNode(tree, action.id);
      const def = node && getCardType(node.type);
      if (!node || !def || node.data === action.data || !dataValid(def, action.data)) return state;
      if (editProblem(tree, action.id) !== true) return state;
      const parent = selectParent(tree, action.id);
      if (parent && fieldsProblem(tree, parent.id, node.type, action.data) !== true) return state;
      const data = storedData(tree, node.type, action.data, node.id);
      if (data === undefined) return state;
      return setTree(
        state,
        updateNode(tree, action.id, (n) => touched({ ...n, data }, action.stamp)),
      );
    }

    case "setTile": {
      const node = selectNode(tree, action.id);
      if (!node || sameTileOverride(node.tile, action.tile)) return state;
      const tile = action.tile && parseTileSpan(action.tile);
      if (typeof tile === "string") return state;
      if (editProblem(tree, action.id) !== true) return state;
      return setTree(
        state,
        updateNode(tree, action.id, ({ tile: _tile, ...n }) =>
          touched(tile ? { ...n, tile } : n, action.stamp),
        ),
      );
    }

    case "runCardAction": {
      const nodes = action.ids.map((id) => selectNode(tree, id));
      const outcome = runCardAction(nodes, action.name, action.args, action.loaded);
      if (!outcome.ok || outcome.data.size === 0) return state;
      const whileLocked = whileLockedAction(nodes[0]?.type, action.name);
      let next = tree;
      for (const [id, value] of outcome.data) {
        const node = selectNode(tree, id);
        if (!node || editProblem(tree, id, whileLocked) !== true) return state;
        const data = storedData(tree, node.type, value, id);
        if (data === undefined) return state;
        next = updateNode(next, id, (n) => touched({ ...n, data }, action.stamp));
      }
      return setTree(state, next);
    }

    case "delete": {
      const node = selectNode(tree, action.id);
      if (!node || !deletable(tree, node)) return state;
      const nextTree = removeSubtree(tree, action.id) ?? tree;
      return { ...state, tree: nextTree, ui: repairUi(ui, nextTree, tree, ui.focusId) };
    }

    case "trash": {
      const node = selectNode(tree, action.id);
      const parent = selectParent(tree, action.id);
      const bin = selectTrash(tree);
      if (!node || !parent || !bin || trashProblem(tree, action.id) !== true) return state;
      const { stamp } = action;
      const binned = {
        bin: "trash" as const,
        from: parent.id,
        index: liveIndexOf(parent, node),
        at: stamp.at,
      };
      const nextTree = moveNode(tree, action.id, bin.id, Infinity, (n) =>
        touched({ ...n, binned }, stamp),
      );
      return { ...state, tree: nextTree, ui: repairUi(ui, nextTree, tree, ui.focusId) };
    }

    case "archive": {
      const node = selectNode(tree, action.id);
      const parent = selectParent(tree, action.id);
      const owner = selectArchiveOwner(tree, action.id);
      if (!node || !parent || !owner || archiveProblem(tree, action.id) !== true) return state;
      const { stamp } = action;
      const binned = {
        bin: "archive" as const,
        from: parent.id,
        index: liveIndexOf(parent, node),
        at: stamp.at,
      };
      const nextTree = moveNode(tree, action.id, owner.id, Infinity, (n) =>
        touched({ ...n, binned }, stamp),
      );
      return { ...state, tree: nextTree, ui: repairUi(ui, nextTree, tree, ui.focusId) };
    }

    case "restore": {
      const place = restorePlace(tree, action.id);
      if (isRefusal(place)) return state;
      const nextTree = moveNode(
        tree,
        action.id,
        place.parentId,
        place.index,
        ({ binned: _binned, ...n }) => touched(n, action.stamp),
      );
      return { ...state, tree: nextTree, ui: repairUi(ui, nextTree, tree, ui.focusId) };
    }

    case "move": {
      const { id, newParentId } = action;
      const node = selectNode(tree, id);
      const parent = selectParent(tree, id);
      const index = Math.max(0, action.index);
      if (!node || !parent || placeProblem(tree, id, newParentId, false, index) !== true) {
        return state;
      }
      if (samePlace(parent, node, newParentId, index)) return state;
      const def = parent.id !== newParentId && node.autoTitle && getCardType(node.type);
      const without = def && removeSubtree(tree, id);
      const title =
        def && without
          ? suggestedTitle({ ...state, tree: without }, newParentId, def, node.data)
          : node.title;
      const moved = touched(title === node.title ? node : { ...node, title }, action.stamp);
      return setTree(
        state,
        moveNode(tree, id, newParentId, index, () => moved),
      );
    }

    case "copy": {
      const { id, newParentId } = action;
      const source = selectNode(tree, id);
      if (!source || placeProblem(tree, id, newParentId, true) !== true) return state;
      const fresh = Object.values(action.ids);
      if (new Set(fresh).size !== fresh.length || fresh.some((n) => selectNode(tree, n))) {
        return state;
      }
      const copy = copySubtree(source, action.ids, action.stamp);
      if (!copy) return state;
      const def = getCardType(source.type);
      const taken = new Set(selectNode(tree, newParentId)?.children.map((c) => c.title));
      const sameParent = selectParent(tree, id)?.id === newParentId;
      const title =
        source.autoTitle && def
          ? suggestedTitle(state, newParentId, def, copy.data)
          : copyTitle(source.title, taken, sameParent);
      return setTree(
        state,
        updateNode(tree, newParentId, (p) => ({
          ...p,
          children: insertAt(p.children, Math.max(0, action.index), { ...copy, title }),
        })),
      );
    }

    case "togglePanel":
      if (ui.panelVisible === action.open) return state;
      return { ...state, ui: { ...ui, panelVisible: action.open } };

    case "dock": {
      const position = action.position ?? "side";
      const parent = selectParent(tree, action.id);
      if (!parent || dockProblem(tree, action.id) !== true) return state;
      if (selectDockSlot(state, action.id) === position) {
        if (selectDockActiveTargetId(tree, position) === action.id) return state;
        const nextTree = activateDockTabInTree(tree, action.id, position);
        return nextTree === tree ? state : { ...state, tree: nextTree };
      }
      const res = dockCardInTree(tree, action.id, position);
      if (!res) return state;
      const docked = { ...state, tree: res.tree };
      const holdsFocus = selectPath(tree, ui.focusId).some((n) => n.id === action.id);
      return holdsFocus ? reduce(docked, { type: "focus", id: parent.id }) : docked;
    }

    case "undock": {
      const position = action.position ?? (ui.dockedCardId === undefined ? "bottom" : "side");
      const shown = action.id ?? selectDocked(ui, position);
      const nextTree =
        shown === undefined
          ? withoutDockCard(tree, position)
          : removeDockLink(tree, shown, position);
      if (nextTree === tree && selectDocked(ui, position) === undefined) return state;
      const parent = shown === undefined ? undefined : selectParent(tree, shown);
      const undocked = { ...state, tree: nextTree, ui: withoutDocked(ui, position) };
      return parent ? reduce(undocked, { type: "focus", id: parent.id }) : undocked;
    }

    case "activateDockTab": {
      const nextTree = activateDockTabInTree(tree, action.id, action.position);
      if (nextTree === tree) return state;
      return { ...state, tree: nextTree };
    }

    case "setDockWidth": {
      const width = clampDockWidth(action.width);
      if (ui.dockWidth === width) return state;
      return { ...state, ui: { ...ui, dockWidth: width } };
    }

    case "setDockHeight": {
      const height = clampDockHeight(action.height);
      if (ui.dockHeight === height) return state;
      return { ...state, ui: { ...ui, dockHeight: height } };
    }

    case "setPanelWidth": {
      const width = clampPanelWidth(action.width);
      if (ui.panelWidth === width) return state;
      return { ...state, ui: { ...ui, panelWidth: width } };
    }

    case "setShellLayout": {
      if (ui.shellLayout === action.layout && ui.panelVisible === undefined) return state;
      const { panelVisible, ...rest } = ui;
      const next: UiState = { ...rest, shellLayout: action.layout };
      return { ...state, ui: next };
    }

    case "setRowExpanded": {
      const node = selectNode(tree, action.id);
      if (!node || action.expanded === ui.expandedRows.includes(action.id)) return state;
      const expandedRows = action.expanded
        ? [...ui.expandedRows, action.id]
        : ui.expandedRows.filter((id) => id !== action.id);
      return { ...state, ui: { ...ui, expandedRows } };
    }

    case "pin": {
      if (!selectNode(tree, action.id) || ui.pinned.includes(action.id)) return state;
      const pinned = placeAt(ui.pinned, action.id, action.index ?? ui.pinned.length);
      return { ...state, ui: { ...ui, pinned } };
    }

    case "unpin": {
      if (!ui.pinned.includes(action.id)) return state;
      return { ...state, ui: { ...ui, pinned: ui.pinned.filter((id) => id !== action.id) } };
    }

    case "movePin": {
      if (!ui.pinned.includes(action.id)) return state;
      const pinned = placeAt(ui.pinned, action.id, action.index);
      if (pinned.every((id, i) => id === ui.pinned[i])) return state;
      return { ...state, ui: { ...ui, pinned } };
    }

    case "setSectionCollapsed": {
      const collapsed = ui.collapsedSections ?? [];
      if (collapsed.includes(action.section) === action.collapsed) return state;
      const collapsedSections = action.collapsed
        ? [...collapsed, action.section]
        : collapsed.filter((section) => section !== action.section);
      return { ...state, ui: { ...ui, collapsedSections } };
    }

    case "dismissActions": {
      const dismissed = ui.dismissedActions ?? [];
      if (!selectNode(tree, action.id) || dismissed.includes(action.id)) return state;
      return { ...state, ui: { ...ui, dismissedActions: [...dismissed, action.id] } };
    }

    case "setTheme":
      if (ui.theme === action.theme) return state;
      return { ...state, ui: { ...ui, theme: action.theme } };

    case "setSystemTheme": {
      if ((state.systemTheme ?? "dark") === action.mode) return state;
      const { systemTheme: _, ...rest } = state;
      return action.mode === "dark" ? rest : { ...rest, systemTheme: action.mode };
    }

    case "setSingleKeys": {
      if ((ui.singleKeys !== false) === action.on) return state;
      const { singleKeys: _off, ...rest } = ui;
      return { ...state, ui: action.on ? rest : { ...rest, singleKeys: false } };
    }

    case "setDebugMode": {
      const debugModes = withDebugMode(ui.debugModes, action.mode, action.on);
      if (debugModes === ui.debugModes) return state;
      const { debugModes: _modes, ...rest } = ui;
      return { ...state, ui: debugModes ? { ...rest, debugModes } : rest };
    }

    case "setToolApproval": {
      const toolApprovals = withToolApproval(ui.toolApprovals, action.key, action.allowed);
      if (toolApprovals === ui.toolApprovals) return state;
      const { toolApprovals: _approvals, ...rest } = ui;
      return { ...state, ui: toolApprovals ? { ...rest, toolApprovals } : rest };
    }

    case "applyRecords": {
      const { upserts, stamp } = action;
      const ready = prepareDockRecords(tree, upserts, action.deletes, stamp);
      const nextTree = applyRecords(ready.tree, upserts, ready.deletes, stamp);
      if (!nextTree || nextTree === tree || selectTrashCount(nextTree) > 1) return state;
      const closed = (["side", "bottom"] as const).filter(
        (p) => selectDockNode(tree, p) && !selectDockNode(nextTree, p),
      );
      const next = {
        ...state,
        tree: nextTree,
        ui: closed.reduce(withoutDocked, repairUi(ui, nextTree, tree, ui.focusId)),
      };
      return upserts
        .filter((r) => isDockCardId(r.parentId ?? "") && !selectNode(tree, r.id))
        .reduce((s, tab) => showDockTab(s, tab.id), next);
    }

    case "replaceWorkspace": {
      const next = action.state;
      return { ...state, tree: next.tree, ui: repairUi(next.ui, next.tree, tree, ui.focusId) };
    }

    case "setSyncStatus":
      if (jsonEqual(state.sync ?? SAVED_STATUS, action.status)) return state;
      return { ...state, sync: action.status };

    case "setOversize": {
      if ((state.oversize ?? false) === action.oversize) return state;
      const { oversize: _, ...rest } = state;
      return action.oversize ? { ...rest, oversize: true } : rest;
    }

    case "notify":
      return { ...state, notices: [...(state.notices ?? []), action.notice].slice(-MAX_NOTICES) };

    case "dismissNotice": {
      const notices = state.notices ?? [];
      const kept = notices.filter((n) => n.id !== action.id);
      return kept.length === notices.length ? state : { ...state, notices: kept };
    }

    case "tick":
      return state.tick === action.at ? state : { ...state, tick: action.at };
  }
}

/**
 * `modes` with `mode` turned on or off, in `DEBUG_MODES` order (decision 216); undefined when none
 * is left; the same array when nothing changed.
 */
export function withDebugMode(
  modes: readonly DebugMode[] | undefined,
  mode: DebugMode,
  on: boolean,
): readonly DebugMode[] | undefined {
  if ((modes?.includes(mode) ?? false) === on) return modes;
  const wanted = new Set(modes);
  if (on) wanted.add(mode);
  else wanted.delete(mode);
  const next = DEBUG_MODES.filter((m) => wanted.has(m));
  return next.length > 0 ? next : undefined;
}

/**
 * `approvals` with `key` added or removed, sorted (decision 265); undefined when none is left;
 * the same array when nothing changed.
 */
export function withToolApproval(
  approvals: readonly string[] | undefined,
  key: string,
  allowed: boolean,
): readonly string[] | undefined {
  if ((approvals?.includes(key) ?? false) === allowed) return approvals;
  const wanted = new Set(approvals);
  if (allowed) wanted.add(key);
  else wanted.delete(key);
  const next = [...wanted].sort();
  return next.length > 0 ? next : undefined;
}
