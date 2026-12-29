/**
 * Why a change is refused (spec 01-model §3, §6): the checks the reducer applies and the tools'
 * `canCall` report, so a refused call and a rejected action never disagree. Also the pure run of a
 * card-type action (spec 07-commands §6).
 */
import {
  fieldSchemaProblems,
  isPlainObject,
  type JsonObject,
  type JsonValue,
  type ObjectSchema,
  validate,
} from "./jsonSchema";
import { isLinkData, linkData, linkTargetFor, resolveLink } from "./links";
import {
  CAPABILITY_KEYS,
  type CardId,
  type CardNode,
  capabilitiesOf,
  DEFAULT_CARD_TYPE,
  LINK_TYPE,
  liveChildren,
  TEMPLATES_TYPE,
  DOCK_TYPE,
  TRASH_TYPE,
} from "./model";
import {
  alreadyArchived,
  alreadyInTrash,
  invalidArguments,
  lockedRefusal,
  messageOf,
  NOT_COPYABLE,
  NOT_DELETABLE,
  NOT_FOUND,
  NOT_MOVABLE,
  type Refusal,
  refuse,
  unknownParentType,
} from "./refusal";
import {
  acceptsChild,
  callType,
  type CardTypeDef,
  cardTypesRevision,
  CHILD_PREVIEWS,
  type ChildPreview,
  dataValid,
  fitsParent,
  getCardType,
  isBatchAction,
  type NewCard,
} from "./registry";
import {
  selectBinOf,
  selectDockable,
  selectInBin,
  selectLockedBy,
  selectNode,
  selectParent,
  selectPath,
  selectTrash,
} from "./selectors";

const LINK_TARGET_MISSING = refuse("linkTargetMissing", "The card to link to does not exist");
const LINK_TO_SELF = refuse("linkToSelf", "A link cannot point to itself");
const INTO_ITSELF = refuse("intoItself", "A card cannot be moved into itself or a card inside it");
const INTO_TRASH = refuse("intoTrash", "Only Delete moves a card to the trash");
const INTO_ARCHIVE = refuse("intoArchive", "Only Archive moves a card into an archive");

export const TRASH_EXISTS = refuse("trashExists", "This workspace already has a trash");

/**
 * The first card of `node`'s subtree, `node` included, that `test` accepts; bin items below `node`
 * are skipped (a copy leaves them out, a restore leaves them in their bin).
 */
function findCard(node: CardNode, test: (n: CardNode) => boolean): CardNode | undefined {
  if (test(node)) return node;
  for (const child of liveChildren(node)) {
    const found = findCard(child, test);
    if (found) return found;
  }
  return undefined;
}

function holdsLive(node: CardNode, type: string): boolean {
  return (
    node.type !== TRASH_TYPE &&
    !node.binned &&
    (node.type === type || node.children.some((c) => holdsLive(c, type)))
  );
}

/** Why card `id` is read-only for being in a bin; undefined for a live card. */
export function binnedProblem(tree: CardNode, id: CardId): Refusal | undefined {
  const bin = selectInBin(tree, id);
  return bin === "trash" ? alreadyInTrash(id) : bin === "archive" ? alreadyArchived(id) : undefined;
}

/** The refusal names the card that locks `id`. */
export function lockProblem(tree: CardNode, id: CardId): Refusal | undefined {
  const by = selectLockedBy(tree, id);
  return by === undefined ? undefined : lockedRefusal(by);
}

/** Why no card may be added, moved or copied into `id`: it is the trash or lies in a bin. */
function binTarget(tree: CardNode, id: CardId): true | Refusal {
  if (selectTrash(tree)?.id === id) return INTO_TRASH;
  const bin = selectInBin(tree, id);
  return bin === "trash" ? INTO_TRASH : bin === "archive" ? INTO_ARCHIVE : true;
}

export function childTypeOf(parentType: CardTypeDef | undefined, type?: string): string {
  return type ?? parentType?.defaultChildType ?? DEFAULT_CARD_TYPE;
}

/** "N cards" / "1 card", with `label` before "card" when given. */
const cards = (max: number, label = "") =>
  `${max} ${label}${label && " "}card${max === 1 ? "" : "s"}`;

function singletonExists(child: CardTypeDef): Refusal {
  return refuse("singletonExists", `There is already a ${child.label} card`, {
    child: child.label,
  });
}

/**
 * Why a card of `type` cannot arrive in `parentId` (spec 01-model §6), or true. The order of the
 * checks decides which refusal shows. A card that already `exists` (a leave or a restore) skips the
 * `singleton` and second-trash checks. A type this build does not register gets the parent-side
 * steps only. Only the dock tools add a dock card's links.
 */
export function arrivalProblem(
  tree: CardNode,
  parentId: CardId,
  type: string,
  exists = false,
): true | Refusal {
  const parent = selectNode(tree, parentId);
  if (!parent) return NOT_FOUND;
  const intoBin = binTarget(tree, parentId);
  if (intoBin !== true) return intoBin;
  const locked = lockProblem(tree, parentId);
  if (locked) return locked;
  if (parent.type === DOCK_TYPE) {
    return refuse("childrenClosed", "This card takes no new cards", { parentId });
  }
  const parentType = getCardType(parent.type);
  if (!parentType) return unknownParentType(parent.type);
  if (!capabilitiesOf(parent).canAddChildren) {
    return refuse("childrenClosed", "This card takes no new cards", { parentId });
  }
  if (!acceptsChild(parentType, type)) return cannotHold(parentType, type);
  const child = getCardType(type);
  const { label } = parentType;
  if (child && type === TEMPLATES_TYPE && parentId !== tree.id) {
    return refuse("parentNotAllowed", `${child.label} cards live under the root`, {
      parent: label,
      child: child.label,
    });
  }
  if (child && !fitsParent(parentType, type)) {
    const params = { parent: label, child: child.label };
    const custom = child.messages?.cannotLiveIn?.(parentType);
    return custom
      ? refuse("parentNotAllowed", custom, params, true)
      : refuse("parentNotAllowed", `${child.label} cards cannot go in ${label} cards`, params);
  }
  const live = liveChildren(parent);
  const max = parentType.maxChildren;
  if (max !== undefined && live.length >= max) {
    return refuse("parentFull", `${label} cards hold at most ${cards(max)}`, {
      parent: label,
      max,
    });
  }
  const per = child?.maxPerParent;
  if (child && per !== undefined && live.filter((c) => c.type === type).length >= per) {
    const params = { parent: label, child: child.label, max: per };
    return refuse("parentFull", `${label} cards hold at most ${cards(per, child.label)}`, params);
  }
  if (exists) return true;
  if (child?.singleton && holdsLive(tree, type)) return singletonExists(child);
  return type === TRASH_TYPE && selectTrash(tree) ? TRASH_EXISTS : true;
}

/**
 * Why `parentId` cannot get a `type` child with `data`, or true: arrival, then `data` when given.
 * An unregistered type is `unknownType`, before the parent's own refusal of it.
 */
export function addChildProblem(
  tree: CardNode,
  parentId: CardId,
  type?: string,
  data?: unknown,
): true | Refusal {
  const parent = selectNode(tree, parentId);
  const childType = childTypeOf(parent && getCardType(parent.type), type);
  const child = getCardType(childType);
  const arrival = arrivalProblem(tree, parentId, childType);
  const refusedType = arrival !== true && /^(notAccepted|acceptsNone)$/.test(arrival.code);
  if (!child && (arrival === true || refusedType)) {
    return refuse("unknownType", `Unknown card type ${childType}`, { type: childType });
  }
  if (arrival !== true || !child) return arrival;
  if (data !== undefined && !dataValid(child, data)) return invalidData(child);
  const fields = fieldsProblem(tree, parentId, childType, data);
  if (fields !== true) return fields;
  if (childType === LINK_TYPE && isLinkData(data) && !resolveLink(tree, data.target.ref)) {
    return LINK_TARGET_MISSING;
  }
  return true;
}

const schemaCache = new WeakMap<
  CardNode,
  { readonly revision: number; readonly schemas: Readonly<Record<string, ObjectSchema>> }
>();

/** How card `node`'s thumbnail previews its children; `icons` when its type does not say. */
export function childPreviewOf(node: CardNode): ChildPreview {
  const preview = callType(
    node,
    "childPreview",
    (def, data) => def.childPreview?.(data),
    undefined,
  );
  return CHILD_PREVIEWS.find((name) => name === preview) ?? "icons";
}

/**
 * The field schemas card `parent` gives its children by type (spec 02-card-types §2.6). A schema
 * outside the spec 07-commands §10 subset is logged and left out. Memoised per node.
 */
export function fieldSchemasOf(parent: CardNode): Readonly<Record<string, ObjectSchema>> {
  const revision = cardTypesRevision();
  const cached = schemaCache.get(parent);
  if (cached?.revision === revision) return cached.schemas;
  const read = (def: CardTypeDef, data: unknown): Record<string, ObjectSchema> => {
    const all = def.fieldsFor?.(data);
    const good: Record<string, ObjectSchema> = {};
    for (const [type, schema] of Object.entries(isPlainObject(all) ? all : {})) {
      const problems = fieldSchemaProblems(schema);
      if (problems.length === 0) good[type] = schema;
      else console.error(`${parent.type}.fieldsFor(${type}): ${problems.join("; ")}`);
    }
    return good;
  };
  const schemas = callType(parent, "fieldsFor", read, {});
  schemaCache.set(parent, { revision, schemas });
  return schemas;
}

/** The field schema of a `type` card under `parentId`, when the type keeps runtime fields. */
export function fieldSchemaOf(
  tree: CardNode,
  parentId: CardId,
  type: string,
): ObjectSchema | undefined {
  const parent = selectNode(tree, parentId);
  if (!parent || !getCardType(type)?.fields) return undefined;
  const schemas = fieldSchemasOf(parent);
  return Object.hasOwn(schemas, type) ? schemas[type] : undefined;
}

export function cardFieldSchema(tree: CardNode, id: CardId): ObjectSchema | undefined {
  const node = selectNode(tree, id);
  const parent = selectParent(tree, id);
  return node && parent ? fieldSchemaOf(tree, parent.id, node.type) : undefined;
}

/**
 * Why `data.fields` of a `type` card under `parentId` is refused, naming the first problem; true
 * without a schema or without `fields`.
 */
export function fieldsProblem(
  tree: CardNode,
  parentId: CardId,
  type: string,
  data: unknown,
): true | Refusal {
  if (!isPlainObject(data) || !Object.hasOwn(data, "fields")) return true;
  const schema = fieldSchemaOf(tree, parentId, type);
  if (!schema) return true;
  const [first] = validate(schema, data["fields"]);
  if (!first) return true;
  const def = getCardType(type);
  const details = `/fields${first.pointer} ${first.message}`;
  const reason = `Invalid field value: ${details}`;
  return refuse("invalidData", reason, { type: def?.label ?? type, details });
}

/**
 * `data` as a card of `type` stores it: a link's target resolved through links (spec 04-facts-query
 * §6). `id` is absent for a card not created yet. Undefined for a link to itself.
 */
export function storedData(tree: CardNode, type: string, data: unknown, id?: CardId): unknown {
  if (type !== LINK_TYPE || !isLinkData(data)) return data;
  const targetId = linkTargetFor(tree, data.target.ref, id);
  if (targetId === undefined) return undefined;
  return targetId === data.target.ref ? data : linkData(targetId);
}

/**
 * Why `node` of `tree` may not leave the workspace, to the trash or for good. A bin item always
 * may: Delete permanently, Empty trash and purge remove it.
 */
export function deleteBlocker(tree: CardNode, node: CardNode): Refusal | undefined {
  if (node.id === tree.id) return NOT_DELETABLE;
  if (selectBinOf(tree, node.id)) return undefined;
  if (!capabilitiesOf(node).canDelete || getCardType(node.type)?.controls?.delete === "never") {
    return NOT_DELETABLE;
  }
  return lockProblem(tree, node.id);
}

export function deletable(tree: CardNode, node: CardNode): boolean {
  return deleteBlocker(tree, node) === undefined;
}

/**
 * Whether moving `node` to `index` (absent = the last place) among `newParentId`'s children leaves
 * it where it is.
 */
export function samePlace(
  parent: CardNode,
  node: CardNode,
  newParentId: CardId,
  index?: number,
): boolean {
  const live = liveChildren(parent);
  const last = live.length - 1;
  return parent.id === newParentId && Math.min(index ?? last, last) === live.indexOf(node);
}

/**
 * Why card `id` cannot be renamed or edited, or true. `whileLocked`: for an action that runs on a
 * locked card.
 */
export function editProblem(tree: CardNode, id: CardId, whileLocked = false): true | Refusal {
  return binnedProblem(tree, id) ?? (whileLocked ? undefined : lockProblem(tree, id)) ?? true;
}

/**
 * Why card `id` cannot be docked, or true. A root that allows nothing is the synthetic root of
 * partial access (spec 06-persistence-sync §9.1), which cannot take the dock card either.
 */
export function dockProblem(tree: CardNode, id: CardId): true | Refusal {
  const caps = capabilitiesOf(tree);
  if (CAPABILITY_KEYS.every((key) => !caps[key])) {
    return refuse("readOnly", "You can only view this card", { cardId: tree.id });
  }
  if (selectDockable(tree, id)) return true;
  if (!selectNode(tree, id)) return NOT_FOUND;
  const binned = binnedProblem(tree, id);
  if (binned) return binned;
  return refuse("notDockable", "This card cannot be docked", { cardId: id });
}

/** Why link card `id` cannot hold `data`, or true: a link cannot point to itself. */
export function linkDataProblem(tree: CardNode, id: CardId, data: unknown): true | Refusal {
  const node = selectNode(tree, id);
  if (node?.type !== LINK_TYPE || !isLinkData(data)) return true;
  return storedData(tree, LINK_TYPE, data, id) === undefined ? LINK_TO_SELF : true;
}

/** Why `node` cannot change place among `parent`'s children; `out`: leave it. */
function moveBlocker(
  tree: CardNode,
  node: CardNode,
  parent: CardNode,
  out: boolean,
): Refusal | undefined {
  const caps = capabilitiesOf(node);
  const from = capabilitiesOf(parent);
  const parentId = parent.id;
  if (!caps.canMove || getCardType(node.type)?.controls?.move === "never") return NOT_MOVABLE;
  const locked = lockProblem(tree, node.id) ?? lockProblem(tree, parentId);
  if (locked) return locked;
  if (!from.canMoveChildren) {
    return refuse("childrenLocked", "The cards in this card cannot be moved", { parentId });
  }
  if (!out) return undefined;
  if (!caps.canMoveOut) {
    return refuse("cannotLeave", "This card cannot leave its parent", { cardId: node.id });
  }
  return from.canMoveChildrenOut
    ? undefined
    : refuse("childrenKept", "The cards in this card cannot be moved out", { parentId });
}

/** Why `node`'s subtree cannot be copied; the refusal names the card that stops it. */
function copyBlocker(node: CardNode): Refusal | undefined {
  const kept = findCard(
    node,
    (n) => !capabilitiesOf(n).canCopy || getCardType(n.type)?.controls?.copy === "never",
  );
  return kept && refuse("notCopyable", `${kept.title} cannot be copied`, { cardId: kept.id });
}

/**
 * Why card `id` cannot be moved out of its parent (`copy` false) or copied anywhere, or true: the
 * source side, what the Move picker checks on opening.
 */
export function placeSourceProblem(tree: CardNode, id: CardId, copy: boolean): true | Refusal {
  const node = selectNode(tree, id);
  const parent = selectParent(tree, id);
  if (!node) return NOT_FOUND;
  if (!parent) return copy ? NOT_COPYABLE : NOT_MOVABLE;
  const binned = binnedProblem(tree, id);
  if (binned) return binned;
  return (copy ? copyBlocker(node) : moveBlocker(tree, node, parent, true)) ?? true;
}

/**
 * Why card `id` cannot be moved (`copy` false) or copied into `newParentId` at `index` (spec
 * 01-model §3 "Placement rules"), or true. A move to the card's own place is no change and always
 * allowed.
 */
export function placeProblem(
  tree: CardNode,
  id: CardId,
  newParentId: CardId,
  copy: boolean,
  index?: number,
): true | Refusal {
  const node = selectNode(tree, id);
  const parent = selectParent(tree, id);
  if (!node || !parent || selectInBin(tree, id)) return placeSourceProblem(tree, id, copy);
  if (copy) {
    const single = findCard(node, (n) => !!getCardType(n.type)?.singleton);
    const def = single && getCardType(single.type);
    const trash = findCard(node, (n) => n.type === TRASH_TYPE) ? TRASH_EXISTS : undefined;
    const blocked = copyBlocker(node) ?? (def ? singletonExists(def) : trash);
    return blocked ?? arrivalProblem(tree, newParentId, node.type);
  }
  if (parent.id === newParentId) {
    return (
      (samePlace(parent, node, newParentId, index)
        ? undefined
        : moveBlocker(tree, node, parent, false)) ?? true
    );
  }
  const blocked = moveBlocker(tree, node, parent, true);
  if (blocked) return blocked;
  if (selectPath(tree, newParentId).some((n) => n.id === id)) return INTO_ITSELF;
  return arrivalProblem(tree, newParentId, node.type, true);
}

/**
 * Why restoring bin item `node` is refused before any place is tried: its subtree holds a
 * `singleton` type that has a card outside the bins.
 */
export function restoreBlocker(tree: CardNode, node: CardNode): Refusal | undefined {
  const single = findCard(node, (n) => !!getCardType(n.type)?.singleton && holdsLive(tree, n.type));
  const def = single && getCardType(single.type);
  return def && singletonExists(def);
}

/**
 * Why `parent` refuses a child of type `childType`. An unregistered type is named by its key, and
 * the parent type's `messages.cannotHold` is not asked for it.
 */
export function cannotHold(parent: CardTypeDef, childType: string): Refusal {
  const child = getCardType(childType);
  const none = parent.acceptsChildren === false;
  const code = none ? "acceptsNone" : "notAccepted";
  const label = child?.label ?? childType;
  const params = { parent: parent.label, child: label };
  const custom = child && parent.messages?.cannotHold?.(child);
  if (custom) return refuse(code, custom, params, true);
  const reason = none
    ? `${parent.label} cards cannot hold cards`
    : `${parent.label} cards cannot hold ${label} cards`;
  return refuse(code, reason, params);
}

/** Why data is refused for a `def` card, worded by its `messages` when it has them. */
export function invalidData(def: CardTypeDef): Refusal {
  const custom = def.messages?.invalidData;
  const params = { type: def.label };
  const article = /^[aeiou]/i.test(def.label) ? "an" : "a";
  return custom
    ? refuse("invalidData", custom, params, true)
    : refuse("invalidData", `Invalid data for ${article} ${def.label} card`, params);
}

/**
 * A card-type action's run: the new data of each card it changed (an unchanged card is left out),
 * the cards a batch action creates, and `result`; or why it was refused.
 */
export type CardActionOutcome =
  | {
      readonly ok: true;
      readonly data: ReadonlyMap<CardId, unknown>;
      readonly create: readonly NewCard[];
      readonly result: JsonValue;
    }
  | { readonly ok: false; readonly refusal: Refusal };

const refused = (refusal: Refusal): CardActionOutcome => ({ ok: false, refusal });

/**
 * Runs a card-type action on `nodes`' data, purely and without any view (spec 07-commands §6): one
 * card for a single-card action, one or more of one type, each once, for a batch action, whose
 * result may name only those cards. The reducer applies `data`; the registry's tool runs the same
 * function on the same state to read `result` and the cards to create, so the reducer writes
 * nothing but state. `loaded` is an async action's `load` result.
 */
export function runCardAction(
  nodes: readonly (CardNode | undefined)[],
  name: string,
  args: JsonObject,
  loaded?: JsonValue,
): CardActionOutcome {
  const [first] = nodes;
  const def = first && getCardType(first.type);
  const action = def?.actions && Object.hasOwn(def.actions, name) ? def.actions[name] : undefined;
  if (!first || !def || !action) {
    return refused(refuse("noAction", `No action ${name} on this card`, { name }));
  }
  const cards: CardNode[] = [];
  for (const node of nodes) {
    if (!node) return refused(NOT_FOUND);
    if (node.type !== def.type) {
      const reason = `This card is not a ${def.label} card (${node.type})`;
      return refused(refuse("wrongType", reason, { expected: def.label, type: node.type }));
    }
    if (cards.some((c) => c.id === node.id)) {
      const details = `${node.id} is named twice`;
      return refused(invalidArguments(details));
    }
    if (!dataValid(def, node.data)) {
      const reason = "The card's data is invalid";
      return refused(refuse("storedDataInvalid", reason, { type: def.label }));
    }
    cards.push(node);
  }
  const invalidResult = () =>
    refused(refuse("actionInvalidResult", `${name} produced invalid data`, { name }));
  try {
    if (!isBatchAction(action)) {
      if (cards.length !== 1) {
        const details = `${name} runs on one card; it is not a batch action`;
        return refused(invalidArguments(details));
      }
      const { data, result } = action.run(first.data, args, loaded);
      if (!dataValid(def, data)) return invalidResult();
      const changed = new Map<CardId, unknown>(data === first.data ? [] : [[first.id, data]]);
      return { ok: true, data: changed, create: [], result };
    }
    const out = action.run(
      cards.map((c) => ({ id: c.id, data: c.data })),
      args,
    );
    const changed = new Map<CardId, unknown>();
    for (const [id, data] of Object.entries(out.data)) {
      const node = cards.find((c) => c.id === id);
      if (!node || !dataValid(def, data)) return invalidResult();
      if (data !== node.data) changed.set(id, data);
    }
    return { ok: true, data: changed, create: out.create ?? [], result: out.result };
  } catch (error) {
    const message = messageOf(error);
    return refused(refuse("actionFailed", message, { name, message }));
  }
}
