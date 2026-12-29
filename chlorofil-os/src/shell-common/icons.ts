/**
 * Which icon a shell draws for a card, as an `IconRef` every shell resolves its own way, and how
 * many child icons a thumbnail holds.
 */
import {
  type CardNode,
  type ChildPreview,
  getCardType,
  type IconRef,
  ROOT_ID,
  type ThumbnailSize,
  type TileBox,
} from "@/core";
import { fitCount, slotsForHeight } from "./tiles";

export const ROOT_ICON: IconRef = { name: "layout-grid" };

/** The icon of a card whose type this build does not register. */
export const UNKNOWN_TYPE_ICON: IconRef = { name: "file-question" };

/** A card's icon: the root's, its type's, or the unknown-type icon. */
export function typeIconRef(node: CardNode): IconRef {
  if (node.id === ROOT_ID) return ROOT_ICON;
  return getCardType(node.type)?.icon ?? UNKNOWN_TYPE_ICON;
}

/**
 * Icon cells per thumbnail (spec 05-shell §10): two rows of the grid's columns (`cardIconGrid`
 * widens by container query). With more children the last cell says "+N more" instead.
 */
const ICON_CELLS: Readonly<Record<ThumbnailSize, number>> = {
  compact: 6,
  regular: 6,
  wide: 12,
};

/**
 * Slots per thumbnail preview without a `ctx.tile`: the icon cells, or the rows of a `list` or a
 * `table` (under its header) that fit a 320px tile's body; the last slot says "+N more" when the
 * children do not fit.
 */
function previewSlots(preview: ChildPreview, size: ThumbnailSize): number {
  if (preview === "list") return 7;
  if (preview === "table") return 6;
  return ICON_CELLS[size];
}

/** The custom property of the thumbnail icon grid's column count. */
const ICON_COLUMNS_PROPERTY = "--chlorofil-icon-cols";

/**
 * An icon cell's box in a thumbnail, in px (`cardIconCell` is 80 wide, at least 76 in a narrow
 * track), and the grid gap.
 */
const ICON_CELL = { width: 76, height: 84, gap: 8 } as const;

/** The row pitch of the `list` and `table` previews: a 28px row and its 2px spacing. */
const PREVIEW_PITCH = 30;

/** What a thumbnail's child preview shows: its slots and, for icons, the grid's columns. */
interface IconGridFit {
  readonly slots: number;
  readonly columns?: number;
}

/**
 * The slots of a thumbnail's child preview: what fits the tile's `ctx.tile` (a 1×2 tile keeps the
 * fixed counts, a 1×1 one gets one row); without one, the fixed counts for the size class.
 */
export function iconGridFit(
  preview: ChildPreview,
  tile: TileBox | undefined,
  size: ThumbnailSize,
): IconGridFit {
  if (!tile) return { slots: previewSlots(preview, size) };
  if (preview !== "icons") {
    return { slots: slotsForHeight(tile.height, previewSlots(preview, "regular"), PREVIEW_PITCH) };
  }
  const columns = fitCount(tile.width, ICON_CELL.width, ICON_CELL.gap);
  const rows = slotsForHeight(tile.height, 2, ICON_CELL.height + ICON_CELL.gap);
  return { slots: columns * rows, columns };
}

/**
 * The inline style of a thumbnail icon grid with `columns` (none: the class's 3, or 6 when wide).
 */
export function iconGridStyleOf(columns: number | undefined): Record<string, string> {
  return columns === undefined ? {} : { [ICON_COLUMNS_PROPERTY]: String(columns) };
}

/** A thumbnail's icon grid: the icons shown, how many fold into "+N more". */
export interface IconGridFold<T> {
  readonly shown: readonly T[];
  readonly more: number;
}

/**
 * Folds `children` into an icon grid of `cells`: up to `cells` icons, or one fewer and "+N more".
 */
export function foldIconGrid<T>(children: readonly T[], cells: number): IconGridFold<T> {
  const shown = children.length > cells ? children.slice(0, cells - 1) : children;
  return { shown, more: children.length - shown.length };
}
