/**
 * Selection and bulk rules (spec 03-views §3.3, 05-shell §2.3, §4.10, decision 157) every shell
 * applies the same way: what a Ctrl/Cmd-click, Shift-click, Space or Shift+Arrow does to the
 * selection of one layout or panel parent, and the bulk bar's and bulk menu's items (Move to…,
 * Duplicate, Delete, the `batch` actions every selected card's type declares, Clear), each one
 * registry call with the id list. Framework-free.
 */
import {
  actionToolName,
  type CardId,
  type CardNode,
  type CommandRegistry,
  getCardType,
  type IconRef,
  isBatchAction,
  type JsonObject,
  selectArchiveOwner,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { deleteToolFor } from "./controls";
import { fill, refusalText, type ShellStrings } from "./strings";
import type { PickerRequest } from "./tools/ui";

/** How a pointer press or key changes the selection (spec 03-views §3.3). */
export type SelectGesture = "toggle" | "range";

/**
 * The selection after `gesture` on `id` among `ordered` (the layout's or parent's items in display
 * order): `toggle` adds or removes it (Ctrl/Cmd-click, Space); `range` selects from the anchor (the
 * last selected, else `id`) to `id` in display order, keeping the rest (Shift-click,
 * Shift+Arrow). The selection never mixes parents: one from another set is replaced.
 */
export function selectionAfter(
  current: readonly CardId[],
  ordered: readonly CardId[],
  id: CardId,
  gesture: SelectGesture,
): CardId[] {
  const mine = current.filter((c) => ordered.includes(c));
  const own = mine.length === current.length ? mine : [];
  if (gesture === "toggle") {
    return own.includes(id) ? own.filter((c) => c !== id) : [...own, id];
  }
  const anchor = own.at(-1) ?? id;
  const a = ordered.indexOf(anchor);
  const b = ordered.indexOf(id);
  if (a === -1 || b === -1) return [...own, id];
  const span = ordered.slice(Math.min(a, b), Math.max(a, b) + 1);
  const ordered2 = b >= a ? span : [...span].reverse();
  return [...own.filter((c) => !span.includes(c)), ...ordered2];
}

/** The selected cards of `ordered` (a layout's or parent's items), in selection order. */
export function selectedIn(state: WorkspaceState, ordered: readonly CardId[]): readonly CardId[] {
  const selection = state.ui.selection ?? [];
  return selection.length > 0 && selection.every((id) => ordered.includes(id)) ? selection : [];
}

/**
 * One bulk item: `disabledReason` set = disabled for now (any card's refusal, spec 05-shell §4.10).
 */
export interface BulkItem {
  readonly key: string;
  readonly label: string;
  /** A lucide icon name, or a type entry's icon. */
  readonly icon: string | IconRef;
  readonly disabledReason: string | null;
  readonly destructive?: boolean;
  readonly onSelect: () => void;
}

/** What the bulk items do beyond a plain `ui` registry call: the shell's picker. */
export interface BulkActions {
  readonly openPicker: (request: PickerRequest) => void;
}

/**
 * The `batch` actions offered for `ids` (spec 05-shell §4.10): those of their type when every card
 * is of one type, each a `card.<type>.<name>` call with `cardIds`.
 */
function batchItems(
  registry: CommandRegistry,
  strings: ShellStrings,
  nodes: readonly CardNode[],
  ids: readonly CardId[],
): BulkItem[] {
  const [first] = nodes;
  if (!first || nodes.some((n) => n.type !== first.type)) return [];
  const def = getCardType(first.type);
  return Object.entries(def?.actions ?? {}).flatMap(([name, action]): BulkItem[] => {
    if (!isBatchAction(action)) return [];
    const tool = actionToolName(first.type, name);
    const args: JsonObject = { cardIds: [...ids] };
    const required = action.inputSchema.required ?? [];
    if (required.length > 0) return [];
    const allowed = registry.checkCall(tool, args, "ui");
    return [
      {
        key: `batch:${name}`,
        label: action.title,
        icon: "zap",
        disabledReason: allowed === true ? null : refusalText(strings, allowed),
        onSelect: () => void registry.callTool(tool, args, "ui"),
      },
    ];
  });
}

/**
 * The bulk bar's and bulk menu's items for `ids` (spec 03-views §3.3, 05-shell §4.10): Move to…
 * (the picker with the list), Duplicate, Archive (under an archive owner, §4.7), Delete
 * (`workspace.card.trash` with a trash, else `workspace.card.delete`), the `batch` actions every
 * selected card's type declares, Clear. Each is one call with `cardIds`; any card's refusal
 * disables the item with its reason.
 */
export function bulkItems(
  registry: CommandRegistry,
  strings: ShellStrings,
  state: WorkspaceState,
  ids: readonly CardId[],
  actions: BulkActions,
): BulkItem[] {
  const nodes = ids.flatMap((id) => selectNode(state.tree, id) ?? []);
  const [first] = nodes;
  if (!first) return [];
  const cardIds = nodes.map((n) => n.id);
  const reason = (tool: string, args: JsonObject) => {
    const allowed = registry.checkCall(tool, args, "ui");
    return allowed === true ? null : refusalText(strings, allowed);
  };
  const call = (tool: string, args: JsonObject) => void registry.callTool(tool, args, "ui");
  const parent = state.tree;
  const deleteTool = deleteToolFor(parent, first.id);
  return [
    {
      key: "move",
      label: strings.moveTo,
      icon: "move",
      disabledReason: reason("ui.movePicker.open", { cardId: first.id, cardIds }),
      onSelect: () => actions.openPicker({ mode: "move", cardId: first.id, cardIds }),
    },
    {
      key: "duplicate",
      label: strings.duplicate,
      icon: "copy",
      disabledReason: reason("workspace.card.copy", { cardIds }),
      onSelect: () => call("workspace.card.copy", { cardIds }),
    },
    ...(selectArchiveOwner(state.tree, first.id)
      ? [
          {
            key: "archive",
            label: strings.archive,
            icon: "archive",
            disabledReason: reason("workspace.card.archive", { cardIds }),
            onSelect: () => call("workspace.card.archive", { cardIds }),
          },
        ]
      : []),
    ...batchItems(registry, strings, nodes, cardIds),
    {
      key: "delete",
      label: strings.deleteCard,
      icon: "trash-2",
      destructive: true,
      disabledReason: reason(deleteTool, { cardIds }),
      onSelect: () => call(deleteTool, { cardIds }),
    },
    {
      key: "clear",
      label: strings.clearSelection,
      icon: "x",
      disabledReason: null,
      onSelect: () => call("ui.selection.clear", {}),
    },
  ];
}

/** "3 selected" (spec 05-shell §4.10 `selectedCount`). */
export function selectedText(strings: ShellStrings, n: number): string {
  return fill(strings.selectedCount, { n });
}

/**
 * Whether card `id` is in the multi-selection (`ui.selection`): its tile, wherever drawn, is marked
 * `data-selected` (spec 03-views §3.3, decision 201).
 */
export function inSelection(state: WorkspaceState, id: CardId): boolean {
  return state.ui.selection?.includes(id) ?? false;
}

/** Whether the card menu of `id` is the bulk menu: a selection of more than one includes it. */
export function bulkMenuFor(state: WorkspaceState, id: CardId): readonly CardId[] | undefined {
  const selection = state.ui.selection ?? [];
  return selection.length > 1 && selection.includes(id) ? selection : undefined;
}

/**
 * The selection after `gesture` on the Cards tree row of `id` (spec 05-shell §2.3): among the shown
 * rows of the same parent, as `selectionAfter`.
 */
export function treeSelection(
  state: WorkspaceState,
  rows: readonly {
    readonly node: { readonly id: CardId };
    readonly parentId?: CardId | undefined;
  }[],
  id: CardId,
  gesture: SelectGesture,
): CardId[] {
  const parentId = rows.find((r) => r.node.id === id)?.parentId;
  const ordered = rows.filter((r) => r.parentId === parentId).map((r) => r.node.id);
  return selectionAfter(state.ui.selection ?? [], ordered, id, gesture);
}

/**
 * The layout item a click went to (spec 03-views §3.3, decision 201): the innermost element of the
 * event's composed `path` inside the layout `root` whose `data-layout-item` or
 * `data-chlorofil-card` is one of `ordered` — a row, a grid or board tile (through its shadow
 * root in the Web Components shell), a calendar item or a timeline bar. A card nested in a tile
 * (its icon grid) is not an item, so the tile is.
 */
export function layoutItemAt(
  path: readonly EventTarget[],
  root: Element,
  ordered: readonly CardId[],
): CardId | undefined {
  for (const target of path) {
    if (target === root) return undefined;
    if (!(target instanceof Element)) continue;
    const id =
      target.getAttribute("data-layout-item") ?? target.getAttribute("data-chlorofil-card");
    if (id !== null && ordered.includes(id)) return id;
  }
  return undefined;
}

/**
 * Sets the selection to `ids` (`ui.selection.set`), or clears it (`ui.selection.clear`) for none.
 */
export function applySelection(registry: CommandRegistry, ids: readonly CardId[]): void {
  if (ids.length === 0) void registry.callTool("ui.selection.clear", {}, "ui");
  else void registry.callTool("ui.selection.set", { cardIds: [...ids] }, "ui");
}
