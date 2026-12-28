/** A thumbnail's child icons and preview rows (spec 02-card-types §1, decision 189). */
import {
  type CardNode,
  childNumber,
  type ChildPreview,
  childPreviewOf,
  liveIndexOf,
  selectRowChildren,
  selectSummary,
  type Summary,
  type ThumbnailSize,
  type TileBox,
} from "@/core";
import { foldIconGrid, type IconGridFold, iconGridFit, iconGridStyleOf } from "./icons";
import type { NativeShell } from "./nativeShell";
import { iconTooltip, shownNumber } from "./strings";
import { badgeOf } from "./typeEntries";

/** One child icon of a thumbnail: the card, its number, Open's name and refusal. */
export interface ChildIcon {
  readonly node: CardNode;
  readonly number: string;
  readonly label: string;
  readonly tooltip: string;
  readonly openWhy: string | null;
  readonly summary: Summary;
}

/**
 * Card `node`'s icon, numbered `number` in the tree (shown by `chrome` and the type's `display`):
 * "Open <number> <title> <badge>", the tooltip, Open's refusal and the summary.
 */
export function childIconOf(
  shell: Pick<NativeShell, "context" | "openWhy">,
  tree: CardNode,
  node: CardNode,
  number: string,
): ChildIcon {
  const { config } = shell.context;
  const shown = shownNumber(config, node, number);
  const summary = selectSummary(tree, node.id);
  const badge = badgeOf(summary)?.text ?? "";
  return {
    node,
    number: shown,
    label: [config.strings.open, shown, node.title, badge].filter(Boolean).join(" "),
    tooltip: iconTooltip(shown, node.title),
    openWhy: shell.openWhy(node),
    summary,
  };
}

/**
 * A click on child `icon`'s Open control (an icon cell, a preview row): zooms in from the clicked
 * element through the stage controller, unless Open is refused; the click goes no further.
 */
export function openChild(
  shell: Pick<NativeShell, "stage">,
  icon: ChildIcon,
  event: MouseEvent,
): void {
  event.stopPropagation();
  if (icon.openWhy !== null) return;
  const from = event.currentTarget instanceof Element ? event.currentTarget : undefined;
  shell.stage.open(icon.node.id, from);
}

/** A thumbnail's child preview: which, the grid's style, the icons shown and the "+N more". */
export interface ChildIconGrid {
  readonly preview: ChildPreview;
  readonly style: Record<string, string>;
  readonly fold: IconGridFold<ChildIcon>;
}

/**
 * The icons of the children of `parent`, numbered `parentNumber`: the cells that fit the tile
 * (`iconGridFit` of its `ctx.tile`; without one, two rows for its size class).
 */
export function childIconGrid(
  shell: Pick<NativeShell, "context" | "openWhy">,
  tree: CardNode,
  parent: CardNode,
  parentNumber: string,
  size: ThumbnailSize,
  tile: TileBox | undefined,
): ChildIconGrid {
  const preview = childPreviewOf(parent);
  const fit = iconGridFit(preview, tile, size);
  const { shown, more } = foldIconGrid(selectRowChildren(parent), fit.slots);
  const icons = shown.map((node) =>
    childIconOf(shell, tree, node, childNumber(parentNumber, liveIndexOf(parent, node))),
  );
  return { preview, style: iconGridStyleOf(fit.columns), fold: { shown: icons, more } };
}
