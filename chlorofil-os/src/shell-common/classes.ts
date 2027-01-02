/** The utility-class sets every shell draws with (spec 05-shell §9): TS constants, never CSS. */
import type { ShellLayout, ThumbnailSize, TilePacking, TileShape } from "@/core";

/** Keyboard focus ring on interactive elements. */
export const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The focus ring outside a framed surface, where a ring on the border would merge with it and with
 * the neighbours' hover fill. The 2px gap takes the colour of the surface it sits on: `desktop` for
 * tiles, `card` inside a tile or a layout. Rows keep the inset `focusRing`.
 */
const focusRingOffset = {
  desktop: `${focusRing} focus-visible:ring-offset-2 focus-visible:ring-offset-chlorofil-desktop`,
  card: `${focusRing} focus-visible:ring-offset-2 focus-visible:ring-offset-card`,
} as const;

/** Thin, theme-aware scrollbar (standard properties; Safari ignores them). */
export const scrollArea = "[scrollbar-width:thin] [scrollbar-color:hsl(var(--input))_transparent]";

/**
 * A sheet's scrolling list (card History, the inbox). It is focusable, so arrows and Page Up / Down
 * scroll it.
 */
export const sheetScroll = `min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-sm pb-1 pr-2 [scrollbar-gutter:stable] ${focusRing} ${scrollArea}`;

export const hoverSurface = "hover:bg-accent hover:text-accent-foreground";

/**
 * The selected and current tint, distinct from the `accent` hover. `selectedTintOpaque` is the same
 * tint mixed into `card`, for a surface that would otherwise let the desktop background through.
 */
const selectedTint = "bg-primary/10";
const selectedTintOpaque =
  "bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_10%)] hover:bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_15%)]";

/**
 * Entry and exit motion of overlays: the element enters from its `@starting-style` values (here and
 * in each set below) and leaves towards the same values while it carries `data-closing`
 * (overlays.ts).
 */
const overlayMotion =
  "motion-safe:transition-[opacity,transform] motion-safe:duration-enter motion-safe:ease-out [@starting-style]:opacity-0 data-[closing]:opacity-0";

const menuMotion = `${overlayMotion} [@starting-style]:scale-95 data-[closing]:scale-95`;

/** A dialog panel's motion, also the quick switcher's. */
const dialogMotion = `${overlayMotion} [@starting-style]:translate-y-1 data-[closing]:translate-y-1`;

/** A native dialog's `::backdrop`; it fades out on the dialog's exit copy. */
export const dialogBackdrop =
  "backdrop:bg-black/50 backdrop:motion-safe:transition-opacity backdrop:motion-safe:duration-enter [@starting-style]:backdrop:opacity-0 data-[closing]:backdrop:opacity-0";

/**
 * A modal dialog: a native `<dialog>` opened with `showModal()`. `dialogPlacement.top` anchors it
 * at 12vh, and takes the full width below 640px.
 */
export const dialogPanel = `bg-popover text-popover-foreground shadow-2xl focus:outline-none ${dialogBackdrop} ${dialogMotion}`;
export const dialogPlacement = {
  center: "m-auto w-full max-w-md rounded-xl p-6",
  top: "mx-auto mb-auto mt-[12vh] flex max-h-[76vh] w-full max-w-[560px] flex-col overflow-hidden rounded-xl p-0 max-sm:m-0 max-sm:max-h-[100dvh] max-sm:max-w-none max-sm:rounded-none",
} as const;

const toastEnter = `motion-safe:transition-[opacity,transform] motion-safe:duration-enter motion-safe:ease-out [@starting-style]:opacity-0 [@starting-style]:translate-y-2`;

const panelMotion = `${overlayMotion} [@starting-style]:-translate-x-2 data-[closing]:-translate-x-2`;

/** The tile or icon cell left in place while its card is dragged. */
export const dragSourceFade = "opacity-[var(--chlorofil-drag-source-opacity,0.3)]";
/** `dragSourceFade` while the element carries `data-dragging="true"`. */
export const dragSourceFaded =
  "data-[dragging=true]:opacity-[var(--chlorofil-drag-source-opacity,0.3)]";
/**
 * A layout item in the multi-selection (`data-selected="true"`): the outline, and the opaque tint
 * for an item with its own surface.
 */
const selectedItemRing = "data-[selected=true]:ring-2 data-[selected=true]:ring-ring";
const selectedItemTint =
  "data-[selected=true]:bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_10%)]";

/**
 * Thumbnail frame (spec 02-card-types §1). Its size is fixed per span (`tileFrame`), so off-screen
 * tiles skip style, layout and paint until scrolled near. An inline-size container, so
 * `cardIconGrid` takes its columns from the tile's width.
 */
export const tile = `group/tile relative flex shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm transition-shadow hover:shadow-md [container-type:inline-size] [content-visibility:auto] ${dragSourceFaded} ${focusRingOffset.desktop} ${selectedItemRing} ${selectedItemTint}`;

/**
 * A tile's box from its span: `--chlorofil-tile-cols` × `--chlorofil-tile-rows` (default 1×2) grid
 * tracks with their gaps, 288×320 by default. `contain-intrinsic-size` repeats it, so
 * `content-visibility: auto` keeps the off-screen box. Every tile grid sets
 * `--chlorofil-tile-width` to 100%, which fills the stretched columns' width instead.
 * `tileGridItem` places the tile over that many columns and rows.
 */
export const tileFrame =
  "w-[var(--chlorofil-tile-width,calc(var(--chlorofil-tile-cols,1)*var(--chlorofil-tile-column,288px)_+_(var(--chlorofil-tile-cols,1)_-_1)*var(--chlorofil-tile-gap,24px)))] h-[calc(var(--chlorofil-tile-rows,2)*var(--chlorofil-tile-row,148px)_+_(var(--chlorofil-tile-rows,2)_-_1)*var(--chlorofil-tile-gap,24px))] [contain-intrinsic-size:calc(var(--chlorofil-tile-cols,1)*var(--chlorofil-tile-column,288px)_+_(var(--chlorofil-tile-cols,1)_-_1)*var(--chlorofil-tile-gap,24px))_calc(var(--chlorofil-tile-rows,2)*var(--chlorofil-tile-row,148px)_+_(var(--chlorofil-tile-rows,2)_-_1)*var(--chlorofil-tile-gap,24px))]";
/** What every shape but `rect` adds to a tile frame. */
const shapedTile =
  "pointer-events-none isolate !border-transparent !bg-transparent ![--tw-shadow:0_0_#0000] hover:![--tw-shadow:0_0_#0000] focus-visible:![--tw-ring-shadow:0_0_#0000] focus-visible:![--tw-ring-offset-shadow:0_0_#0000] [&>*]:pointer-events-auto before:pointer-events-auto before:absolute before:inset-[3px] before:-z-10 before:bg-card before:content-[''] data-[selected=true]:before:bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_10%)] after:pointer-events-none after:absolute after:inset-0 after:-z-20 after:hidden after:content-[''] focus-visible:after:block";
/**
 * A shaped tile's frame, added to `tile` (spec 05-shell §1.6.1). It keeps the grid box and loses
 * its own surface: `::before` draws the shape 3px in, `::after` the focus ring along it. The frame
 * takes no pointer events (its surface and content do), so the hit area is the shape. Its padding
 * insets bar and body to the shape's safe box (core `tileSafeInsets`).
 */
export const tileShapeFrame: Readonly<Record<TileShape, string>> = {
  rect: "",
  circle: `${shapedTile} px-[calc(3px_+_0.1465*(100%_-_6px))] py-[calc(3px_+_0.1465*((var(--chlorofil-tile-rows,2)*var(--chlorofil-tile-row,148px)_+_(var(--chlorofil-tile-rows,2)_-_1)*var(--chlorofil-tile-gap,24px))_-_6px))] before:rounded-[50%] before:border before:border-border after:rounded-[50%] after:border-2 after:border-ring`,
  pill: `${shapedTile} p-[calc(3px_+_0.1465*(min(100%,(var(--chlorofil-tile-rows,2)*var(--chlorofil-tile-row,148px)_+_(var(--chlorofil-tile-rows,2)_-_1)*var(--chlorofil-tile-gap,24px)))_-_6px))] before:rounded-full before:border before:border-border after:rounded-full after:border-2 after:border-ring`,
  hexagon: `${shapedTile} px-[calc(3px_+_0.25*(100%_-_6px))] py-[3px] [filter:drop-shadow(0_1px_2px_hsl(var(--foreground)/0.25))] before:[clip-path:polygon(25%_0,75%_0,100%_50%,75%_100%,25%_100%,0_50%)] after:bg-ring after:[clip-path:polygon(25%_0,75%_0,100%_50%,75%_100%,25%_100%,0_50%)]`,
};
export const tileGridItem =
  "[grid-column:span_var(--chlorofil-tile-cols,1)/span_var(--chlorofil-tile-cols,1)] [grid-row:span_var(--chlorofil-tile-rows,2)/span_var(--chlorofil-tile-rows,2)]";

/**
 * Text clamped to the lines a thumbnail's tile has room for (`tileLinesStyleOf`), then an ellipsis.
 */
export const tileLineClamp = "line-clamp-[var(--chlorofil-tile-lines)]";

/** The tile's body box by its size class; a one-row tile has room for one summary line. */
export const tileBody: Readonly<Record<ThumbnailSize, string>> = {
  compact: "flex min-h-0 flex-1 flex-col overflow-hidden text-sm px-4 py-1.5",
  regular: "flex min-h-0 flex-1 flex-col overflow-hidden text-sm p-4",
  wide: "flex min-h-0 flex-1 flex-col overflow-hidden text-sm p-4",
};

/**
 * The tile's bar. `tileCount`, the count of cards inside, sits at the bar's right end under the
 * toolbar, which covers it while shown; without hover (touch) it is in the bar's flow before the
 * toolbar.
 */
export const tileHeader =
  "relative flex shrink-0 items-center gap-2 border-b border-border/60 bg-card px-3 py-2";
export const tileNumber =
  "shrink-0 select-none whitespace-nowrap font-sans text-[11px] font-medium leading-none tabular-nums text-muted-foreground";
export const tileTitle = "min-w-0 flex-1";
export const tileCount =
  "absolute right-3 top-1/2 -translate-y-1/2 select-none whitespace-nowrap text-[11px] font-medium leading-none tabular-nums text-muted-foreground [@media(hover:none)]:static [@media(hover:none)]:shrink-0 [@media(hover:none)]:translate-y-0";

/** The docked card's placeholder tile: its title in the bar, not editable. */
export const dockedTileTitle = "min-w-0 flex-1 truncate text-sm text-foreground";

/**
 * A card's toolbar group. On a tile (`compact`) it shows on demand: while the tile is hovered,
 * holds keyboard focus or has a menu open, and always without hover or with a coarse pointer (some
 * browsers report hover for a touch screen). Opacity only, so its buttons stay in the tab order and
 * the accessibility tree; opaque on the bar's surface, so it covers the count under it.
 */
export function cardToolbar(compact: boolean): string {
  return compact
    ? "relative ml-auto flex shrink-0 items-center gap-0 bg-inherit opacity-0 motion-safe:transition-opacity group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100 [@media(pointer:coarse)]:opacity-100"
    : "ml-auto flex shrink-0 items-center gap-0.5";
}

/**
 * A display number. It never shrinks, as it must always read in full, and has tabular figures, so
 * "1.10" and "1.11" line up. `default` is the full title bar's chip, in `foreground` as
 * `muted-foreground` on `muted` would fall under 4.5:1.
 */
export const badge =
  "shrink-0 select-none whitespace-nowrap font-sans text-[11px] font-medium leading-none tabular-nums";
export const badgeTone = {
  default: "rounded-md bg-muted px-1.5 py-1 text-foreground",
  subtle: "text-muted-foreground",
} as const;

export const iconButton = `rounded-sm text-muted-foreground transition-colors ${hoverSurface} ${focusRing} aria-disabled:cursor-not-allowed aria-disabled:bg-transparent aria-disabled:text-muted-foreground/50 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground/50`;
/** `xs` (24px) is for the thumbnail toolbar only: 288px tiles cannot fit 28px buttons. */
export const iconButtonPad = { xs: "p-1", sm: "p-1.5", md: "p-2" } as const;

/**
 * A navigation-panel tree row: `current` is the focused card, `selected` one in the
 * multi-selection. Text at rest is `foreground` at 65%, as `muted-foreground` on the panel's tint
 * falls under 4.5:1 in light.
 */
export function treeRow(current: boolean, selected = false): string {
  const tone = current
    ? `${selectedTint} text-primary hover:bg-primary/15`
    : selected
      ? `${selectedTint} text-foreground hover:bg-primary/15`
      : `text-foreground/65 ${hoverSurface}`;
  return `group flex h-8 w-full cursor-pointer select-none items-center gap-1.5 rounded-sm pr-1 text-left text-sm transition-colors [@media(pointer:coarse)]:h-11 ${focusRing} focus-visible:ring-inset ${tone} ${selected ? "ring-1 ring-inset ring-ring" : ""}`;
}

/** The navigation-panel tree: rows 2px apart, so adjacent tints stay separate. */
export const treeList = "flex flex-col gap-0.5 py-0.5";

/** A navigation-panel section heading, dimmed as the rows. */
export const navSectionHeading =
  "flex w-full items-center gap-1 rounded-sm px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-foreground/65 transition-colors hover:text-foreground";

/**
 * A tree row's two small controls, one size: the expand chevron (and its placeholder on rows
 * without one) and the row menu, shown on row hover and never under `(hover: none)`, where a long
 * press opens the menu.
 */
export const treeChevron =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-card hover:text-card-foreground";
export const treeChevronSpace = "w-6 shrink-0";
export const treeRowMenu = `invisible ${treeChevron} group-hover:visible [@media(hover:none)]:hidden`;
export const TREE_CONTROL_ICON = 14;

/**
 * A child icon in a thumbnail: an 80px cell (three fill a 288px tile's body), its Open button, icon
 * box and caption. The caption wraps at word boundaries only, so no hyphen lands before the
 * ellipsis. The grid takes `--chlorofil-icon-cols` columns (`iconGridFit`); unset, three, or six in
 * a tile at least 36rem wide.
 */
export const cardIconCell =
  "group relative flex w-20 select-none flex-col items-center gap-1.5 rounded-lg p-1 text-left";
export const cardIconButton = `flex w-full flex-col items-center gap-1.5 rounded-sm aria-disabled:cursor-not-allowed ${focusRingOffset.card}`;
export const cardIconBox =
  "flex h-10 w-10 items-center justify-center rounded-md bg-muted/70 text-muted-foreground transition-colors group-hover:text-primary";
export const cardIconText =
  "block w-full text-balance text-center text-xs font-medium leading-tight text-foreground hyphens-none [overflow-wrap:normal]";
export const cardIconClamp = "line-clamp-2";
export const cardIconGrid =
  "grid min-h-0 flex-1 grid-cols-[repeat(var(--chlorofil-icon-cols,3),minmax(0,1fr))] content-start justify-items-center gap-2 overflow-hidden [@container(min-width:36rem)]:grid-cols-[repeat(var(--chlorofil-icon-cols,6),minmax(0,1fr))]";
/**
 * The `icons` layout: `cardIconCell`s in auto-fill columns across the stage's width. The icon box
 * takes the `card` surface, a border and a shadow, as `muted` would match the page in the light
 * theme; `cardIconMore` is a thumbnail grid's "+N more" cell.
 */
export const layoutIconGrid =
  "grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] content-start justify-items-center gap-x-2 gap-y-4 [&_[data-icon-box]]:border [&_[data-icon-box]]:border-border [&_[data-icon-box]]:bg-card [&_[data-icon-box]]:shadow-sm";
export const layoutIconSelected = `${selectedItemRing} ${selectedItemTint}`;
export const cardIconMore =
  "flex w-20 items-center justify-center text-center text-xs text-muted-foreground";

/**
 * A thumbnail's `list` preview of its children: 28px rows 2px apart, each an Open button, and a "+N
 * more" line last.
 */
export const cardPreviewList = "flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden";
export const cardPreviewRow =
  "group relative flex h-7 shrink-0 select-none items-center rounded-md transition-colors hover:bg-accent";
export const cardPreviewButton = `flex h-full w-full min-w-0 items-center gap-2 rounded-md px-1.5 text-left aria-disabled:cursor-not-allowed ${focusRing}`;
export const cardPreviewIcon =
  "flex shrink-0 text-muted-foreground transition-colors group-hover:text-primary";
export const cardPreviewTitle = "min-w-0 flex-1 truncate text-xs font-medium text-foreground";
export const cardPreviewOpen =
  "flex shrink-0 text-muted-foreground transition-colors group-hover:text-accent-foreground";
export const cardPreviewMore =
  "flex h-7 shrink-0 items-center px-1.5 text-xs text-muted-foreground";

/**
 * A thumbnail's `table` preview: 28px rows 2px apart. The title cell holds the Open button, whose
 * overlay makes the whole row its target and carries the focus ring.
 */
export const cardPreviewTable =
  "w-full shrink-0 table-fixed border-separate border-spacing-y-0.5 text-xs";
export const cardPreviewHead =
  "h-6 truncate px-1.5 text-left text-[11px] font-medium text-muted-foreground";
export const cardPreviewColumn = { title: "", type: "w-20", changed: "w-[4.5rem]" } as const;
export const cardPreviewTableRow = "group relative h-7 select-none";
const cardPreviewCellBase =
  "truncate px-1.5 transition-colors first:rounded-l-md last:rounded-r-md group-hover:bg-accent";
export const cardPreviewCell = `${cardPreviewCellBase} text-muted-foreground`;
export const cardPreviewTitleCell = `${cardPreviewCellBase} font-medium text-foreground`;
export const cardPreviewRowButton =
  "block w-full truncate text-left after:absolute after:inset-0 after:rounded-md aria-disabled:cursor-not-allowed focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring";

/**
 * The breadcrumb (spec 05-shell §2.2). Its items are 2px apart, so adjacent tints stay separate.
 * The nav reaches 2px past its box on each side, so the list's padding (room for the focus ring
 * inside the clipping nav) does not widen the bar's 12px gaps beside it.
 */
export const crumbNav = "-mx-0.5 min-w-0 overflow-hidden";
export const crumbList =
  "flex min-w-0 flex-nowrap items-center gap-0.5 p-0.5 text-[11px] font-medium leading-[14px] text-muted-foreground [&>li]:gap-0.5";
export const crumb = `h-7 min-w-0 max-w-[160px] truncate rounded-sm px-1.5 leading-7 transition-colors ${hoverSurface} ${focusRing}`;
/** A crumb of the forward trail after the current card: an ancestor crumb, dimmed. */
export const crumbForward = `${crumb} text-muted-foreground/60`;
export const crumbMore = `h-7 shrink-0 rounded-sm px-1 transition-colors ${hoverSurface} ${focusRing}`;
export const crumbSeparator = `flex h-7 w-7 shrink-0 items-center justify-center rounded-sm transition-colors aria-expanded:bg-accent ${hoverSurface} ${focusRing}`;
export const crumbCurrent = `h-7 min-w-0 max-w-[320px] truncate rounded-sm px-1.5 leading-7 text-primary transition-colors ${selectedTint} hover:bg-primary/15`;

/**
 * The shell's frame per layout (spec 05-shell §1.2): the workspace root, the row of panel, stage
 * and dock in it, the blank surface while the boot runs, and the boot failure's centred card.
 */
export const shellRoot: Readonly<Record<ShellLayout, string>> = {
  cards:
    "flex h-full flex-col bg-chlorofil-desktop p-2 text-foreground max-sm:p-0 [@media(max-height:560px)]:p-0",
  classic: "flex h-full flex-col bg-background text-foreground",
};
export const shellStageRow: Readonly<Record<ShellLayout, string>> = {
  cards: "flex min-h-0 flex-1 gap-2",
  classic:
    "flex min-w-0 flex-1 gap-2 bg-chlorofil-desktop p-2 max-sm:p-0 [@media(max-height:560px)]:p-0",
};
export const shellBooting = "h-full bg-chlorofil-desktop";
export const bootFailureFrame = "flex h-full items-center justify-center bg-chlorofil-desktop p-4";
export const bootFailurePanel =
  "w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-sm";

/**
 * The stage's frame and scrolling body. The body (as `dockBody`) reserves the scrollbar's width on
 * both edges, so nothing shifts when it comes or goes; its side padding is the scroll padding minus
 * that width (`--chlorofil-scrollbar`, scrollbar.ts), so the space matches on all four sides.
 * `--chlorofil-scroll-pad` publishes the padding, which `layoutFrame` repeats at its own bottom.
 *
 * Compact chrome (spec 05-shell §2.8): on a narrow (< 640px) or short (≤ 560px, a phone held
 * sideways) viewport the shell frame drops its margin, the body's padding shrinks with no reserved
 * gutter, and `stageBar` tightens, so the card gets the screen.
 */
export const stageFrame =
  "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm";
export const stageBody = `flex flex-1 flex-col overflow-auto bg-chlorofil-desktop py-6 px-[max(0px,calc(1.5rem-var(--chlorofil-scrollbar,0px)))] [--chlorofil-scroll-pad:1.5rem] [scrollbar-gutter:stable_both-edges] max-sm:px-2 max-sm:py-1.5 max-sm:[--chlorofil-scroll-pad:0.5rem] max-sm:[scrollbar-gutter:auto] [@media(max-height:560px)]:px-2 [@media(max-height:560px)]:py-1.5 [@media(max-height:560px)]:[--chlorofil-scroll-pad:0.5rem] [@media(max-height:560px)]:[scrollbar-gutter:auto] ${scrollArea}`;
/** The full card's title bar: wrapping on the stage, one row in the dock. */
export function stageBar(docked: boolean): string {
  return docked
    ? "flex shrink-0 items-center gap-2 border-b border-border bg-card px-3 py-3"
    : "flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-card px-4 py-3 max-sm:gap-x-1.5 max-sm:gap-y-1 max-sm:px-2 max-sm:py-2 [@media(max-height:560px)]:gap-x-1.5 [@media(max-height:560px)]:gap-y-1 [@media(max-height:560px)]:px-2 [@media(max-height:560px)]:py-2";
}
/**
 * The grid of child tiles: as many columns as fit at `--chlorofil-tile-column`, stretched to share
 * the whole width, so no strip is left over. A span kept wider than the grid (`clamp: "keep"`) adds
 * implicit columns, so the grid overflows and scrolls (spec 05-shell §1.6). `binTileGrid` is a
 * bin's grid, whose captioned tiles keep their own height (rows by content).
 */
export const tileGrid =
  "grid grid-cols-[repeat(auto-fill,minmax(var(--chlorofil-tile-column,288px),1fr))] auto-cols-[var(--chlorofil-tile-column,288px)] [--chlorofil-tile-width:100%] auto-rows-[var(--chlorofil-tile-row,148px)] gap-[var(--chlorofil-tile-gap,24px)]";
export const tileGridPacking: Readonly<Record<TilePacking, string>> = {
  ordered: "grid-flow-row",
  dense: "grid-flow-row-dense",
};
export const binTileGrid =
  "grid grid-cols-[repeat(auto-fill,minmax(var(--chlorofil-tile-column,288px),1fr))] [--chlorofil-tile-width:100%] gap-[var(--chlorofil-tile-gap,24px)]";

/** The stage body's size change on a zoom; under `prefers-reduced-motion` a cross-fade only. */
export const zoomMotion = {
  in: "motion-safe:animate-zoom-in motion-reduce:animate-fade-in",
  out: "motion-safe:animate-zoom-out motion-reduce:animate-fade-in",
} as const;

/**
 * The dragged tile while the browser takes the drag image: `--chlorofil-drag-opacity` on its
 * children, border and fill, important to win over the tile's own classes, and without transitions,
 * so the snapshot does not catch the start of one. Not the element's own `opacity`: Chromium paints
 * the drag image in the dragged element's own effect state, so its own opacity never reaches the
 * image.
 */
export const dragPreview =
  "!shadow-lg !transition-none [&>*]:!transition-none [&>*]:!opacity-[var(--chlorofil-drag-opacity,0.7)] !border-[hsl(var(--border)/var(--chlorofil-drag-opacity,0.7))] [&.bg-card]:!bg-[hsl(var(--card)/var(--chlorofil-drag-opacity,0.7))]";
/**
 * The layer of a cancelled drag's snap-back copy: a manual popover in the top layer, so no stage,
 * dock or tile clips it, without the popover's own box. Its inline style places and sizes it.
 */
export const dragReturnLayer =
  "pointer-events-none fixed z-[60] m-0 block overflow-visible border-0 bg-transparent p-0";
/**
 * The layer of a leaving tile's exit copy: beside the tiles it left, out of their flow. Its inline
 * style places and sizes it.
 */
export const cardExitLayer =
  "pointer-events-none absolute z-10 m-0 block overflow-visible border-0 bg-transparent p-0";
/** A group's heading in a menu or the quick switcher's list. */
export const menuGroupLabel =
  "px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";

/**
 * A menu popup's box: a manual popover in the top layer, placed by `menuAnchored` under its opener
 * or by inline coordinates at the pointer. Each shell adds the height limit.
 */
export const menuPopup = `inset-auto m-0 min-w-48 max-w-[min(20rem,calc(100vw-16px))] overflow-y-auto rounded-md border border-border bg-popover p-1 text-sm text-popover-foreground shadow-lg focus:outline-none ${scrollArea} ${menuMotion}`;

/**
 * A menu under its opener by CSS anchor positioning: end-aligned (it grows to the left) or
 * start-aligned, flipped near the viewport's edges. The opener carries the anchor name (overlays.ts
 * `anchorMenu`).
 */
export function menuAnchored(align: "start" | "end"): string {
  return `mt-1 ${align === "end" ? "[position-area:bottom_span-left]" : "[position-area:bottom_span-right]"} [position-try-fallbacks:flip-block,flip-inline]`;
}

/**
 * A submenu beside its item by CSS anchor positioning, flipped near the viewport's edges. The
 * negative margin takes the popup's padding and border back, so its first item is level with the
 * item, which carries the anchor name.
 */
export const menuSubmenu =
  "-mt-[5px] ml-1 [position-area:right_span-bottom] [position-try-fallbacks:flip-inline,flip-block]";

/**
 * The workspace menu's height: down to 8px above the viewport's bottom, at least 60vh; taller than
 * the room below, it flips above.
 */
export const menuFitBelow = "[max-height:max(60vh,calc(100%_-_12px))]";

/** A menu item row; at least 44px tall on coarse pointers (spec 05-shell §2.8). */
export const menuItem =
  "group flex min-h-8 w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left transition-colors focus:bg-accent focus:outline-none [@media(pointer:coarse)]:min-h-11";

/**
 * A menu item's colours: dimmed while disabled (`aria-disabled`, still focusable). The highlight is
 * focus alone; a pointer move focuses the item under it (overlays.ts `focusMenuItemAt`).
 */
export function menuItemTone(disabled: boolean): string {
  return disabled
    ? "cursor-not-allowed text-muted-foreground/60"
    : "text-popover-foreground focus:text-accent-foreground";
}

export const menuItemIcon = "shrink-0 text-muted-foreground";
export const menuItemLabel = "min-w-0 flex-1 truncate";

/** A menu item's key hint ("Ctrl K"), following the row's focus colour. */
export function menuItemHint(disabled: boolean): string {
  return `shrink-0 pl-4 text-xs text-muted-foreground ${disabled ? "" : "group-focus:text-accent-foreground"}`;
}

/** A checked or current item's check. */
export const menuItemCheck = "shrink-0 text-primary";

/** The chevron of an item that opens a submenu. */
export const menuItemChevron = "shrink-0 text-muted-foreground";

export const menuSeparator = "-mx-1 my-1 h-px bg-border";

/** A non-focusable line in a menu. */
export const menuNote = "flex items-center px-3 py-1.5 text-xs text-muted-foreground";

/** The save status line; the place sets the gap (`menuSyncStatus` in the workspace menu). */
export const syncStatusLine = "flex items-center text-xs text-muted-foreground";

export const menuSyncStatus = `${syncStatusLine} gap-2`;

/** The workspace menu popup's width limit: room for two columns from the `sm` breakpoint. */
export const workspaceMenuWidth = "sm:max-w-[min(36rem,calc(100vw-16px))]";

export const workspaceMenuGrid = "grid sm:grid-cols-2";

/** A workspace menu column after the first: a rule above it when stacked, beside it when not. */
export const workspaceMenuNextColumn =
  "mt-1 border-t border-border pt-1 sm:mt-0 sm:border-l sm:border-t-0 sm:pt-0";

/** The quick switcher's dialog; full width when narrow. */
export const switcherPanel = `m-0 mx-auto mt-[12vh] flex max-h-[76vh] w-[calc(100vw-32px)] max-w-[560px] flex-col overflow-hidden rounded-xl border border-border bg-popover p-0 text-popover-foreground shadow-2xl max-sm:mt-0 max-sm:max-h-[100dvh] max-sm:w-full max-sm:max-w-none max-sm:rounded-none ${dialogMotion}`;

/**
 * The dock's frame (spec 05-shell §1.4), and where it sits: beside the stage (≥ 1024px), over the
 * stage card's body (narrower), or in the bottom slot.
 */
export const dockFrame =
  "flex flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground";
export const dockPlacement = {
  beside: "relative shrink-0 shadow-sm",
  overlay: "absolute inset-y-2 right-2 z-40 shadow-lg",
  below: "relative w-full shrink-0 shadow-sm",
} as const;

export const dockTitleBar = stageBar(true);

/** The dock's scrolling body; see `stageBody`. */
export const dockBody = `flex min-h-0 flex-1 flex-col overflow-auto bg-chlorofil-desktop py-4 px-[max(0px,calc(1rem-var(--chlorofil-scrollbar,0px)))] [--chlorofil-scroll-pad:1rem] [scrollbar-gutter:stable_both-edges] ${scrollArea}`;
/** The body of a dock card's frame: its tabs run edge to edge under the title bar. */
export const dockTabsBody = "flex min-h-0 flex-1 flex-col overflow-hidden bg-card";
export const dockGrid = tileGrid;

/**
 * The navigation panel's frame (spec 05-shell §2.3): docked beside the stage, or an overlay from
 * the left edge. Docked in `classic` it recedes on `muted`, so the stage leads. Its width is
 * `PANEL_WIDTH_VAR`, which the shells set from `ui.panelWidth`; below `sm` the overlay keeps its
 * own.
 */
export function navPanelFrame(visible: boolean, docked: boolean, classic: boolean): string {
  const docks = classic
    ? "border-r border-border bg-muted/40"
    : "overflow-hidden rounded-lg border border-border bg-card shadow-sm";
  const place = docked
    ? `relative w-[var(--chlorofil-panel-width,288px)] shrink-0 ${docks}`
    : `fixed bottom-2 left-2 z-40 w-[var(--chlorofil-panel-width,288px)] max-w-[calc(100vw-48px)] overflow-hidden rounded-lg border border-border bg-popover shadow-md ${classic ? "top-14" : "top-2"} max-sm:inset-y-0 max-sm:left-0 max-sm:w-[min(320px,calc(100vw-48px))] max-sm:max-w-none max-sm:rounded-none max-sm:border-y-0 max-sm:border-l-0 ${panelMotion}`;
  return `flex-col text-card-foreground ${visible ? "flex" : ""} ${place}`;
}

export const PANEL_WIDTH_VAR = "--chlorofil-panel-width";

/** The nest target of a drag (spec 03-views §4). */
export const nestRing = "ring-2 ring-primary";

/** The ring of a drop on the trash, for a frame that is already positioned. */
export const dangerRing = "ring-2 ring-destructive transition-shadow";

/**
 * A row of the trash, archive and activity lists, wrapping at narrow widths (the dock's 280px)
 * without ever overflowing. `rowListText` may shrink below its basis, so the icon keeps its line.
 */
export const rowListItem =
  "flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-2 last:border-b-0 [@media(pointer:coarse)]:min-h-16";
export const rowListText = "min-w-0 flex-1 basis-40";
export const rowListActions = "flex min-w-0 max-w-full flex-wrap gap-2";

/** The ring of a drop on the trash. */
export const trashRing = `relative ${dangerRing}`;

/**
 * A card icon while the card is the trash's drop target. Important, and on its SVG too, so it beats
 * the icon's own colours.
 */
export const dangerIcon = "!text-destructive [&_svg]:!text-destructive";

/**
 * The nest and trash rings of a child icon cell or preview row: inset, as the tile's view clips its
 * overflow and an edge cell's outer ring would be cut.
 */
export const childNestRing = `ring-inset ${nestRing}`;
export const childDangerRing = `ring-inset ${dangerRing}`;

/** The trash's drop tint over a tile or body whose parent is `relative`. */
export const trashTint =
  "pointer-events-none absolute inset-0 z-10 rounded-[inherit] bg-destructive/10";

export const saveFailureBanner =
  "shrink-0 truncate bg-primary px-4 py-2 text-center text-sm font-medium text-primary-foreground";

export const sizeWarningBanner =
  "shrink-0 truncate border-b border-chlorofil-warning bg-chlorofil-warning/10 px-4 py-2 text-center text-sm font-medium text-foreground";

/** The strip under the bar while the page is held (spec 05-shell §1.5). */
export const pageHoldBanner =
  "shrink-0 truncate border-b border-border bg-accent px-4 py-2 text-center text-sm font-medium text-accent-foreground";

/**
 * The themed tooltip (spec 05-shell §6.4): a manual popover in the top layer, never hit by the
 * pointer.
 */
export const tooltipPopup =
  "pointer-events-none inset-auto m-0 max-w-xs whitespace-normal break-words rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md motion-safe:transition-opacity motion-safe:duration-enter motion-safe:ease-out [@starting-style]:opacity-0";

/**
 * A tooltip under its element by CSS anchor positioning (overlays.ts `anchorMenu`), flipped above
 * near the viewport's bottom.
 */
export const tooltipAnchored = "mt-1 [position-area:bottom] [position-try-fallbacks:flip-block]";

/** A menu item's second line (`ctx.pick` descriptions). */
export const menuItemDescription = "block truncate text-xs text-muted-foreground";

/**
 * The toast stack (spec 05-shell §5): a manual popover in the top layer without the popover's own
 * box; inside the open modal dialog while one is open (`joinModals`).
 */
export const toastStack =
  "pointer-events-none fixed inset-auto bottom-4 right-4 m-0 w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 overflow-visible border-0 bg-transparent p-0 [&:popover-open]:flex";

/** One toast; its level marks the left edge. */
export const toast = `pointer-events-auto flex items-start gap-2 rounded-md border border-l-4 border-border bg-popover py-2 pl-3 pr-2 text-sm text-popover-foreground shadow-lg ${toastEnter}`;

export const toastLevel = {
  info: "border-l-chlorofil-info",
  success: "border-l-chlorofil-success",
  warning: "border-l-chlorofil-warning",
  error: "border-l-destructive",
} as const;

/** A toast's action button, dimmed while its tool refuses. */
export const toastAction = `shrink-0 rounded-sm px-2 py-0.5 font-medium text-primary ${hoverSurface} ${focusRing} aria-disabled:cursor-not-allowed aria-disabled:text-muted-foreground/50 aria-disabled:hover:bg-transparent`;

/** A dialog panel of the shells' own sheets (History, the inbox): a scrolling column. */
export const sheetPanel = `flex max-h-[80vh] w-full max-w-lg flex-col gap-4 overflow-hidden rounded-xl bg-popover p-6 text-popover-foreground shadow-2xl ${dialogMotion}`;

/**
 * A chord in the shortcut list: in the UI font, as a monospace stack falls back for the arrow
 * glyphs and draws them small.
 */
export const keyCap =
  "shrink-0 whitespace-nowrap rounded border border-input bg-muted px-1.5 py-0.5 font-sans text-xs font-medium tabular-nums text-foreground";

/**
 * The document root's control scheme: `color-scheme` follows the `dark` class on the element itself
 * (`<html>`, or a Web Components shell frame), so native popups, pickers and scrollbars draw in the
 * theme. Both properties inherit.
 */
export const controlScheme = "[color-scheme:light] [&.dark]:[color-scheme:dark] accent-primary";

/**
 * On the theme root for the one frame a theme change takes: no transitions inside it, so colours
 * switch at once.
 */
export const quietThemeChange = "[&_*]:!transition-none";

/** The box every text-like control shares. */
const fieldBox = `rounded-sm border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground focus:border-ring disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive ${focusRing}`;

/**
 * A text-like input. Every control class is complete without `@tailwindcss/forms`: its `form-*`
 * class only refines when the preset loads it, and these utilities win over it.
 */
export const fieldInput = `form-input ${fieldBox} px-2 py-1.5`;

/** A multi-line text field; the view sets its height and resize behaviour. */
export const fieldTextarea = `form-textarea ${fieldBox} px-2 py-1.5`;

/**
 * A single-choice `<select>`: the native arrow is replaced by a caret drawn with two gradients (no
 * image, so it follows the token).
 */
export const fieldSelect = `form-select ${fieldBox} appearance-none py-1.5 pl-2 pr-7 [background-image:linear-gradient(45deg,transparent_50%,hsl(var(--muted-foreground))_50%),linear-gradient(135deg,hsl(var(--muted-foreground))_50%,transparent_50%)] [background-position:calc(100%_-_13px)_55%,calc(100%_-_8px)_55%] [background-repeat:no-repeat] [background-size:5px_5px,5px_5px]`;

const checkBox =
  "size-4 shrink-0 cursor-pointer accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";

/**
 * A checkbox: the browser's own control tinted by `accent-color`, which picks a contrasting check
 * for any theme's primary; the forms plugin's drawn mark would bake one colour.
 */
export const fieldCheckbox = `rounded ${checkBox}`;

export const fieldRadio = `rounded-full ${checkBox}`;

/** The bell's unread count, over the icon's top right corner. */
export const bellCount =
  "pointer-events-none absolute -right-1 -top-1 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 tabular-nums text-primary-foreground";

/** One notification in the inbox; unread ones carry `unreadMark`. */
export const inboxItem = "flex items-start gap-3 rounded-md border border-border px-3 py-2 text-sm";
export const unreadMark = "mt-1.5 size-2 shrink-0 rounded-full bg-primary";
export const readMark = "mt-1.5 size-2 shrink-0";

/**
 * A resize handle's grip (three dots, on whole pixels) and the line along the border edge on hover.
 * Both are invisible at rest and show on hover or keyboard focus (spec 05-shell §2.3, DS: the
 * strip is transparent until then), so the dots are not taken for a row's `⋮`. Focus fills the
 * strip, so the dots take `primary-foreground`.
 */
const resizeGripBase =
  "before:opacity-0 hover:before:opacity-100 focus-visible:before:opacity-100 before:absolute before:top-[calc(round(down,50%,1px)-2px)] before:size-[3px] before:rounded-full before:bg-muted-foreground before:shadow-[0_-5px_0_hsl(var(--muted-foreground)),0_5px_0_hsl(var(--muted-foreground))] before:content-[''] hover:before:bg-primary hover:before:shadow-[0_-5px_0_hsl(var(--primary)),0_5px_0_hsl(var(--primary))] focus-visible:before:bg-primary-foreground focus-visible:before:shadow-[0_-5px_0_hsl(var(--primary-foreground)),0_5px_0_hsl(var(--primary-foreground))] after:absolute after:inset-y-0 after:w-px after:content-[''] hover:after:bg-primary";

/** The dock's resize handle: a strip on the frame's left edge, wider under a coarse pointer. */
export const dockResizeHandle = `absolute inset-y-0 left-0 z-10 w-2 cursor-col-resize touch-none focus-visible:bg-primary focus-visible:outline-none [@media(pointer:coarse)]:w-3 ${resizeGripBase} before:left-[2px] after:left-0`;

/** `resizeGripBase` turned a quarter, for a horizontal edge. */
const resizeGripRow =
  "before:opacity-0 hover:before:opacity-100 focus-visible:before:opacity-100 before:absolute before:left-[calc(round(down,50%,1px)-2px)] before:size-[3px] before:rounded-full before:bg-muted-foreground before:shadow-[-5px_0_0_hsl(var(--muted-foreground)),5px_0_0_hsl(var(--muted-foreground))] before:content-[''] hover:before:bg-primary hover:before:shadow-[-5px_0_0_hsl(var(--primary)),5px_0_0_hsl(var(--primary))] focus-visible:before:bg-primary-foreground focus-visible:before:shadow-[-5px_0_0_hsl(var(--primary-foreground)),5px_0_0_hsl(var(--primary-foreground))] after:absolute after:inset-x-0 after:h-px after:content-[''] hover:after:bg-primary";

/** The bottom dock's resize handle, on the frame's top edge. */
export const dockResizeHandleTop = `absolute inset-x-0 top-0 z-10 h-2 cursor-row-resize touch-none focus-visible:bg-primary focus-visible:outline-none [@media(pointer:coarse)]:h-3 ${resizeGripRow} before:top-[2px] after:top-0`;

/**
 * The navigation panel's resize handle, on its right edge; none under a coarse pointer or below
 * `sm` (the sheet).
 */
export const panelResizeHandle = `absolute inset-y-0 right-0 z-10 w-2 cursor-col-resize touch-none focus-visible:bg-primary focus-visible:outline-none max-sm:hidden [@media(pointer:coarse)]:hidden ${resizeGripBase} before:right-[2px] after:right-0`;

/**
 * A canvas (spec 05-shell §1.7): `--chlorofil-canvas-cols` × `--chlorofil-canvas-rows` fixed
 * tracks, scrolling sideways (the stage scrolls down); padded so the move handles on the top row
 * show.
 */
export const canvasFrame =
  "grid w-full overflow-x-auto py-2 grid-cols-[repeat(var(--chlorofil-canvas-cols,4),var(--chlorofil-tile-column,288px))] grid-rows-[repeat(var(--chlorofil-canvas-rows,4),var(--chlorofil-tile-row,148px))] auto-rows-[var(--chlorofil-tile-row,148px)] gap-[var(--chlorofil-tile-gap,24px)] [--chlorofil-tile-width:100%]";
/**
 * A canvas tile's frame, placed and stacked by the `--chlorofil-canvas-*` properties; above every
 * other tile while it is moved (`data-moving`).
 */
export const canvasItem =
  "group/canvas relative min-w-0 [grid-column:var(--chlorofil-canvas-col,1)/span_var(--chlorofil-tile-cols,1)] [grid-row:var(--chlorofil-canvas-row,1)/span_var(--chlorofil-tile-rows,2)] z-[var(--chlorofil-canvas-z,0)] data-[moving=true]:z-[999] data-[moving=true]:opacity-90";
/**
 * A canvas tile's move handle: a grip pill centred on the frame's top edge. Shown while the tile is
 * hovered or holds focus or a move runs, and always under a coarse pointer.
 */
export const canvasMoveHandle = `absolute left-1/2 top-0 z-10 h-3 w-10 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none rounded-full border border-border bg-card bg-[radial-gradient(hsl(var(--muted-foreground))_1px,transparent_1.5px)] [background-size:5px_5px] [background-position:center] shadow-sm opacity-0 transition-opacity hover:border-primary group-hover/canvas:opacity-100 group-focus-within/canvas:opacity-100 data-[moving=true]:opacity-100 [@media(pointer:coarse)]:opacity-100 ${focusRing}`;

/**
 * A tile's resize handle (spec 05-shell §1.6): a 20px box in the bottom-right corner, its dots a
 * triangle. Shown while the tile is hovered or holds focus, or while a drag runs (`data-resizing`);
 * none under a coarse pointer.
 */
export const tileResizeHandle =
  "absolute bottom-0 right-0 z-10 size-5 cursor-nwse-resize touch-none rounded-tl-md opacity-0 transition-opacity group-hover/tile:opacity-100 group-focus-within/tile:opacity-100 data-[resizing=true]:opacity-100 focus-visible:bg-primary focus-visible:outline-none [@media(pointer:coarse)]:hidden before:absolute before:bottom-1 before:right-1 before:size-[3px] before:rounded-full before:bg-muted-foreground before:shadow-[-5px_0_0_hsl(var(--muted-foreground)),0_-5px_0_hsl(var(--muted-foreground)),-10px_0_0_hsl(var(--muted-foreground)),-5px_-5px_0_hsl(var(--muted-foreground)),0_-10px_0_hsl(var(--muted-foreground))] before:content-[''] hover:before:bg-primary hover:before:shadow-[-5px_0_0_hsl(var(--primary)),0_-5px_0_hsl(var(--primary)),-10px_0_0_hsl(var(--primary)),-5px_-5px_0_hsl(var(--primary)),0_-10px_0_hsl(var(--primary))] focus-visible:before:bg-primary-foreground focus-visible:before:shadow-[-5px_0_0_hsl(var(--primary-foreground)),0_-5px_0_hsl(var(--primary-foreground)),-10px_0_0_hsl(var(--primary-foreground)),-5px_-5px_0_hsl(var(--primary-foreground)),0_-10px_0_hsl(var(--primary-foreground))]";
/**
 * The outline of a tile resize's snapped span: a manual popover in the top layer, so nothing clips
 * it and the grid does not shift, without the popover's own box. Its inline style places it on the
 * tile.
 */
export const tileResizeOutline =
  "pointer-events-none fixed inset-auto z-[60] m-0 block overflow-visible rounded-lg border-2 border-dashed border-primary bg-primary/5 p-0 motion-safe:transition-[width,height] motion-safe:duration-enter motion-safe:ease-out";
/** The outline's span label ("2×1"). */
export const tileResizeLabel =
  "absolute bottom-2 right-2 rounded-sm bg-primary px-1.5 py-0.5 text-xs font-medium tabular-nums text-primary-foreground shadow-sm";

/** A text button. */
export const buttonBase = `rounded-sm px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

/** The text button variants; `secondary` is the default. */
export const buttonVariant = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90",
  secondary: `border border-border text-foreground ${hoverSurface}`,
  destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
  ghost: hoverSurface,
} as const;

/** One row of the Manage workspaces dialog. */
export const workspaceRow =
  "flex items-center justify-between gap-3 rounded-lg border border-border p-3";

/** A workspace row's name, which opens it. */
export const workspaceRowName =
  "min-w-0 truncate text-left font-medium text-foreground hover:underline";

export const workspaceActiveBadge =
  "shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary";

/** Manage workspaces' tablist: Workspaces and Members. */
export const dialogTabList = "mt-4 flex gap-1 border-b border-border";

/** One tab of `dialogTabList`; `dialogTabActive` on the selected one. */
export const dialogTab = `-mb-px rounded-t-md border border-transparent px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground ${focusRing}`;
export const dialogTabActive = "border-border border-b-card bg-card text-foreground";

/** The tenant picker in Manage workspaces and in the empty tenant. */
export const tenantPickerSelect = `${fieldSelect} min-w-40`;

/** The New workspace form's root type select. */
export const rootTypeSelect = `${fieldSelect} w-32 shrink-0`;

/** A member row's role select and the invite form's. */
export const memberRoleSelect = `${fieldSelect} w-28 shrink-0`;

export const memberEmail = "min-w-0 truncate text-xs text-muted-foreground";

/** The Members tab's inline refusal. */
export const memberError =
  "rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive";

export const workspaceRowRename = "h-8 px-2 text-xs";

/** A workspace row's Delete icon button; the important padding beats `buttonBase`'s. */
export const workspaceRowDelete =
  "inline-flex h-8 w-8 items-center justify-center !p-0 text-muted-foreground hover:text-destructive aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground";

/** A summary `badge` (spec 05-shell §4.11), tinted by its tone. */
export const summaryBadge =
  "inline-flex h-4 min-w-[1rem] shrink-0 select-none items-center justify-center rounded-full px-1 text-[10px] font-semibold leading-none tabular-nums";
export const summaryBadgeTone = {
  neutral: "bg-muted text-foreground",
  info: "bg-primary text-primary-foreground",
  success: "bg-chlorofil-success text-background",
  warning: "bg-chlorofil-warning text-background",
  danger: "bg-destructive text-destructive-foreground",
} as const;

/**
 * A layout's frame and a group heading. The bottom padding (`--chlorofil-scroll-pad`, the
 * scroller's own) is cancelled by an equal negative margin: the view boxes around it shrink to the
 * scroller (`min-h-0`), so a long layout overflows them and the scroller's bottom padding is not
 * part of the scroll range. This way the last row still ends that far above the bottom, and a
 * layout that fits takes no extra height.
 */
export const layoutFrame =
  "flex flex-col gap-3 pb-[var(--chlorofil-scroll-pad,0px)] mb-[calc(-1*var(--chlorofil-scroll-pad,0px))]";
/** In place of a layout's tiles while every card in it is docked and gets no placeholder. */
export const allDockedNote = "py-8 text-center text-sm text-muted-foreground";
export const layoutGroupHeading =
  "text-xs font-semibold uppercase tracking-wide text-muted-foreground";

/**
 * A `list` row or a leaf row; its selected tint is opaque, as it sits on the desktop background.
 */
export function layoutRow(selected: boolean): string {
  return `flex min-w-0 items-start gap-3 px-3 py-2 text-sm text-card-foreground transition-colors ${focusRing} focus-visible:ring-inset ${selected ? selectedTintOpaque : "bg-card hover:bg-accent"}`;
}
export const layoutRows =
  "flex flex-col divide-y divide-border/60 overflow-hidden rounded-md border border-border";

export const layoutRowTitle = `min-w-0 truncate rounded-sm text-left font-medium hover:underline ${focusRing}`;

export function layoutTableRow(selected: boolean): string {
  return `transition-colors ${focusRing} ${selected ? selectedTintOpaque : "bg-card hover:bg-accent"}`;
}

export const layoutTable =
  "w-full border-collapse overflow-hidden rounded-md border border-border bg-card text-sm";
export const layoutTh =
  "border-b border-border bg-muted/50 px-3 py-2 text-left text-xs font-semibold text-muted-foreground";
export const layoutTd = "border-b border-border px-3 py-1.5 align-middle";

/**
 * The `board` layout. A lane is 314px: a 288px tile, and its 12px padding and 1px border on each
 * side.
 */
export const boardLanes = "flex min-h-0 items-start gap-4 overflow-x-auto pb-2";
export const boardLaneCount = "text-xs font-normal tabular-nums text-muted-foreground";
export const boardLane = `flex w-[314px] shrink-0 flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3 data-[drop=true]:ring-2 data-[drop=true]:ring-ring data-[drop=true]:bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_10%)]`;

/** The `calendar` layout: a day is a drop target; `calendarDate(true)` is today's. */
export const calendarGrid =
  "grid grid-cols-7 overflow-hidden rounded-md border border-border bg-border gap-px";
export const calendarWeekday =
  "bg-muted px-1.5 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground";
export const calendarDay = `flex min-h-24 flex-col gap-1 bg-card p-1.5 text-xs data-[out=true]:bg-muted/40 data-[out=true]:text-muted-foreground data-[drop=true]:ring-2 data-[drop=true]:ring-inset data-[drop=true]:ring-ring data-[drop=true]:bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_10%)]`;
export function calendarDate(today: boolean): string {
  return today
    ? "inline-flex size-5 shrink-0 items-center justify-center self-start rounded-full bg-primary text-[11px] font-semibold tabular-nums text-primary-foreground"
    : "inline-flex h-5 shrink-0 items-center self-start text-[11px] font-medium tabular-nums";
}
export const calendarItem = `flex min-w-0 items-center gap-1 rounded-sm border border-border bg-background px-1 py-0.5 text-left text-xs transition-colors hover:bg-accent hover:text-accent-foreground ${focusRingOffset.card} data-[selected=true]:border-ring ${selectedItemTint}`;
export const calendarMore = "px-1 text-[11px] font-medium text-muted-foreground";

/** The `timeline` layout: a row's track and its bar. */
export const timelineTrack = "relative h-7 flex-1 rounded-sm bg-muted/40";
export const timelineBar = `absolute inset-y-0.5 flex min-w-0 items-center overflow-hidden rounded-sm bg-primary/80 px-2 text-left text-xs text-primary-foreground transition-colors hover:bg-primary/90 ${focusRing} ${selectedItemRing} data-[selected=true]:ring-offset-1 data-[selected=true]:ring-offset-card`;

/**
 * The bulk bar (spec 03-views §3.3), floating over the layout, so its arrival does not move the
 * items under the pointer.
 */
export const bulkBar =
  "fixed inset-x-0 bottom-6 z-30 mx-auto flex w-fit max-w-[calc(100%-2rem)] flex-wrap items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm shadow-lg";
export const bulkButton = `inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-1 text-xs font-medium ${hoverSurface} ${focusRing} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`;

/** An inline tile of a reference token (spec 03-views §1.6). */
export const inlineTile = `inline-flex max-w-full items-center gap-1 rounded-sm border border-border bg-muted px-1.5 py-0.5 align-baseline text-xs font-medium text-foreground hover:bg-accent ${focusRing}`;
export const inlineTileState =
  "inline-flex items-center gap-1 rounded-sm border border-dashed border-border px-1.5 py-0.5 align-baseline text-xs text-muted-foreground";

/**
 * The `tabs` layout (spec 03-views §3.1); `tabMeasureRow` is the hidden row its overflow is
 * measured on.
 */
export const tabListStrip =
  "relative flex shrink-0 items-end gap-1 overflow-hidden border-b border-border/60 bg-muted/40 px-2 pt-1.5";
export const tabItem = `group relative -mb-px inline-flex h-8 max-w-56 shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-t-md border border-transparent px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground ${focusRing}`;
export const tabItemActive = "border-border/60 border-b-card bg-card text-foreground hover:bg-card";
export const tabCloseButton =
  "-mr-1 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 group-aria-selected:opacity-100";
export const tabMoreButton = `${iconButton} ${iconButtonPad.xs} mb-1 shrink-0 px-1.5 text-xs font-medium tabular-nums`;
export const tabMeasureRow =
  "pointer-events-none invisible absolute left-0 top-0 flex gap-1 whitespace-nowrap";
/** The `tabs` layout's host in a container's full view and its frame: they fill the view. */
export const TABS_LAYOUT_HOST = "flex min-h-0 flex-1 flex-col";
export const tabsLayoutFrame = "min-h-0 flex-1";
/** The `tabs` layout as a card: the tile's frame, with the strip as its header. */
export const tabsCard =
  "flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm";
export const tabPanel = "flex min-h-0 flex-1 flex-col overflow-auto bg-card p-3";
