/**
 * The card picker (spec 05-shell §4.5, 04-facts-query §6) as every shell draws it: the rows (every
 * card outside the trash, as an indented tree, or the titles matching the filter, flat), the
 * registry call choosing a row makes in each mode, each row's refusal, the title, and the keys that
 * skip disabled rows. Framework-free.
 */
import {
  type CardId,
  type CardNode,
  type CommandRegistry,
  type JsonObject,
  LINK_TYPE,
  liveChildren,
  refuse,
  selectNode,
  selectParent,
} from "@/core";
import { toolReason } from "./controls";
import { fill, refusalText, type ShellStrings } from "./strings";
import type { PickerRequest } from "./tools/ui";

export type PickerMode = PickerRequest["mode"];

/** The Move / Copy toggle's values, in order. */
export const PICKER_MODES = ["move", "copy"] as const;

/** One row: a card and its depth (root 0). */
export interface PickerRow {
  readonly node: CardNode;
  readonly depth: number;
}

/** The current parent in Move mode: moving there would change nothing the picker offers. */
const ALREADY_THERE = refuse("alreadyThere", "Already in this card");

/**
 * Every card outside the bins, root first, in tree order, with its depth (root 0); the trash and
 * archive owners themselves are listed (spec 05-shell §4.7, §7).
 */
export function pickerRows(tree: CardNode): PickerRow[] {
  const rows: PickerRow[] = [];
  const walk = (node: CardNode, depth: number) => {
    rows.push({ node, depth });
    liveChildren(node).forEach((child) => walk(child, depth + 1));
  };
  walk(tree, 0);
  return rows;
}

/** The rows whose title contains `needle` (lower case, trimmed); all of them for "". */
export function filterPickerRows(rows: readonly PickerRow[], needle: string): readonly PickerRow[] {
  return needle ? rows.filter((r) => r.node.title.toLowerCase().includes(needle)) : rows;
}

/** The registry call choosing `targetId` makes in `mode`. */
export function pickerCall(
  request: PickerRequest,
  mode: PickerMode,
  targetId: CardId,
): { readonly tool: string; readonly args: JsonObject } {
  if (request.mode === "link") {
    const data = { target: { ref: targetId } };
    return {
      tool: "workspace.card.create",
      args: { parentId: request.parentId, type: LINK_TYPE, data },
    };
  }
  const tool = mode === "copy" ? "workspace.card.copy" : "workspace.card.move";
  const cards =
    request.cardIds && request.cardIds.length > 1
      ? { cardIds: [...request.cardIds] }
      : { cardId: request.cardId };
  return { tool, args: { ...cards, newParentId: targetId } };
}

/**
 * Why each of `rows` cannot be chosen (the call's `canCall` refusal in `strings`), or null: in
 * Move mode the card's current parent is `alreadyThere`.
 */
export function pickerReasons(
  registry: CommandRegistry,
  strings: ShellStrings,
  tree: CardNode,
  request: PickerRequest,
  mode: PickerMode,
  rows: readonly PickerRow[],
): (string | null)[] {
  const currentParent =
    request.mode === "link" || mode !== "move" ? undefined : selectParent(tree, request.cardId)?.id;
  return rows.map(({ node }) => {
    if (node.id === currentParent) return refusalText(strings, ALREADY_THERE);
    const { tool, args } = pickerCall(request, mode, node.id);
    return toolReason(registry, strings, tool, args);
  });
}

/**
 * The dialog's title: "Link to…" in link mode, Move / Copy "N cards" for a selection, else Move /
 * Copy "<title>".
 */
export function pickerTitle(
  strings: ShellStrings,
  tree: CardNode,
  request: PickerRequest,
  mode: PickerMode,
): string {
  if (request.mode === "link") return strings.linkPickerTitle;
  const many = request.cardIds?.length ?? 0;
  if (many > 1) {
    return fill(mode === "copy" ? strings.copyManyTitle : strings.moveManyTitle, { n: many });
  }
  const source = selectNode(tree, request.cardId);
  return fill(mode === "copy" ? strings.copyTitle : strings.moveTitle, {
    title: source?.title ?? "",
  });
}

/**
 * The index of the first enabled row from `from` going `step` (±1), or `fallback` when there is
 * none: arrows, Home and End skip rows the card cannot go to.
 */
export function nextEnabled(
  reasons: readonly (string | null)[],
  from: number,
  step: 1 | -1,
  fallback: number,
): number {
  for (let i = from; i >= 0 && i < reasons.length; i += step) {
    if (reasons[i] === null) return i;
  }
  return fallback;
}

/** The row `key` (ArrowDown, ArrowUp, Home, End) moves to from `active`; undefined for others. */
export function pickerKeyTarget(
  reasons: readonly (string | null)[],
  active: number,
  key: string,
): number | undefined {
  const last = reasons.length - 1;
  switch (key) {
    case "ArrowDown":
      return nextEnabled(reasons, active + 1, 1, active);
    case "ArrowUp":
      return nextEnabled(reasons, active - 1, -1, active);
    case "Home":
      return nextEnabled(reasons, 0, 1, active);
    case "End":
      return nextEnabled(reasons, last, -1, active);
    default:
      return undefined;
  }
}

/**
 * The one row the picker lights: the hovered row while the pointer is over the list, else the
 * active one. A pointer move over an enabled row also makes it the active row, so the two never
 * light apart (spec 05-shell §4.5).
 */
export function pickerLit(active: number, hover: number | null): number {
  return hover ?? active;
}
