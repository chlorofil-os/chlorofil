/**
 * Which icon a shell draws for a card (spec 02-card-types §2.1 `icon`, DS §3.8), as an `IconRef`
 * every shell resolves its own way: the React shell through lucide-react, the Web Components shell
 * through its host's `iconResolver` (spec 09-architecture §5).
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

/** The workspace root's icon (DS §3.8). */
export const ROOT_ICON: IconRef = { name: "layout-grid" };

/** The icon of a card whose type this build does not register. */
export const UNKNOWN_TYPE_ICON: IconRef = { name: "file-question" };

/** A card's icon: the root's, its type's, or the unknown-type icon. */
export function typeIconRef(node: CardNode): IconRef {
  if (node.id === ROOT_ID) return ROOT_ICON;
  return getCardType(node.type)?.icon ?? UNKNOWN_TYPE_ICON;
}

/**
 * Icon cells per thumbnail (spec 05-shell §10): two rows of the grid's columns, 3×2 on a 288px
 * tile, 6×2 on a `wide` one (`cardIconGrid` widens by container query). With more children the
 * last cell says "+N more" instead.
 */
export const ICON_CELLS: Readonly<Record<ThumbnailSize, number>> = {
  compact: 6,
  regular: 6,
  wide: 12,
};

/**
 * Slots per thumbnail preview (decision 189): the icon cells, or the 28px rows of a `list` (2px
 * apart) or a `table` (under its header) that fit a 320px tile's body; the last slot says "+N more"
 * when the children do not fit, as in the icon grid. Without a `ctx.tile` (`iconGridFit`).
 */
export function previewSlots(preview: ChildPreview, size: ThumbnailSize): number {
  if (preview === "list") return 7;
  if (preview === "table") return 6;
  return ICON_CELLS[size];
}

/**
 * The custom property of the thumbnail icon grid's column count (`cardIconGrid`, `iconGridFit`).
 */
export const ICON_COLUMNS_PROPERTY = "--chlorofil-icon-cols";

/**
 * An icon cell's box in a thumbnail (`cardIconCell` 80px wide, ≥ 76 in a narrow track; 84 high),
 * the grid gap 8.
 */
const ICON_CELL = { width: 76, height: 84, gap: 8 } as const;

/** The row pitch of the `list` and `table` previews: a 28px row and its 2px spacing. */
const PREVIEW_PITCH = 30;

/** What a thumbnail's child preview shows: its slots and, for icons, the grid's columns. */
export interface IconGridFit {
  readonly slots: number;
  readonly columns?: number;
}

/**
 * The slots of a thumbnail's child preview (spec 05-shell §10, decision 215): with the tile's
 * `ctx.tile`, the icon columns that fit its width times the icon rows that fit its height, or the
 * preview rows that fit its height (a 1×2 tile keeps the fixed counts, `previewSlots`; a 1×1 one
 * gets one row); without one, the fixed counts for the size class.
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

/**
 * A thumbnail's icon grid (spec 02-card-types §1, 05-shell §10): the icons shown, how many fold
 * into "+N more".
 */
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
