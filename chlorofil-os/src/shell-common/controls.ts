/** Which card controls a shell shows (spec 02-card-types §2.1, 05-shell §4.1). */
import {
  type IconRef,
  LINK_TYPE,
  resolveLink,
  TEMPLATES_TYPE,
  DOCK_TYPE,
  ACTIVITY_TYPE,
  SHORTCUTS_TYPE,
  APPROVALS_TYPE,
  DEBUG_TYPE,
  TRASH_TYPE,
  type CardId,
  type CommandRegistry,
  type JsonObject,
  type CardNode,
  type CardTypeDef,
  type ControlAction,
  childTypeOf,
  fitsParent,
  getCardType,
  listCardTypes,
  type Refusal,
  type RefusalCode,
  ROOT_ID,
  selectInBin,
  selectNode,
  selectParent,
  selectReadOnly,
  selectTrash,
  type WorkspaceState,
} from "@/core";
import { jsonEqual } from "@/core/jsonSchema";
import { danglingLinks } from "./links";
import { addLabel, fill, refusalText, type ShellStrings, typeLabel } from "./strings";
import { typeIconRef } from "./icons";
import { selectTemplates } from "@/core/tools/templateTools";

/**
 * Refusal codes no change of the moment lifts: a control refused with one is left out, not
 * disabled.
 */
const PERMANENT: ReadonlySet<RefusalCode> = new Set<RefusalCode>([
  "notMovable",
  "cannotLeave",
  "childrenLocked",
  "childrenKept",
  "notCopyable",
  "childrenClosed",
  "acceptsNone",
]);

/** Controls a `locked` refusal leaves out rather than disables (spec 05-shell §4.5). */
const HIDDEN_WHILE_LOCKED: ReadonlySet<ControlAction> = new Set<ControlAction>(["move"]);

/**
 * Whether a control is left out rather than shown: always when the card's type says `never`;
 * otherwise only while it is unavailable (`reason` set), and then as the type says in `controls`,
 * or by default when the refusal's `code` is a permanent placement code, a lock on Move to…, or
 * the type can never use it (Add on a type that accepts no children). The root keeps Move to… and
 * Duplicate, disabled.
 */
export function isHidden(
  node: CardNode,
  control: ControlAction,
  reason: string | null,
  code?: RefusalCode,
): boolean {
  const def = getCardType(node.type);
  const override = def?.controls?.[control];
  if (override === "never") return true;
  if (reason === null) return false;
  if (override) return override === "hide";
  const rootOwn = node.id === ROOT_ID && (code === "notMovable" || code === "notCopyable");
  if (code && PERMANENT.has(code) && !rootOwn) return true;
  if (code === "locked" && HIDDEN_WHILE_LOCKED.has(control)) return true;
  const accepts = def?.acceptsChildren;
  return control === "add" && (accepts === false || (Array.isArray(accepts) && !accepts.length));
}

/**
 * Whether the title of card `id` is a click-to-rename button (spec 05-shell §4.1, decision 326):
 * by the card menu's Rename rule, its type's `controls.rename` is not `never` and a rename passes
 * `canCall` now, so a lock, the bin, read-only access and `canRename: false` each leave it plain
 * text.
 */
export function titleEditable(
  registry: CommandRegistry,
  state: WorkspaceState,
  id: CardId,
): boolean {
  const node = selectNode(state.tree, id);
  if (!node || isHidden(node, "rename", null)) return false;
  const args = { cardId: id, title: node.title || "x" };
  return registry.checkCall("workspace.card.rename", args, "ui") === true;
}

/** The types the workspace menu or core creates, so no Add offers them. */
export const SYSTEM_TYPES: ReadonlySet<string> = new Set([
  TEMPLATES_TYPE,
  ACTIVITY_TYPE,
  SHORTCUTS_TYPE,
  APPROVALS_TYPE,
  DEBUG_TYPE,
  DOCK_TYPE,
]);

/**
 * The registered types that may live under `node` by type, its default child type first, then in
 * registration order. Never a system type; empty for an unknown type.
 */
function addableTypes(node: CardNode): readonly CardTypeDef[] {
  const def = getCardType(node.type);
  if (!def) return [];
  const first = childTypeOf(def);
  const types = listCardTypes().filter((t) => !SYSTEM_TYPES.has(t.type) && fitsParent(def, t.type));
  return [...types.filter((t) => t.type === first), ...types.filter((t) => t.type !== first)];
}

/** The tool a shell registers while it offers the assistant. */
export const ASSISTANT_OPEN = "ui.assistant.open";

/** The tool Plus calls for a type made from an uploaded file. */
const FILE_ADD = "ui.file.add";

/**
 * Whether the shell offers new cards of `def`: a type with `assistant` only while a model provider
 * resolves, a type made from a file only with a backend. Existing cards of the type are not
 * affected.
 */
function offersType(registry: CommandRegistry, def: CardTypeDef | undefined): boolean {
  const needs = def?.assistant ? ASSISTANT_OPEN : def?.fromFile ? FILE_ADD : undefined;
  return !needs || registry.listTools("ui").some((tool) => tool.name === needs);
}

const addTool = (def: CardTypeDef): string => (def.fromFile ? FILE_ADD : "workspace.card.create");

interface AddChoices {
  /** The types `addTool` accepts under the card now, in `addableTypes` order. */
  readonly types: readonly CardTypeDef[];
  /** Why Plus is unavailable when no type is accepted; null while one is. */
  readonly refusal: Refusal | null;
}

/**
 * Plus on `node` (spec 05-shell §4.2): the offered types whose add is accepted now. With none left
 * Plus is unavailable with the first type's refusal, or the parent's own when no type fits it at
 * all.
 */
export function addChoices(registry: CommandRegistry, node: CardNode): AddChoices {
  const types: CardTypeDef[] = [];
  let first: Refusal | undefined;
  for (const def of addableTypes(node)) {
    if (!offersType(registry, def)) continue;
    const allowed = registry.checkCall(addTool(def), { parentId: node.id, type: def.type }, "ui");
    if (allowed === true) types.push(def);
    else first ??= allowed;
  }
  if (types.length > 0) return { types, refusal: null };
  const refusal = first ?? registry.checkCall("workspace.card.create", { parentId: node.id }, "ui");
  return { types, refusal: refusal === true ? null : refusal };
}

/**
 * Whether the tile of `id` is a drag source (spec 03-views §4): it may move (reorder among its
 * siblings, or with none move out) or be copied. So a `canMove: false` tile drags for an Alt-drop
 * copy only and a `canCopy: false` tile for moves only.
 */
export function dragSource(registry: CommandRegistry, state: WorkspaceState, id: CardId): boolean {
  const { tree } = state;
  const node = selectNode(tree, id);
  const parent = selectParent(tree, id);
  if (!node || !parent || selectReadOnly(state, id)) return false;
  const others = parent.children.length > 1;
  const move = others
    ? registry.checkCall(
        "workspace.card.move",
        { cardId: id, newParentId: parent.id, index: parent.children[0] === node ? 1 : 0 },
        "ui",
      )
    : registry.checkCall("ui.movePicker.open", { cardId: id }, "ui");
  return move === true || registry.checkCall("ui.copyPicker.open", { cardId: id }, "ui") === true;
}

/**
 * The tool the Delete control calls for `id` (spec 05-shell §4.6): `workspace.card.trash` while the
 * workspace has a trash and `id` is neither the trash nor in it, else `workspace.card.delete`
 * (permanent).
 */
export function deleteToolFor(
  tree: CardNode,
  id: string,
): "workspace.card.trash" | "workspace.card.delete" {
  const trash = selectTrash(tree);
  return trash && trash.id !== id && !selectInBin(tree, id)
    ? "workspace.card.trash"
    : "workspace.card.delete";
}

/**
 * Whether a permanent Delete of `id` may skip its confirmation (spec 05-shell §4.6): a leaf with
 * its type's default data and no link card pointing at it. A card of an unknown type, or whose
 * type's `defaultData()` throws, asks.
 */
export function deletesWithoutAsking(tree: CardNode, id: CardId): boolean {
  const node = selectNode(tree, id);
  if (!node || node.children.length > 0 || danglingLinks(tree, id) > 0) return false;
  const def = getCardType(node.type);
  try {
    return def !== undefined && jsonEqual(node.data, def.defaultData());
  } catch {
    return false;
  }
}

/** Why a control's tool cannot run now, in the app's words, or null. */
export function toolReason(
  registry: CommandRegistry,
  strings: ShellStrings,
  tool: string,
  args: JsonObject,
): string | null {
  const allowed = registry.checkCall(tool, args, "ui");
  return allowed === true ? null : refusalText(strings, allowed);
}

/** The code of the refusal `tool` gets for `args` now, undefined when it may run. */
export function refusalCode(
  registry: CommandRegistry,
  tool: string,
  args: JsonObject,
): RefusalCode | undefined {
  const allowed = registry.checkCall(tool, args, "ui");
  return allowed === true ? undefined : allowed.code;
}

/**
 * Why Open on `node` is disabled, or `null`. The tree and the breadcrumb call the tool without
 * `open`, so they reach any card, root included.
 */
export function openRefusal(
  node: CardNode,
  reason: (tool: string, args: JsonObject) => string | null,
): string | null {
  return reason("workspace.nav.focus", { cardId: node.id, open: true });
}

/**
 * What Open on card `id` shows: a link card's target, else the card itself; undefined when neither
 * is in the tree.
 */
function openTarget(tree: CardNode, id: CardId): CardNode | undefined {
  return resolveLink(tree, id) ?? selectNode(tree, id);
}

/**
 * The `workspace.nav.focus` arguments of Open on card `id`: the card itself with `open` (refused
 * when it cannot resize), a link card's target without.
 */
export function openArgs(tree: CardNode, id: CardId): JsonObject | undefined {
  const target = openTarget(tree, id);
  if (!target) return undefined;
  return target.id === id ? { cardId: id, open: true } : { cardId: target.id };
}

/** One toolbar control: left out (with its divider) or shown. */
interface ToolbarControl {
  readonly shown: boolean;
  /** Why it is disabled now, or null. */
  readonly reason: string | null;
}

interface ToolbarModel {
  /** Plus: its label and the types accepted under the card now. */
  readonly add: ToolbarControl & {
    readonly label: string;
    readonly types: readonly CardTypeDef[];
  };
  /** Share: on the stage and the dock only. */
  readonly share: ToolbarControl;
  /** Open on a tile, Zoom out on the stage; never on the dock. */
  readonly last: ToolbarControl;
}

/**
 * The toolbar of `node` at `size` (spec 05-shell §4.1). `shareTool` is what Share calls:
 * `ui.share.open` at L4.
 */
export function toolbarModel(
  registry: CommandRegistry,
  strings: ShellStrings,
  node: CardNode,
  size: "thumbnail" | "full" | "dock",
  shareTool = "workspace.share.copyLink",
): ToolbarModel {
  const reason = (tool: string, args: JsonObject) => toolReason(registry, strings, tool, args);
  const add = addChoices(registry, node);
  const addWhy = add.refusal && refusalText(strings, add.refusal);
  const shareWhy = reason(shareTool, { cardId: node.id });
  const tile = size === "thumbnail";
  const lastWhy = tile ? openRefusal(node, reason) : reason("workspace.nav.zoomOut", {});
  return {
    add: {
      shown: !isHidden(node, "add", addWhy, add.refusal?.code),
      reason: addWhy,
      label: addLabel(strings, node),
      types: add.types,
    },
    share: { shown: !tile && !isHidden(node, "share", shareWhy), reason: shareWhy },
    last: {
      shown: size !== "dock" && !isHidden(node, tile ? "open" : "zoomOut", lastWhy),
      reason: lastWhy,
    },
  };
}

/** One entry of Plus's menu. */
export interface AddEntry {
  /** The type, or the template's key `template:<id>`. */
  readonly type: string;
  /** The type's label; the link type reads `linkExisting`, the trash `trashLabel`. */
  readonly label: string;
  readonly icon: IconRef;
  /** A link needs a target first: this entry opens the link picker instead of adding. */
  readonly picker: boolean;
  /** A type made from a file: this entry runs `ui.file.add` instead of adding. */
  readonly upload: boolean;
  /** `workspace.template.use` of this template. */
  readonly templateId?: CardId;
}

/** The templates `workspace.template.use` accepts under `node` now, in their order. */
export function templateChoices(
  registry: CommandRegistry,
  node: CardNode,
  tree: CardNode | undefined,
): CardNode[] {
  const templates = tree ? (selectTemplates(tree)?.children ?? []) : [];
  return templates.filter(
    (t) =>
      offersType(registry, getCardType(t.type)) &&
      registry.checkCall(
        "workspace.template.use",
        { templateId: t.id, parentId: node.id },
        "ui",
      ) === true,
  );
}

/**
 * Plus's entries on `node` (spec 05-shell §4.2): those of `types` accepted now, then the templates
 * that may arrive there (`tree` is the workspace, for its templates card). With at most one entry,
 * Plus runs it (or does nothing) without a menu.
 */
export function addEntries(
  registry: CommandRegistry,
  strings: ShellStrings,
  node: CardNode,
  types: readonly CardTypeDef[],
  tree?: CardNode,
): AddEntry[] {
  const typeEntries = types
    .filter(
      (def) =>
        registry.checkCall(addTool(def), { parentId: node.id, type: def.type }, "ui") === true,
    )
    .map((def) => ({
      type: def.type,
      label:
        def.type === LINK_TYPE
          ? strings.linkExisting
          : def.type === TRASH_TYPE
            ? strings.trashLabel
            : typeLabel(strings, def),
      icon: def.icon,
      picker: def.type === LINK_TYPE,
      upload: !!def.fromFile,
    }));
  const templateEntries = templateChoices(registry, node, tree).map((t) => ({
    type: `template:${t.id}`,
    label: fill(strings.newFromTemplate, { title: t.title }),
    icon: typeIconRef(t),
    picker: false,
    upload: false,
    templateId: t.id,
  }));
  return [...typeEntries, ...templateEntries];
}
