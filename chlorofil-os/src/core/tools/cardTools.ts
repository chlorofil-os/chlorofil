/**
 * Card tools `workspace.card.*` and `workspace.share.copyLink` (spec 07-commands §5): read, create,
 * edit, move, copy and delete cards. Each validates through its schema and `canCall`, then
 * dispatches spec 01-model §3 actions; none edits state.
 */
import type { AuditEntry } from "../audit";
import { BLOBS_UNAVAILABLE, type BlobStore, orphanedBlobs, removeBlobs } from "../blobs";
import { cardMeta, dataAsJson, subtreeIds } from "../cardInfo";
import { htmlAppProblem, inlineAppDomains } from "../flags";
import type { CommandRegistry, ToolEnv } from "../commandTypes";
import { ToolError } from "../toolResults";
import { type JsonObject, jsonEqual, type JsonValue } from "../jsonSchema";
import {
  type CardId,
  type CardNode,
  liveChildren,
  liveIndexOf,
  type Stamp,
  TRASH_TYPE,
  type WorkspaceState,
} from "../model";
import { resolveTileSpan, type TileConfig, tileGridOf, TILE_SPAN_MAX } from "../tiles";
import { planTile } from "./tilePlan";
import {
  CANVAS_MAX,
  type CanvasPlacement,
  canvasPlacements,
  canvasPositionsOf,
  raisedZ,
  withChildPosition,
} from "../canvas";
import { MAX_TITLE_LENGTH, normalizeTitle } from "../naming";
import { selectPathEntries } from "../pathContext";
import { idTaken, isRefusal, NOT_FOUND, outsideScope, type Refusal, refuse } from "../refusal";
import { dataValid, describeCard, getCardType, isLeafType } from "../registry";
import { deletedCards, deleteProblem, runDeleteHooks } from "../trash";
import {
  addChildProblem,
  childTypeOf,
  editProblem,
  fieldsProblem,
  invalidData,
  linkDataProblem,
  placeProblem,
  samePlace,
} from "../rules";
import {
  selectDisplayNumber,
  selectNode,
  selectParent,
  selectPath,
  selectSummary,
  selectTrash,
} from "../selectors";
import type { WorkspaceAction } from "../workspace";
import {
  CARD_ID,
  CARD_IDS,
  cardExists,
  cardOrReason,
  commit,
  DESTRUCTIVE,
  IDEMPOTENT,
  idsOf,
  INDEX,
  MUTATING,
  NEW_CARD_ID,
  planSteps,
  READ_ONLY,
  renamable,
  requireCard,
} from "./common";

/**
 * `structuredContent` of `workspace.card.delete` (spec 07-commands §5): the card, its title (the
 * card is gone, so the result names it), how many cards went, the card included.
 */
export const DELETE_OUTPUT = {
  type: "object",
  properties: {
    id: { type: "string" },
    title: { type: "string" },
    deleted: { type: "integer", minimum: 1 },
  },
  required: ["id", "title", "deleted"],
} as const;

/** What `workspace.share.copyLink` needs from the shell. */
export interface CardToolHooks {
  /** Copies the card's deep link (a browser module); `copied` false = the clipboard refused. */
  readonly copyLink: (id: CardId) => Promise<{ readonly url: string; readonly copied: boolean }>;
  /**
   * The backend's blob store while the mount has one (spec 06-persistence-sync §10, decision 164):
   * types made from a file are created only while it is advertised, and a permanent delete
   * removes the blobs it orphans (decision 200).
   */
  readonly blobs?: () => BlobStore | undefined;
  /** The workspace's undo history, whose snapshots keep their blobs (decision 200). */
  readonly undoHistory?: () => readonly AuditEntry[];
}

/** The stamp of a plan `canCall` makes and never dispatches. */
const NO_STAMP: Stamp = { at: "", by: "" };

/** A `workspace.card.setTile` axis: whole tracks, 1–6. */
const TILE_AXIS = {
  type: "integer",
  minimum: 1,
  maximum: TILE_SPAN_MAX,
  description: "Grid tracks, 1-6.",
} as const;

/** A `workspace.card.setPosition` axis: grid cells, 0–999. */
const CANVAS_AXIS = {
  type: "integer",
  minimum: 0,
  maximum: CANVAS_MAX,
  description: "Grid cells from the top-left, 0-999.",
} as const;

/**
 * Where `parent`'s live children draw on its canvas (core `canvasPlacements`, decision 254); leaf
 * cards have no cell, they are rows under it (decision 156).
 */
function placementsIn(
  parent: CardNode,
  data: unknown,
  tiles: TileConfig,
): readonly CanvasPlacement[] {
  const grid = tileGridOf({ ...parent, data });
  const tileCards = liveChildren(parent).filter((child) => !isLeafType(child.type));
  const items = tileCards.map((child) => ({
    id: child.id,
    span: resolveTileSpan(child, getCardType(child.type), tiles, grid),
  }));
  return canvasPlacements(items, canvasPositionsOf(grid.options));
}

/**
 * `workspace.card.setPosition` worked out on `state` (decision 255): the parent's `setData` that
 * stores the cell (none when it is already so) and the drawn position after; or the refusal: the
 * card missing, the root, a leaf or a parent whose layout is not `canvas` (`layoutFixed`), the card or
 * the parent in a bin or locked, a parent whose data cannot take a `positions` entry
 * (`notEditable`).
 */
function planPosition(
  state: WorkspaceState,
  tiles: TileConfig,
  cardId: CardId,
  x: number | undefined,
  y: number | undefined,
  stamp: Stamp,
): { readonly action?: WorkspaceAction; readonly at: CanvasPlacement } | Refusal {
  const node = cardOrReason(state, cardId);
  if (isRefusal(node)) return node;
  const parent = selectParent(state.tree, cardId);
  if (!parent) return refuse("layoutFixed", "The workspace root has no position", { cardId });
  if (tileGridOf(parent).layout !== "canvas" || isLeafType(node.type)) {
    const reason = "Cards here are not placed freely";
    return refuse("layoutFixed", reason, { cardId, parentId: parent.id });
  }
  const editable = editProblem(state.tree, cardId);
  if (editable !== true) return editable;
  const parentEditable = editProblem(state.tree, parent.id);
  if (parentEditable !== true) return parentEditable;
  const live = new Set(liveChildren(parent).map((c) => c.id));
  const current = placementsIn(parent, parent.data, tiles).find((p) => p.id === cardId);
  if (!current) return NOT_FOUND;
  const options = tileGridOf(parent).options;
  const asking = x !== undefined || y !== undefined;
  const at = asking
    ? {
        x: x ?? current.x,
        y: y ?? current.y,
        z: raisedZ(canvasPositionsOf(options), cardId, live),
      }
    : undefined;
  const data = withChildPosition(parent.data, cardId, at, live);
  const after = placementsIn(parent, data, tiles).find((p) => p.id === cardId) ?? current;
  if (jsonEqual(data, parent.data)) return { at: after };
  const parentDef = getCardType(parent.type);
  if (!parentDef || !dataValid(parentDef, data)) {
    const reason = "This card's parent cannot keep positions";
    return refuse("notEditable", reason, { cardId, parentId: parent.id });
  }
  return { action: { type: "setData", id: parent.id, data, stamp }, at: after };
}

/**
 * Why a `type` card made from an uploaded file (`fromFile`, decision 164) cannot be created with
 * `data` now: no blob store advertised, or no data (the upload comes first); else true.
 */
function fileTypeProblem(
  blobs: CardToolHooks["blobs"],
  type: string,
  data: unknown,
): true | Refusal {
  const def = getCardType(type);
  if (!def?.fromFile) return true;
  if (!blobs?.()?.available()) return BLOBS_UNAVAILABLE;
  return data === undefined ? invalidData(def) : true;
}

/**
 * A title argument: its length is checked after trimming (`titleProblem`), so surrounding
 * whitespace never makes a valid title too long.
 */
const TITLE = {
  type: "string",
  minLength: 1,
  description: `1–${MAX_TITLE_LENGTH} characters once surrounding whitespace is trimmed.`,
} as const;
const CARD_TYPE = {
  type: "string",
  minLength: 1,
  maxLength: 40,
  description: 'A registered card type: "container", "note", …',
} as const;
const DATA = { description: "Card data; must be valid for the card's type." } as const;
/** `structuredContent` of `workspace.card.create` and `workspace.card.copy`: the new card. */
export const CREATE_OUTPUT = {
  type: "object",
  properties: { id: { type: "string" }, number: { type: "string" } },
  required: ["id", "number"],
} as const;

/** `structuredContent` of `workspace.card.move`: the card, its parent and its new number. */
export const MOVE_OUTPUT = {
  type: "object",
  properties: { id: { type: "string" }, parentId: { type: "string" }, number: { type: "string" } },
  required: ["id", "parentId", "number"],
} as const;

const BLANK_TITLE = refuse("blankTitle", "The title is blank");

/**
 * A title longer than `MAX_TITLE_LENGTH` characters (code points) once trimmed, as the schema
 * check would word it (`invalidArguments`); a blank one is the handler's `blankTitle`.
 */
function titleProblem(title: string | undefined): true | Refusal {
  if (title === undefined || Array.from(title.trim()).length <= MAX_TITLE_LENGTH) return true;
  const details = `/title must have at most ${MAX_TITLE_LENGTH} characters once trimmed`;
  return refuse("invalidArguments", `Invalid arguments: ${details}`, { details });
}

/**
 * The arguments of `workspace.card.create` under `parentId`, each optional part left out when
 * undefined: the one builder for `ctx.addChild` and the inbound add-child event.
 */
export function createArgs(
  parentId: CardId,
  type?: string,
  data?: JsonValue,
  title?: string,
): JsonObject {
  return {
    parentId,
    ...(type === undefined ? {} : { type }),
    ...(data === undefined ? {} : { data }),
    ...(title === undefined ? {} : { title }),
  };
}

function listed(tree: CardNode, node: CardNode) {
  return { meta: cardMeta(tree, node), summary: selectSummary(tree, node.id) };
}

/** Arguments of a copy: `workspace.card.copy`'s, also run by `workspace.template.use`. */
export interface CopyArgs {
  readonly cardId: CardId;
  readonly newParentId?: CardId | undefined;
  readonly index?: number | undefined;
}

/**
 * `workspace.card.copy`'s precondition past the registry's scope step: the card exists, and the
 * destination (`newParentId`, else the card's own parent for a copy beside it) is in the caller's
 * scope and takes the copy. The source's scope is the registry's step, so a tool that copies a
 * card outside the scope as read-only input (`workspace.template.use`) calls this directly.
 * `state` defaults to the call's (a later step of an id list passes the state the steps before it
 * left).
 */
export function copyProblem(
  env: ToolEnv,
  cardId: CardId,
  newParentId?: CardId,
  state: WorkspaceState = env.state,
): true | Refusal {
  const node = cardOrReason(state, cardId);
  if (isRefusal(node)) return node;
  const parentId = newParentId ?? selectParent(state.tree, cardId)?.id;
  if (parentId === undefined) return placeProblem(state.tree, cardId, cardId, true);
  if (!env.inScope(parentId)) return outsideScope(parentId);
  return placeProblem(state.tree, cardId, parentId, true);
}

/**
 * The `copy` action of a copy (spec 05-shell §4.9) on `state`: new ids for the whole subtree, into
 * `newParentId` at `index` (last if omitted), or right after the card in its own parent; with the
 * new card's id.
 */
function copyAction(
  env: ToolEnv,
  state: WorkspaceState,
  { cardId, newParentId, index }: CopyArgs,
): { readonly action: WorkspaceAction; readonly id: CardId } {
  const { tree } = state;
  const source = requireCard(state, cardId);
  const parent = selectParent(tree, cardId);
  const parentId = newParentId ?? parent?.id ?? cardId;
  const siblings = liveChildren(requireCard(state, parentId));
  const at =
    newParentId === undefined && parent
      ? liveIndexOf(parent, source) + 1
      : Math.min(index ?? siblings.length, siblings.length);
  const ids = Object.fromEntries(subtreeIds(tree, cardId).map((id) => [id, env.newId()]));
  const action: WorkspaceAction = {
    type: "copy",
    id: cardId,
    newParentId: parentId,
    index: at,
    ids,
    stamp: env.stamp(),
  };
  return { action, id: ids[cardId] ?? "" };
}

/**
 * Commits the copy (spec 05-shell §4.9): new ids for the whole subtree, into `newParentId` at
 * `index` (last if omitted), or right after the card in its own parent; returns the new card's id
 * and number.
 */
export function copyCard(env: ToolEnv, args: CopyArgs): { id: CardId; number: string } {
  const { action, id } = copyAction(env, env.state, args);
  const state = commit(env, action, "The card could not be copied");
  return { id, number: selectDisplayNumber(state.tree, id) };
}

/** The ids of `ids` without those inside another of them (a subtree goes with its root). */
export function topmost(state: WorkspaceState, ids: readonly CardId[]): readonly CardId[] {
  const named = new Set(ids);
  return ids.filter((id) =>
    selectPath(state.tree, id)
      .slice(0, -1)
      .every((n) => !named.has(n.id)),
  );
}

/**
 * The place a card of an id-list move or copy takes in `newParentId` (spec 07-commands §5.2: the
 * ids keep their order on arrival): just before `anchor` (the child at the asked index when the
 * call began, not itself moved), else last; among the children other than the card itself.
 */
function arrivalIndex(
  state: WorkspaceState,
  id: CardId,
  newParentId: CardId,
  anchor: CardId | undefined,
): number {
  const parent = selectNode(state.tree, newParentId);
  const children = (parent ? liveChildren(parent) : []).filter((c) => c.id !== id);
  const at = anchor === undefined ? -1 : children.findIndex((c) => c.id === anchor);
  return at === -1 ? children.length : at;
}

/** The child of `newParentId` at `index` when the call begins that is not one of `ids`. */
function anchorOf(
  state: WorkspaceState,
  ids: readonly CardId[],
  newParentId: CardId,
  index: number | undefined,
): CardId | undefined {
  if (index === undefined) return undefined;
  const named = new Set(ids);
  const parent = selectNode(state.tree, newParentId);
  return (parent ? liveChildren(parent) : []).slice(index).find((c) => !named.has(c.id))?.id;
}

/** The actions of an id-list move (spec 07-commands §5.2), each checked on the state before it. */
function moveSteps(env: ToolEnv, ids: readonly CardId[], newParentId: CardId, index?: number) {
  const anchor = anchorOf(env.state, ids, newParentId, index);
  const stamp = env.stamp();
  const actionOf = (id: CardId, state: WorkspaceState): WorkspaceAction | undefined => {
    const node = selectNode(state.tree, id);
    const parent = selectParent(state.tree, id);
    const to = arrivalIndex(state, id, newParentId, anchor);
    if (!node || (parent && samePlace(parent, node, newParentId, to))) return undefined;
    return { type: "move", id, newParentId, index: to, stamp };
  };
  const check = (id: CardId, state: WorkspaceState) =>
    placeProblem(state.tree, id, newParentId, false, arrivalIndex(state, id, newParentId, anchor));
  return { actionOf, check };
}

/**
 * The steps of an id-list copy (spec 07-commands §5.2): the topmost cards, each copied into
 * `newParentId` in order before the card at `index` (last without), or each right after itself.
 */
function copySteps(
  env: ToolEnv,
  ids: readonly CardId[],
  newParentId: CardId | undefined,
  index: number | undefined,
) {
  const anchor =
    newParentId === undefined ? undefined : anchorOf(env.state, ids, newParentId, index);
  const actionOf = (id: CardId, state: WorkspaceState): WorkspaceAction => {
    const at = newParentId === undefined ? undefined : arrivalIndex(state, id, newParentId, anchor);
    return copyAction(env, state, { cardId: id, newParentId, index: at }).action;
  };
  const check = (id: CardId, state: WorkspaceState) => copyProblem(env, id, newParentId, state);
  return { ids: topmost(env.state, ids), actionOf, check };
}

/** Registers the tools; returns their unregister functions. */
export function registerCardTools(
  registry: CommandRegistry,
  { copyLink, blobs, undoHistory }: CardToolHooks,
): (() => void)[] {
  return [
    registry.register({
      name: "workspace.card.get",
      title: "Get card",
      description:
        "A card's meta (id, title, type, number, child count, capabilities), summary, describe() text and path; its data for the UI only.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID },
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      canCall: ({ cardId }, { state }) => cardExists(state, cardId),
      handler: ({ cardId }, { state, caller }) => {
        const node = requireCard(state, cardId);
        return {
          meta: cardMeta(state.tree, node),
          summary: selectSummary(state.tree, cardId),
          describe: describeCard(node),
          path: selectPathEntries(state, cardId),
          ...(caller === "ui" ? { data: dataAsJson(node) } : {}),
        };
      },
      _meta: { "chlorofil/operationId": "getCard" },
    }),

    registry.register({
      name: "workspace.card.list",
      title: "List cards",
      description:
        "The children of a card (depth 1) or children and grandchildren (depth 2): meta and summary.",
      inputSchema: {
        type: "object",
        properties: {
          parentId: CARD_ID,
          depth: { type: "integer", minimum: 1, maximum: 2, default: 1 },
        },
        required: ["parentId"],
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      canCall: ({ parentId }, { state }) => cardExists(state, parentId),
      handler: ({ parentId, depth = 1 }, { state }) => {
        const parent = requireCard(state, parentId);
        const listedChildren = (n: CardNode) =>
          n.type === TRASH_TYPE ? n.children : liveChildren(n);
        return {
          cards: listedChildren(parent).map((c) => ({
            ...listed(state.tree, c),
            ...(depth > 1 ? { children: listedChildren(c).map((g) => listed(state.tree, g)) } : {}),
          })),
        };
      },
      _meta: { "chlorofil/operationId": "getCard" },
    }),

    registry.register({
      name: "workspace.card.create",
      title: "Create card",
      description:
        "Adds a card of type (default: the parent type's default child type, else container) under parentId, last unless index is given, with data (default: the type's default data), titled by its type's naming rule unless title is given. id, a UUID no card of the workspace has, becomes the card's id, so a repeated create is refused instead of adding a second card. Returns its id and number.",
      inputSchema: {
        type: "object",
        properties: {
          parentId: CARD_ID,
          type: CARD_TYPE,
          title: TITLE,
          data: DATA,
          index: INDEX,
          id: NEW_CARD_ID,
        },
        required: ["parentId"],
        additionalProperties: false,
      },
      outputSchema: CREATE_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      confirmWhen: ({ data }) => inlineAppDomains(data).length > 0,
      canCall: ({ parentId, type, title, data, id }, env) => {
        const long = titleProblem(title);
        if (long !== true) return long;
        if (id !== undefined && selectNode(env.state.tree, id)) return idTaken(id);
        const parent = selectNode(env.state.tree, parentId);
        const childType = childTypeOf(parent && getCardType(parent.type), type);
        const html = htmlAppProblem(env, "workspace.card.create", { type: childType, data });
        if (html !== true) return html;
        const placed = addChildProblem(env.state.tree, parentId, type, data);
        return placed === true ? fileTypeProblem(blobs, childType, data) : placed;
      },
      /**
       * A blank title is refused before anything is added, or it would leave an auto-named card
       * behind. An assistant-channel type (`assistant: true`) created by a caller other than `ui`
       * starts with its default data, `data` ignored: a planted conversation would reach the model
       * as the user's own turns (spec 08-assistant §6). `id` (decision 283) names the card instead
       * of `newId`.
       */
      handler: ({ parentId, type, title, data, index, id: given }, env) => {
        if (title !== undefined && !title.trim()) throw new ToolError(BLANK_TITLE);
        const id = given ?? env.newId();
        const planted =
          env.caller !== "ui" &&
          getCardType(childTypeOf(getCardType(requireCard(env.state, parentId).type), type))
            ?.assistant;
        const add: WorkspaceAction = {
          type: "addChild",
          id,
          parentId,
          ...(type === undefined ? {} : { cardType: type }),
          ...(title === undefined ? {} : { title }),
          ...(data === undefined || planted ? {} : { data }),
          ...(index === undefined ? {} : { index }),
          stamp: env.stamp(),
        };
        const state = commit(env, add, "The card could not be added");
        return { id, number: selectDisplayNumber(state.tree, id) };
      },
      _meta: { "chlorofil/action": "addChild", "chlorofil/operationId": "createCard" },
    }),

    registry.register({
      name: "workspace.card.setData",
      title: "Set card data",
      description:
        "Replaces a card's data with data valid for its type. The card's own full view uses it (ctx.setData); other cards cannot.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, data: DATA },
        required: ["cardId", "data"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ cardId, data }, { state }) => {
        const node = cardOrReason(state, cardId);
        if (isRefusal(node)) return node;
        const def = getCardType(node.type);
        if (!def) {
          const reason = `Cards of the unknown type ${node.type} cannot be edited`;
          return refuse("notEditable", reason, { type: node.type });
        }
        const editable = editProblem(state.tree, cardId);
        if (editable !== true) return editable;
        if (!dataValid(def, data)) return invalidData(def);
        const parent = selectParent(state.tree, cardId);
        const fields = parent ? fieldsProblem(state.tree, parent.id, node.type, data) : true;
        return fields === true ? linkDataProblem(state.tree, cardId, data) : fields;
      },
      /** Idempotent: data equal to the current data changes nothing and is not an error. */
      handler: ({ cardId, data }, env) => {
        if (!jsonEqual(requireCard(env.state, cardId).data, data)) {
          const set: WorkspaceAction = { type: "setData", id: cardId, data, stamp: env.stamp() };
          commit(env, set, "The data could not be set");
        }
        return null;
      },
      _meta: { "chlorofil/action": "setData", "chlorofil/operationId": "patchCard" },
    }),

    registry.register({
      name: "workspace.card.setTile",
      title: "Set tile size",
      description:
        "Sets the size of a card's tile in its parent's grid: cols columns by rows row units, each 1-6 within the card type's and the app's limits; one omitted keeps its current value. shape sets the tile's shape, one the card type allows. breakpoint names the grid width the size is for (default the width the grid has now). Omit cols, rows and shape to reset the size to its default.",
      inputSchema: {
        type: "object",
        properties: {
          cardId: CARD_ID,
          cols: TILE_AXIS,
          rows: TILE_AXIS,
          shape: {
            type: "string",
            enum: ["rect", "circle", "pill", "hexagon"],
            description: "The tile's shape.",
          },
          breakpoint: {
            type: "string",
            minLength: 1,
            maxLength: 32,
            description: "A configured breakpoint name, or base.",
          },
        },
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      canCall: ({ cardId, ...ask }, { state, tiles, tileBreakpoint }) => {
        const plan = planTile(state, tiles, cardId, ask, NO_STAMP, tileBreakpoint);
        return isRefusal(plan) ? plan : true;
      },
      /** Idempotent: the size the card already has changes nothing and is not an error. */
      handler: ({ cardId, ...ask }, env) => {
        const plan = planTile(env.state, env.tiles, cardId, ask, env.stamp(), env.tileBreakpoint);
        if (isRefusal(plan)) throw new ToolError(plan);
        if (plan.action) commit(env, plan.action, "The tile size could not be set");
        const { span, shape, breakpoint } = plan;
        return { id: cardId, cols: span.cols, rows: span.rows, shape, breakpoint };
      },
      _meta: { "chlorofil/action": "setTile", "chlorofil/operationId": "patchCard" },
    }),

    registry.register({
      name: "workspace.card.setPosition",
      title: "Set position",
      description:
        "Places a card at a cell of its parent's canvas (a container whose layout is canvas): x columns and y rows from the top-left, each 0-999, and brings it to the front; one omitted keeps its current value. Omit both to let the canvas place it automatically.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, x: CANVAS_AXIS, y: CANVAS_AXIS },
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      canCall: ({ cardId, x, y }, { state, tiles }) => {
        const plan = planPosition(state, tiles, cardId, x, y, NO_STAMP);
        return isRefusal(plan) ? plan : true;
      },
      /** Idempotent: the cell the card already has, on top, changes nothing and is not an error. */
      handler: ({ cardId, x, y }, env) => {
        const plan = planPosition(env.state, env.tiles, cardId, x, y, env.stamp());
        if (isRefusal(plan)) throw new ToolError(plan);
        if (plan.action) commit(env, plan.action, "The position could not be set");
        return { id: cardId, x: plan.at.x, y: plan.at.y, z: plan.at.z };
      },
      _meta: { "chlorofil/action": "setData", "chlorofil/operationId": "patchCard" },
    }),

    registry.register({
      name: "workspace.card.rename",
      title: "Rename card",
      description:
        "Sets a card's title (1–200 characters; surrounding whitespace is trimmed). The title stays as set: it is no longer derived from the card's place or link target, even when unchanged.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, title: TITLE },
        required: ["cardId", "title"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      canCall: ({ cardId, title }, { state }) => {
        const long = titleProblem(title);
        return long === true ? renamable(state, cardId) : long;
      },
      /**
       * Committing the title the card already has changes nothing, unless it is still automatic:
       * a commit is the user's choice, so it turns `autoTitle` off (spec 05-shell §4.3), one audit
       * entry.
       */
      handler: ({ cardId, title }, env) => {
        const next = normalizeTitle(title);
        if (!next) throw new ToolError(BLANK_TITLE);
        const node = requireCard(env.state, cardId);
        if (next !== node.title || node.autoTitle) {
          const rename: WorkspaceAction = {
            type: "rename",
            id: cardId,
            title: next,
            stamp: env.stamp(),
          };
          commit(env, rename, "The card could not be renamed");
        }
        return { id: cardId, title: next };
      },
      _meta: { "chlorofil/action": "rename", "chlorofil/operationId": "patchCard" },
    }),

    registry.register({
      name: "workspace.card.move",
      title: "Move card",
      description:
        "Moves a card (cardId), or several in order (cardIds, all or none), into newParentId at index among its children (last if omitted). Its current place changes nothing. A reorder (same parent) needs the card's canMove and the parent's canMoveChildren; a re-parent also needs the card's canMoveOut, the parent's canMoveChildrenOut, a destination outside the card and one that takes it (open, accepting and allowing its type, not full). An auto-named card is renamed for its new place.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, cardIds: CARD_IDS, newParentId: CARD_ID, index: INDEX },
        required: ["newParentId"],
        additionalProperties: false,
      },
      outputSchema: MOVE_OUTPUT,
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      canCall: ({ cardId, cardIds, newParentId, index }, env) => {
        const ids = idsOf({ cardId, cardIds });
        if (isRefusal(ids)) return ids;
        if (cardIds === undefined) {
          return placeProblem(env.state.tree, ids[0] ?? "", newParentId, false, index);
        }
        if (!selectNode(env.state.tree, newParentId)) return NOT_FOUND;
        const { actionOf, check } = moveSteps(env, ids, newParentId, index);
        const planned = planSteps(env.state, ids, check, actionOf, (id) => id);
        return isRefusal(planned) ? planned : true;
      },
      /** Idempotent: the card's current place again changes nothing and is not an error. */
      handler: ({ cardId, cardIds, newParentId, index }, env) => {
        const ids = idsOf({ cardId, cardIds });
        if (isRefusal(ids)) throw new ToolError(ids);
        const [first = ""] = ids;
        let state = env.state;
        if (cardIds === undefined) {
          const node = requireCard(env.state, first);
          const parent = selectParent(env.state.tree, first);
          const siblings = liveChildren(requireCard(env.state, newParentId));
          const last = parent?.id === newParentId ? siblings.length - 1 : siblings.length;
          if (!parent || !samePlace(parent, node, newParentId, index)) {
            const to = Math.min(index ?? last, last);
            const move: WorkspaceAction = {
              type: "move",
              id: first,
              newParentId,
              index: to,
              stamp: env.stamp(),
            };
            state = commit(env, move, "The card could not be moved");
          }
        } else {
          const { actionOf } = moveSteps(env, ids, newParentId, index);
          for (const id of ids) {
            const action = actionOf(id, state);
            if (action) state = commit(env, action, "The cards could not be moved", state);
          }
        }
        return {
          id: first,
          parentId: newParentId,
          number: selectDisplayNumber(state.tree, first),
        };
      },
      _meta: { "chlorofil/action": "move", "chlorofil/operationId": "moveCard" },
    }),

    registry.register({
      name: "workspace.card.copy",
      title: "Duplicate card",
      description:
        "Copies a card (cardId), or several in order (cardIds, all or none), and every card inside them, with new ids, into newParentId at index (last if omitted). Without newParentId: each into its own parent, right after it, titled '<title> (copy)'. Every copied card needs canCopy; the destination must take the card. Links inside a copy that point into it point at the copies. Returns the first new card's id and number.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, cardIds: CARD_IDS, newParentId: CARD_ID, index: INDEX },
        additionalProperties: false,
      },
      outputSchema: CREATE_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      canCall: ({ cardId, cardIds, newParentId, index }, env) => {
        const ids = idsOf({ cardId, cardIds });
        if (isRefusal(ids)) return ids;
        if (cardIds === undefined) return copyProblem(env, ids[0] ?? "", newParentId);
        const steps = copySteps(env, ids, newParentId, index);
        const planned = planSteps(env.state, steps.ids, steps.check, steps.actionOf, (id) => id);
        return isRefusal(planned) ? planned : true;
      },
      handler: ({ cardId, cardIds, newParentId, index }, env) => {
        const ids = idsOf({ cardId, cardIds });
        if (isRefusal(ids)) throw new ToolError(ids);
        if (cardIds === undefined) {
          return copyCard(env, { cardId: ids[0] ?? "", newParentId, index });
        }
        const steps = copySteps(env, ids, newParentId, index);
        let state = env.state;
        let first: CardId | undefined;
        for (const id of steps.ids) {
          const action = steps.actionOf(id, state);
          state = commit(env, action, "The cards could not be copied", state);
          if (first === undefined && action.type === "copy") first = action.ids[id];
        }
        const made = first ?? "";
        return { id: made, number: selectDisplayNumber(state.tree, made) };
      },
      _meta: { "chlorofil/action": "copy", "chlorofil/operationId": "createCard" },
    }),

    registry.register({
      name: "workspace.card.delete",
      title: "Delete card",
      description:
        "Deletes a card (cardId), or several (cardIds, all or none), and every card inside them for good. Without a trash card undo (workspace.undo) restores them on this device; with one, only items of a bin (the trash or an archive; not undoable) or the empty trash itself can be deleted: use workspace.card.trash.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, cardIds: CARD_IDS },
        additionalProperties: false,
      },
      outputSchema: DELETE_OUTPUT,
      annotations: DESTRUCTIVE,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      canCall: (args, { state }) => {
        const ids = idsOf(args);
        if (isRefusal(ids)) return ids;
        const steps = topmost(state, ids);
        const planned = planSteps(
          state,
          steps,
          (id, current) => deleteProblem(current.tree, id),
          (id) => ({ type: "delete", id }),
          (id) => id,
        );
        return isRefusal(planned) ? planned : true;
      },
      /**
       * The types' `onDelete` hooks run after the commit (spec 02-card-types §2.1). With a trash
       * the delete is a purge (not undoable), so the blobs it orphans are removed (spec
       * 06-persistence-sync §10, decision 200); without one undo may bring the cards back, so they
       * stay.
       */
      handler: (args, env) => {
        const ids = idsOf(args);
        if (isRefusal(ids)) throw new ToolError(ids);
        const steps = topmost(env.state, ids);
        const cards = deletedCards(env.state, steps);
        const purge = selectTrash(env.state.tree) !== undefined;
        const [first = ""] = steps;
        const title = requireCard(env.state, first).title;
        let state = env.state;
        for (const id of steps) {
          state = commit(env, { type: "delete", id }, "The card could not be deleted", state);
        }
        runDeleteHooks(cards);
        if (purge) removeBlobs(blobs?.(), orphanedBlobs(cards, state.tree, undoHistory?.()));
        return { id: first, title, deleted: cards.length };
      },
      _meta: { "chlorofil/action": "delete", "chlorofil/operationId": "deleteCard" },
    }),

    registry.register({
      name: "workspace.share.copyLink",
      title: "Copy link",
      description:
        "Copies the card's deep link to the clipboard. Works only in a browser profile that has this workspace.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID },
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant"],
      canCall: ({ cardId }, { state }) => cardExists(state, cardId),
      handler: async ({ cardId }) => {
        const { url, copied } = await copyLink(cardId);
        if (!copied) {
          const reason = `The clipboard is unavailable; the link is ${url}`;
          throw new ToolError(refuse("clipboardUnavailable", reason, { url }));
        }
        return { url };
      },
      _meta: { "chlorofil/clientOnly": true },
    }),
  ];
}
