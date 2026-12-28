/**
 * Which card controls a shell shows (spec 02-card-types §2.1, 05-shell §4.1, §4.2; plan decision
 * 67): framework-free rules every shell applies the same way.
 */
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
 * Refusal codes no change of the moment lifts (spec 02-card-types §2.1, plan decision 95): a
 * control refused with one is left out, as `canDock` leaves out Dock to side, not disabled.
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

/**
 * Whether a control is left out rather than shown (plan decision 67): always when the card's type
 * says `never` (spec 02-card-types §2.1); otherwise only while it is unavailable (`reason` set),
 * and then as the type says in `controls` (67c); by default when the refusal's `code` is a
 * permanent placement code (decision 95; the root keeps Move to… and Duplicate disabled, spec
 * 05-shell §4.9) or the type can never use it (67b: Add on a type that accepts no children). An
 * unknown type keeps every other control.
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
  const accepts = def?.acceptsChildren;
  return control === "add" && (accepts === false || (Array.isArray(accepts) && !accepts.length));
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
 * The registered types that may live under `node` by type (`fitsParent`: its `acceptsChildren`
 * and their `allowedParents`), its default child type first, then in registration order: what
 * Plus considers (spec 05-shell §4.2). Never a system type;
 * empty for an unknown type.
 */
function addableTypes(node: CardNode): readonly CardTypeDef[] {
  const def = getCardType(node.type);
  if (!def) return [];
  const first = childTypeOf(def);
  const types = listCardTypes().filter((t) => !SYSTEM_TYPES.has(t.type) && fitsParent(def, t.type));
  return [...types.filter((t) => t.type === first), ...types.filter((t) => t.type !== first)];
}

/** The tool a shell registers while it offers the assistant (shell-common/assistantOffer.ts). */
export const ASSISTANT_OPEN = "ui.assistant.open";

/** The tool Plus calls for a type made from an uploaded file (shell-common/tools/fileTools.ts). */
const FILE_ADD = "ui.file.add";

/**
 * Whether the shell offers new cards of `def` (plan decision 116): a type with `assistant` (spec
 * 08-assistant §1) only while `ui.assistant.open` is registered, i.e. a model provider resolves; a
 * type made from a file (`fromFile`, decision 164) only while `ui.file.add` is (a backend); any
 * other type always. Existing cards of the type are not affected.
 */
function offersType(registry: CommandRegistry, def: CardTypeDef | undefined): boolean {
  const needs = def?.assistant ? ASSISTANT_OPEN : def?.fromFile ? FILE_ADD : undefined;
  return !needs || registry.listTools("ui").some((tool) => tool.name === needs);
}

/** The tool Plus calls to add a `def` card: `ui.file.add` for a type made from a file. */
const addTool = (def: CardTypeDef): string => (def.fromFile ? FILE_ADD : "workspace.card.create");

/** What Plus offers on a card (spec 05-shell §4.2). */
interface AddChoices {
  /** The types `addTool` accepts under the card now, in `addableTypes` order. */
  readonly types: readonly CardTypeDef[];
  /** Why Plus is unavailable when no type is accepted; null while one is. */
  readonly refusal: Refusal | null;
}

/**
 * Plus on `node` (spec 05-shell §4.2): the `addableTypes` the shell offers (`offersType`) and
 * `checkCall` of their `addTool` accepts now, so a type at its `maxPerParent` there, a `singleton`
 * type that has a card, a second trash or an assistant without a provider drops out of the list.
 * With none left Plus is unavailable with the first type's refusal (`parentFull` at `maxChildren`,
 * `childrenClosed`, …), or the parent's own refusal when no type fits it at all.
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
 * Whether the tile of `id` is a drag source (spec 03-views §4): `checkCall` lets it move — a
 * reorder among its siblings, or with none a move out (`ui.movePicker.open`'s source check) — or be
 * copied (`ui.copyPicker.open`'s). So a `canMove: false` tile drags for an Alt-drop copy only and a
 * `canCopy: false` tile for moves only; the root, cards in trash and cards the caller may only view
 * (spec 06-persistence-sync §9.3) never drag.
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
 * workspace has a trash and `id` is neither the trash nor in it (a soft delete, no dialog), else
 * `workspace.card.delete` (permanent).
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
 * Whether a permanent Delete of `id` outside the trash may skip its confirmation (spec 05-shell
 * §4.6): a leaf whose `data` deep-equals its type's `defaultData()`, with no link card outside it
 * pointing at it. A card of an unknown type, or whose type's `defaultData()` throws, asks.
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

/** Why a control's tool cannot run now (its `canCall` refusal in `strings`), or null. */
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
 * Open = zoom in (spec 05-shell §4.8): why it is disabled — `workspace.nav.focus` with `open`
 * refuses (`notResizable` when the card cannot resize; `reason` is the shell's `canCall` wording) —
 * or `null` when it is enabled. The tree and the breadcrumb call the tool without `open`, so they
 * reach any card, root included.
 */
export function openRefusal(
  node: CardNode,
  reason: (tool: string, args: JsonObject) => string | null,
): string | null {
  return reason("workspace.nav.focus", { cardId: node.id, open: true });
}

/**
 * What Open on card `id` shows (spec 05-shell §4.8, 04-facts-query §6): a link card's target, else
 * the card itself; undefined when neither is in the tree.
 */
function openTarget(tree: CardNode, id: CardId): CardNode | undefined {
  return resolveLink(tree, id) ?? selectNode(tree, id);
}

/**
 * The `workspace.nav.focus` arguments of Open on card `id` (spec 05-shell §4.8, 04-facts-query §6):
 * the card itself with `open` (refused `notResizable` when it cannot resize), a link card's target
 * without; undefined when neither is in the tree.
 */
export function openArgs(tree: CardNode, id: CardId): JsonObject | undefined {
  const target = openTarget(tree, id);
  if (!target) return undefined;
  return target.id === id ? { cardId: id, open: true } : { cardId: target.id };
}

/**
 * One toolbar control (spec 05-shell §4.1): left out (`shown` false, with its divider) or shown.
 */
interface ToolbarControl {
  readonly shown: boolean;
  /** Why it is disabled now (the `canCall` reason in `strings`), or null. */
  readonly reason: string | null;
}

/** A card's toolbar (spec 05-shell §4.1) as every shell draws it. */
interface ToolbarModel {
  /** Plus (spec 05-shell §4.2): its label and the types `checkCall` accepts under the card now. */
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
 * The toolbar of `node` at `size` (spec 05-shell §4.1, decision 67): each control's reason and
 * whether it is left out (`isHidden`; Add also when refused with a permanent placement code,
 * decision 95). `shareTool` is what Share calls (`ui.share.open` at L4, else
 * `workspace.share.copyLink`).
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

/** One entry of Plus's menu (spec 05-shell §4.2). */
export interface AddEntry {
  /** The type, or the template's key `template:<id>`. */
  readonly type: string;
  /** The type's label; the link type reads `linkExisting`, the trash `trashLabel`. */
  readonly label: string;
  readonly icon: IconRef;
  /**
   * A link needs a target first: this entry opens the link picker (spec 04-facts-query §6) instead
   * of adding.
   */
  readonly picker: boolean;
  /** A type made from a file (decision 164): this entry runs `ui.file.add` instead of adding. */
  readonly upload: boolean;
  /**
   * "New from template ▸ <title>": `workspace.template.use` of this template (spec 05-shell §4.2).
   */
  readonly templateId?: CardId;
}

/**
 * The templates (spec 02-card-types §4 `templates`) `workspace.template.use` accepts under `node`
 * now, in their order: the template's type must be able to arrive there (`checkCall`) and be
 * offered (`offersType`).
 */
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
 * Plus's entries on `node` (spec 05-shell §4.2): of `types` (the toolbar model's), those
 * `workspace.card.create` accepts now, in that order, then "New from template ▸ <title>" for each
 * template that may arrive there (`tree` is the workspace, for its templates card). With at most
 * one entry, Plus runs it (or does nothing) without a menu; with more it is a menu of them.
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
