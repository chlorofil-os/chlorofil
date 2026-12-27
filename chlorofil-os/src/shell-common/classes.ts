/**
 * Utility-class sets shared across components and all shells (spec 05-shell §9): TS constants,
 * never CSS. The React shell and the Web Components shell draw the same tile, badge, tree row, icon
 * button, card icon, breadcrumb and stage frame from these (plan decision 99).
 */
import type { ShellLayout, ThumbnailSize, TilePacking, TileShape } from "@/core";

/** Keyboard focus ring on interactive elements (spec 05-shell §6.3, DS §2.1): 2px `ring` token. */
export const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The focus ring outside a framed surface (DS §2.1): tiles, icon buttons and calendar items, where
 * a ring on the border would merge with it and the neighbours' hover fill; 2px `ring` 2px off the
 * edge, the gap in the surface it sits on (`desktop` for tiles, `card` inside a tile or a
 * layout). Rows keep the inset `focusRing`.
 */
export const focusRingOffset = {
  desktop: `${focusRing} focus-visible:ring-offset-2 focus-visible:ring-offset-chlorofil-desktop`,
  card: `${focusRing} focus-visible:ring-offset-2 focus-visible:ring-offset-card`,
} as const;

/** Thin, theme-aware scrollbar on scroll containers (standard properties; Safari ignores them). */
export const scrollArea = "[scrollbar-width:thin] [scrollbar-color:hsl(var(--input))_transparent]";

/**
 * A sheet's scrolling list (card History, the inbox): thin scrollbar with a stable gutter
 * and room before the key caps, end padding, no scroll chaining; focusable, so arrows and Page
 * Up / Down scroll it.
 */
export const sheetScroll = `min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-sm pb-1 pr-2 [scrollbar-gutter:stable] ${focusRing} ${scrollArea}`;

/** Hover surface of rows and buttons (shadcn `accent`, not the brand colour). */
export const hoverSurface = "hover:bg-accent hover:text-accent-foreground";

/**
 * The selected and current tint (decision 183, DS §1.1): `primary` at 10%, distinct from the
 * `accent` hover. `selectedTintOpaque` is the same tint mixed into `card`, opaque, for a surface
 * that would otherwise let the desktop background through; it deepens to 15% on hover, as the
 * tree's selected row.
 */
export const selectedTint = "bg-primary/10";
export const selectedTintOpaque =
  "bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_10%)] hover:bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_15%)]";

/**
 * Entry and exit motion of overlays (decision 184, DS §1.7): the element enters from its
 * `@starting-style` values (here and in each set below) and leaves towards the same values while it
 * carries `data-closing` (shell-common/overlays.ts); 150ms times the motion scale (decision 207),
 * only with motion allowed, so under `prefers-reduced-motion` or the scale 0 it shows and goes at
 * once.
 */
const overlayMotion =
  "motion-safe:transition-[opacity,transform] motion-safe:duration-enter motion-safe:ease-out [@starting-style]:opacity-0 data-[closing]:opacity-0";

/** A menu fades in from 95% scale and out to it. */
export const menuMotion = `${overlayMotion} [@starting-style]:scale-95 data-[closing]:scale-95`;

/** A dialog panel (and the quick switcher) fades in from 4px low and out to it. */
export const dialogMotion = `${overlayMotion} [@starting-style]:translate-y-1 data-[closing]:translate-y-1`;

/**
 * A native dialog's `::backdrop` (decision 184): `black` at 50%, fading in and, on the dialog's
 * exit copy, out.
 */
export const dialogBackdrop =
  "backdrop:bg-black/50 backdrop:motion-safe:transition-opacity backdrop:motion-safe:duration-enter [@starting-style]:backdrop:opacity-0 data-[closing]:backdrop:opacity-0";

/**
 * A modal dialog (decision 184): a native `<dialog>` opened with `showModal()` in the top layer,
 * its backdrop and motion; `dialogPlacement` places it: `center`, or `top` anchored at 12vh, 560px
 * wide, full width at the top edge below 640px (spec 05-shell §2.7, §2.8).
 */
export const dialogPanel = `bg-popover text-popover-foreground shadow-2xl focus:outline-none ${dialogBackdrop} ${dialogMotion}`;
export const dialogPlacement = {
  center: "m-auto w-full max-w-md rounded-xl p-6",
  top: "mx-auto mb-auto mt-[12vh] flex max-h-[76vh] w-full max-w-[560px] flex-col overflow-hidden rounded-xl p-0 max-sm:m-0 max-sm:max-h-[100dvh] max-sm:max-w-none max-sm:rounded-none",
} as const;

/** A toast enters fading in, 8px low. */
export const toastEnter = `motion-safe:transition-[opacity,transform] motion-safe:duration-enter motion-safe:ease-out [@starting-style]:opacity-0 [@starting-style]:translate-y-2`;

/** The overlay navigation panel fades in from 8px to the left and out to it. */
export const panelMotion = `${overlayMotion} [@starting-style]:-translate-x-2 data-[closing]:-translate-x-2`;

/** The tile or icon cell left in place while its card is dragged (decision 191), default 30%. */
export const dragSourceFade = "opacity-[var(--chlorofil-drag-source-opacity,0.3)]";
/** `dragSourceFade` while the element carries `data-dragging="true"`. */
export const dragSourceFaded =
  "data-[dragging=true]:opacity-[var(--chlorofil-drag-source-opacity,0.3)]";
/**
 * A layout item in the multi-selection (`data-selected="true"`, spec 03-views §3.3, decision 201):
 * the `ring` outline, and `selectedItemTint` the opaque selected tint (decision 183) on a surface
 * item.
 */
export const selectedItemRing = "data-[selected=true]:ring-2 data-[selected=true]:ring-ring";
export const selectedItemTint =
  "data-[selected=true]:bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_10%)]";

/**
 * Thumbnail frame (spec 02-card-types §1, DS §2.4.2): fixed per span (`tileFrame`), so off-screen
 * tiles skip style, layout and paint until scrolled near (spec 05-shell §10). An inline-size
 * container, so its icon grid takes columns by the tile's width (`cardIconGrid`). Selected
 * (`data-selected`) it takes the ring and the selected tint (decision 201).
 */
export const tile = `group/tile relative flex shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm transition-shadow hover:shadow-md [container-type:inline-size] [content-visibility:auto] ${dragSourceFaded} ${focusRingOffset.desktop} ${selectedItemRing} ${selectedItemTint}`;

/**
 * A tile's box from its span (decision 212): `--chlorofil-tile-cols` × `--chlorofil-tile-rows`
 * (default 1×2) tracks of the grid geometry, width c·column + (c−1)·gap and height r·row +
 * (r−1)·gap (288×320 by default), its `contain-intrinsic-size` the same so `content-visibility:
 * auto` keeps the off-screen box; `--chlorofil-tile-width` (every tile grid sets 100%, decision
 * 218) fills its grid area instead, the stretched columns' width. `tileGridItem` places it over
 * that many columns and rows of its grid.
 */
export const tileFrame =
  "w-[var(--chlorofil-tile-width,calc(var(--chlorofil-tile-cols,1)*var(--chlorofil-tile-column,288px)_+_(var(--chlorofil-tile-cols,1)_-_1)*var(--chlorofil-tile-gap,24px)))] h-[calc(var(--chlorofil-tile-rows,2)*var(--chlorofil-tile-row,148px)_+_(var(--chlorofil-tile-rows,2)_-_1)*var(--chlorofil-tile-gap,24px))] [contain-intrinsic-size:calc(var(--chlorofil-tile-cols,1)*var(--chlorofil-tile-column,288px)_+_(var(--chlorofil-tile-cols,1)_-_1)*var(--chlorofil-tile-gap,24px))_calc(var(--chlorofil-tile-rows,2)*var(--chlorofil-tile-row,148px)_+_(var(--chlorofil-tile-rows,2)_-_1)*var(--chlorofil-tile-gap,24px))]";
/** What every shape but `rect` adds to a tile frame (`tileShapeFrame`). */
const shapedTile =
  "pointer-events-none isolate !border-transparent !bg-transparent ![--tw-shadow:0_0_#0000] hover:![--tw-shadow:0_0_#0000] focus-visible:![--tw-ring-shadow:0_0_#0000] focus-visible:![--tw-ring-offset-shadow:0_0_#0000] [&>*]:pointer-events-auto before:pointer-events-auto before:absolute before:inset-[3px] before:-z-10 before:bg-card before:content-[''] data-[selected=true]:before:bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_10%)] after:pointer-events-none after:absolute after:inset-0 after:-z-20 after:hidden after:content-[''] focus-visible:after:block";
/**
 * A shaped tile's frame (decisions 257–258, spec 05-shell §1.6.1, DS §2.4.2), added to `tile` by
 * its shape (`data-tile-shape`): the frame keeps the grid box and loses its own surface; its
 * `::before` draws the shape 3px in (`circle` an ellipse, `pill` round ends, both bordered;
 * `hexagon` a flat-top polygon by `clip-path`, a drop shadow for a border), its `::after` the focus
 * ring along the shape; the frame takes no pointer events (its surface and content do), so the hit
 * area is the shape; its padding insets bar and body to the shape's safe box (core
 * `tileSafeInsets`). `rect` adds nothing.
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
 * Text clamped to the lines a thumbnail's tile has room for (decision 215):
 * `--chlorofil-tile-lines` (`tileLinesStyleOf`, from `ctx.tile.height`), then an ellipsis.
 */
export const tileLineClamp = "line-clamp-[var(--chlorofil-tile-lines)]";

/**
 * The tile's body box by its size class (`tileSizeClass`): a one-row tile has room for one summary
 * line.
 */
export const tileBody: Readonly<Record<ThumbnailSize, string>> = {
  compact: "flex min-h-0 flex-1 flex-col overflow-hidden text-sm px-4 py-1.5",
  regular: "flex min-h-0 flex-1 flex-col overflow-hidden text-sm p-4",
  wide: "flex min-h-0 flex-1 flex-col overflow-hidden text-sm p-4",
};

/**
 * The tile's one bar (decision 181, DS §2.4.2): icon, number, title, rollup count, toolbar; no
 * footer. `tileNumber` is the subtle number (sans, tabular figures), `tileTitle` the title's box
 * (it takes the room left and truncates), `tileCount` the rollup count (live children): at the
 * bar's right end, under the on-demand toolbar's room, so at rest it sits at the right edge and
 * the shown toolbar covers it; in the bar's flow before the toolbar without hover (touch).
 */
export const tileHeader =
  "relative flex shrink-0 items-center gap-2 border-b border-border/60 bg-card px-3 py-2";
export const tileNumber =
  "shrink-0 select-none whitespace-nowrap font-sans text-[11px] font-medium leading-none tabular-nums text-muted-foreground";
export const tileTitle = "min-w-0 flex-1";
export const tileCount =
  "absolute right-3 top-1/2 -translate-y-1/2 select-none whitespace-nowrap text-[11px] font-medium leading-none tabular-nums text-muted-foreground [@media(hover:none)]:static [@media(hover:none)]:shrink-0 [@media(hover:none)]:translate-y-0";

/** The docked card's placeholder tile (spec 05-shell §1.4): its title in the bar, not editable. */
export const dockedTileTitle = "min-w-0 flex-1 truncate text-sm text-foreground";

/**
 * A card's toolbar group (spec 05-shell §4.1). On a tile (`compact`, decision 181) it shows on
 * demand: transparent at rest (the rollup count under it shows), opaque on the bar's own surface
 * while the tile is hovered, holds keyboard focus or has a menu open (`aria-expanded`), and always
 * without hover or with a coarse pointer (touch, also on browsers that report hover for a touch
 * screen; decision 294); opacity only, so its buttons stay in the tab order and the accessibility
 * tree.
 */
export function cardToolbar(compact: boolean): string {
  return compact
    ? "relative ml-auto flex shrink-0 items-center gap-0 bg-inherit opacity-0 motion-safe:transition-opacity group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100 [@media(pointer:coarse)]:opacity-100"
    : "ml-auto flex shrink-0 items-center gap-0.5";
}

/**
 * A display number (never shrinks: it must always read in full; DS §1.3): the UI sans with tabular
 * figures, so "1.10" and "1.11" line up. `default` is the full title bar's subtle chip before the
 * title (no border; `foreground` on `muted`, as `muted-foreground` would fall under 4.5:1),
 * `subtle` bare text.
 */
export const badge =
  "shrink-0 select-none whitespace-nowrap font-sans text-[11px] font-medium leading-none tabular-nums";
export const badgeTone = {
  default: "rounded-md bg-muted px-1.5 py-1 text-foreground",
  subtle: "text-muted-foreground",
} as const;

/**
 * Icon button (spec 05-shell §4.1): muted, accent on hover, dimmed while disabled
 * (`aria-disabled`).
 */
export const iconButton = `rounded-sm text-muted-foreground transition-colors ${hoverSurface} ${focusRing} aria-disabled:cursor-not-allowed aria-disabled:bg-transparent aria-disabled:text-muted-foreground/50 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground/50`;
/** `xs` (24px) is the thumbnail-header toolbar only: 288px tiles cannot fit 28px buttons. */
export const iconButtonPad = { xs: "p-1", sm: "p-1.5", md: "p-2" } as const;

/**
 * A navigation-panel tree row (spec 05-shell §2.3): dimmed text at rest (`foreground` at 65%, the
 * panel recedes; `muted-foreground` on the panel's tint falls under 4.5:1 in light), `accent` on
 * hover, the `selectedTint` while it is the focused card or (`selected`) in the multi-selection,
 * which adds an inset ring; a tinted row deepens to `primary` at 15% on hover.
 */
export function treeRow(current: boolean, selected = false): string {
  const tone = current
    ? `${selectedTint} text-primary hover:bg-primary/15`
    : selected
      ? `${selectedTint} text-foreground hover:bg-primary/15`
      : `text-foreground/65 ${hoverSurface}`;
  return `group flex h-8 w-full cursor-pointer select-none items-center gap-1.5 rounded-sm pr-1 text-left text-sm transition-colors [@media(pointer:coarse)]:h-11 ${focusRing} focus-visible:ring-inset ${tone} ${selected ? "ring-1 ring-inset ring-ring" : ""}`;
}

/** The navigation-panel tree (`role="tree"`): rows 2px apart, so adjacent tints stay separate. */
export const treeList = "flex flex-col gap-0.5 py-0.5";

/**
 * A navigation-panel section heading (Pinned, Recent, Cards; spec 05-shell §2.3): dimmed as the
 * rows (`foreground` at 65%, for 4.5:1 on the panel's tint), `foreground` on hover.
 */
export const navSectionHeading =
  "flex w-full items-center gap-1 rounded-sm px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-foreground/65 transition-colors hover:text-foreground";

/**
 * A tree row's two small controls, one 24px square with a 14px icon (`TREE_CONTROL_ICON`): the
 * expand chevron (and its placeholder on rows without one) and the row menu `⋮`, shown on row
 * hover and never under `(hover: none)` (the long press opens the menu there).
 */
export const treeChevron =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-card hover:text-card-foreground";
export const treeChevronSpace = "w-6 shrink-0";
export const treeRowMenu = `invisible ${treeChevron} group-hover:visible [@media(hover:none)]:hidden`;
export const TREE_CONTROL_ICON = 14;

/**
 * A child icon in a thumbnail (spec 02-card-types §1 "Icon", DS §2.4.1, decision 181): the 80px
 * cell (three fill a 288px tile's body), its Open button, the borderless icon box and the caption
 * under it: the title only, wrapped at word boundaries only (no hyphenation, so no hyphen lands
 * before the ellipsis), two lines (`cardIconClamp`) then an ellipsis; the grid of cells, as many
 * columns as `--chlorofil-icon-cols` says (the tile's fit from `ctx.tile`, `iconGridFit`; unset:
 * three, six in a tile at least 36rem wide, container query), and its "+N more" cell.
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
 * The `icons` layout (spec 03-views §3.1, decision 209, DS §3.12): every item an 80px icon cell
 * (`cardIconCell`) in auto-fill columns across the stage's width, no cap; a selected cell
 * (`data-selected`, decision 201) takes the ring and the selected tint. On the stage's own
 * background the icon box (`data-icon-box`) takes the `card` surface, a border and a light shadow,
 * as `muted` there would match the page in the light theme.
 */
export const layoutIconGrid =
  "grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] content-start justify-items-center gap-x-2 gap-y-4 [&_[data-icon-box]]:border [&_[data-icon-box]]:border-border [&_[data-icon-box]]:bg-card [&_[data-icon-box]]:shadow-sm";
export const layoutIconSelected = `${selectedItemRing} ${selectedItemTint}`;
export const cardIconMore =
  "flex w-20 items-center justify-center text-center text-xs text-muted-foreground";

/**
 * A thumbnail's `list` preview of its children (decision 189, DS §2.4.2): 28px rows 2px apart,
 * each the Open button with the type icon (16), the title on one truncated line, the summary badge
 * and the Open mark; the hover surface `accent`; a "+N more" line last.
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
 * A thumbnail's `table` preview (decision 189): a fixed table with a header row (Title, Type,
 * Changed) and 28px rows 2px apart, tinted `accent` on hover; the title cell holds the Open button,
 * whose overlay makes the whole row its target and carries the focus ring.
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
 * The breadcrumb (spec 05-shell §2.2): its list, an ancestor crumb, the "…" fold, a separator (the
 * crumb menu, a 28×28 target) and the current card. As the tree rows: an ancestor takes the
 * `accent` hover surface, the current card the `selectedTint` (deeper on hover); every item is 28px
 * tall and 2px from the next, so adjacent tints stay separate. The nav reaches 2px past its box on
 * each side, so the list's padding (room for the focus ring inside the clipping nav) does not widen
 * the bar's 12px gaps beside it.
 */
export const crumbNav = "-mx-0.5 min-w-0 overflow-hidden";
export const crumbList =
  "flex min-w-0 flex-nowrap items-center gap-0.5 p-0.5 text-[11px] font-medium leading-[14px] text-muted-foreground [&>li]:gap-0.5";
export const crumb = `h-7 min-w-0 max-w-[160px] truncate rounded-sm px-1.5 leading-7 transition-colors ${hoverSurface} ${focusRing}`;
/**
 * A crumb of the forward trail after the current card (decision 186): an ancestor crumb, dimmed.
 */
export const crumbForward = `${crumb} text-muted-foreground/60`;
export const crumbMore = `h-7 shrink-0 rounded-sm px-1 transition-colors ${hoverSurface} ${focusRing}`;
export const crumbSeparator = `flex h-7 w-7 shrink-0 items-center justify-center rounded-sm transition-colors aria-expanded:bg-accent ${hoverSurface} ${focusRing}`;
export const crumbCurrent = `h-7 min-w-0 max-w-[320px] truncate rounded-sm px-1.5 leading-7 text-primary transition-colors ${selectedTint} hover:bg-primary/15`;

/**
 * The shell's frame per layout (spec 05-shell §1.2): the workspace root (`cards`: the desktop
 * surface around the stage card; `classic`: the page under the top bar), the row of panel, stage
 * and dock in it (`classic`: the desktop surface right of the docked panel), the blank surface
 * while the boot runs, and the boot failure's centred card (spec 09-architecture §5).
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
 * The stage (spec 02-card-types §1 "Full"): its frame, the scrolling body and the grid of child
 * tiles. The body (and the dock's, `dockBody`) reserves the scrollbar's width on both edges
 * (`scrollbar-gutter: stable both-edges`): no shift when the scrollbar comes or goes, and the same
 * space left and right of the grid. Their side padding is the scroll padding minus that width
 * (`--chlorofil-scrollbar`, measured by the mount: shell-common/scrollbar.ts), so the content's
 * space matches on all four sides. Both publish their padding as `--chlorofil-scroll-pad`, which
 * `layoutFrame` repeats at its own bottom.
 *
 * Compact chrome (spec 05-shell §2.8, decision 294): on a narrow (< 640px) or short (≤ 560px,
 * a phone held sideways) viewport the shell frame drops its 8px margin, the stage body's padding
 * falls to 6px × 8px (`--chlorofil-scroll-pad` 0.5rem) with no reserved scrollbar gutter, and the
 * stage bar (`stageBar`) tightens its padding and gaps, so the card gets the screen.
 */
export const stageFrame =
  "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm";
export const stageBody = `flex flex-1 flex-col overflow-auto bg-chlorofil-desktop py-6 px-[max(0px,calc(1.5rem-var(--chlorofil-scrollbar,0px)))] [--chlorofil-scroll-pad:1.5rem] [scrollbar-gutter:stable_both-edges] max-sm:px-2 max-sm:py-1.5 max-sm:[--chlorofil-scroll-pad:0.5rem] max-sm:[scrollbar-gutter:auto] [@media(max-height:560px)]:px-2 [@media(max-height:560px)]:py-1.5 [@media(max-height:560px)]:[--chlorofil-scroll-pad:0.5rem] [@media(max-height:560px)]:[scrollbar-gutter:auto] ${scrollArea}`;
/**
 * The full card's title bar (spec 05-shell §4.1): wrapping on the stage, one row in the dock; on
 * the stage it tightens under compact chrome (above).
 */
export function stageBar(docked: boolean): string {
  return docked
    ? "flex shrink-0 items-center gap-2 border-b border-border bg-card px-3 py-3"
    : "flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-card px-4 py-3 max-sm:gap-x-1.5 max-sm:gap-y-1 max-sm:px-2 max-sm:py-2 [@media(max-height:560px)]:gap-x-1.5 [@media(max-height:560px)]:gap-y-1 [@media(max-height:560px)]:px-2 [@media(max-height:560px)]:py-2";
}
/**
 * The grid of child tiles (decisions 212, 218, DS §2.4.2): as many columns as fit at least
 * `--chlorofil-tile-column` (288px) wide, stretched to share the whole width (`minmax(column,
 * 1fr)`), so no leftover strip opens at any stage, dock or viewport width; tiles fill their area
 * (`--chlorofil-tile-width: 100%`); a span kept wider than the grid (`clamp: "keep"`) adds
 * implicit columns `--chlorofil-tile-column` wide, so the grid overflows and scrolls (spec 05-shell
 * §1.6); rows of `--chlorofil-tile-row` (148px), gaps of
 * `--chlorofil-tile-gap` (24px); `tileGridPacking` its flow per packing. `binTileGrid` a bin's
 * grid, the same columns, whose captioned tiles keep their own height (rows by content).
 */
export const tileGrid =
  "grid grid-cols-[repeat(auto-fill,minmax(var(--chlorofil-tile-column,288px),1fr))] auto-cols-[var(--chlorofil-tile-column,288px)] [--chlorofil-tile-width:100%] auto-rows-[var(--chlorofil-tile-row,148px)] gap-[var(--chlorofil-tile-gap,24px)]";
export const tileGridPacking: Readonly<Record<TilePacking, string>> = {
  ordered: "grid-flow-row",
  dense: "grid-flow-row-dense",
};
export const binTileGrid =
  "grid grid-cols-[repeat(auto-fill,minmax(var(--chlorofil-tile-column,288px),1fr))] [--chlorofil-tile-width:100%] gap-[var(--chlorofil-tile-gap,24px)]";

/**
 * The stage body's size change on a zoom (spec 02-card-types §1, DS §1.7 `transition-state`, the
 * preset's `animate-*`, times the motion scale, decision 207): zooming in scales up from 96%, out
 * down from 104%, both fading in; under `prefers-reduced-motion` a cross-fade only, at the scale 0
 * none.
 */
export const zoomMotion = {
  in: "motion-safe:animate-zoom-in motion-reduce:animate-fade-in",
  out: "motion-safe:animate-zoom-out motion-reduce:animate-fade-in",
} as const;

/**
 * The dragged tile while the browser takes the drag image (spec 03-views §4, DS §3.3, decision
 * 191): `--chlorofil-drag-opacity` (default 0.7) on its children, its border and, on a tile with
 * the `bg-card` fill, its background, plus the `drag-preview` shadow; important so they win over
 * the tile's own classes; no transition on the tile or its children, so the snapshot has the full
 * shadow and opacity rather than the start of a transition (the resize handle fades its opacity).
 * Not the element's own `opacity`: Chromium paints the drag image in the
 * dragged element's own effect state, so its own opacity never reaches the image.
 */
export const dragPreview =
  "!shadow-lg !transition-none [&>*]:!transition-none [&>*]:!opacity-[var(--chlorofil-drag-opacity,0.7)] !border-[hsl(var(--border)/var(--chlorofil-drag-opacity,0.7))] [&.bg-card]:!bg-[hsl(var(--card)/var(--chlorofil-drag-opacity,0.7))]";
/**
 * The layer of a cancelled drag's snap-back copy (decision 193, DS §1.7): a manual popover in the
 * top layer, so no stage, dock or tile clips it, without the popover's own box (margin, padding,
 * border, fill); it takes no pointer input. Its inline style places and sizes it.
 */
export const dragReturnLayer =
  "pointer-events-none fixed z-[60] m-0 block overflow-visible border-0 bg-transparent p-0";
/**
 * The layer of a leaving tile's exit copy (decision 197, DS §1.7): beside the tiles it left, out of
 * their flow, without a box of its own; it takes no pointer input. Its inline style places and
 * sizes it.
 */
export const cardExitLayer =
  "pointer-events-none absolute z-10 m-0 block overflow-visible border-0 bg-transparent p-0";
/** A group's heading in a menu or the quick switcher's list (spec 05-shell §3, §2.7). */
export const menuGroupLabel =
  "px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";

/**
 * A menu popup's box (spec 05-shell §3): a manual popover in the top layer (decision 184), placed
 * by `menuAnchored` under its opener or, opened at the pointer, by `menuAtPoint` and inline
 * coordinates; each shell adds the height limit.
 */
export const menuPopup = `inset-auto m-0 min-w-48 max-w-[min(20rem,calc(100vw-16px))] overflow-y-auto rounded-md border border-border bg-popover p-1 text-sm text-popover-foreground shadow-lg focus:outline-none ${scrollArea} ${menuMotion}`;

/**
 * A menu under its opener by CSS anchor positioning (decision 184, spec 05-shell §3): 4px below,
 * end-aligned (`end`, it grows to the left) or start-aligned; flipped above near the viewport's
 * bottom and to the other side near its edge. The opener carries the anchor name
 * (shell-common/overlays.ts `anchorMenu`).
 */
export function menuAnchored(align: "start" | "end"): string {
  return `mt-1 ${align === "end" ? "[position-area:bottom_span-left]" : "[position-area:bottom_span-right]"} [position-try-fallbacks:flip-block,flip-inline]`;
}

/**
 * A submenu beside its item by CSS anchor positioning (spec 05-shell §3.2): 4px to its end, its
 * first item level with the item (the popup's padding and border taken back), flipped to the other
 * side near the viewport's edge and up near its bottom. The item carries the anchor name.
 */
export const menuSubmenu =
  "-mt-[5px] ml-1 [position-area:right_span-bottom] [position-try-fallbacks:flip-inline,flip-block]";

/**
 * The workspace menu's height (decision 144, spec 05-shell §1.2): down to 8px above the viewport's
 * bottom (the anchored area's height less the gap and edge), at least 60vh; taller than the room
 * below, it flips above.
 */
export const menuFitBelow = "[max-height:max(60vh,calc(100%_-_12px))]";

/**
 * A menu item row: icon, label, key hint, check; its highlight inset from the popup's edge; at
 * least 44px tall on coarse pointers (spec 05-shell §2.8).
 */
export const menuItem =
  "group flex min-h-8 w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left transition-colors focus:bg-accent focus:outline-none [@media(pointer:coarse)]:min-h-11";

/**
 * A menu item's colours: dimmed while disabled (`aria-disabled`, still focusable). The highlight is
 * focus alone; a pointer move focuses the item under it (shell-common/overlays.ts
 * `focusMenuItemAt`).
 */
export function menuItemTone(disabled: boolean): string {
  return disabled
    ? "cursor-not-allowed text-muted-foreground/60"
    : "text-popover-foreground focus:text-accent-foreground";
}

/** A menu item's leading icon and its label. */
export const menuItemIcon = "shrink-0 text-muted-foreground";
export const menuItemLabel = "min-w-0 flex-1 truncate";

/** A menu item's right-aligned key hint ("Ctrl K"), following the row's focus colour. */
export function menuItemHint(disabled: boolean): string {
  return `shrink-0 pl-4 text-xs text-muted-foreground ${disabled ? "" : "group-focus:text-accent-foreground"}`;
}

/** A checked or current item's check, at the row's right end. */
export const menuItemCheck = "shrink-0 text-primary";

/** The chevron at the right end of an item that opens a submenu. */
export const menuItemChevron = "shrink-0 text-muted-foreground";

/** A rule between menu groups. */
export const menuSeparator = "-mx-1 my-1 h-px bg-border";

/** A non-focusable line in a menu (the workspace menu's save status). */
export const menuNote = "flex items-center px-3 py-1.5 text-xs text-muted-foreground";

/**
 * The save status (spec 06-persistence-sync §1.1): its icon (14px, `primary` on a problem) and its
 * text; the place sets the gap (`menuSyncStatus` in the workspace menu).
 */
export const syncStatusLine = "flex items-center text-xs text-muted-foreground";

/** The save status line under the workspace menu's columns (spec 05-shell §1.2). */
export const menuSyncStatus = `${syncStatusLine} gap-2`;

/**
 * The workspace menu popup's width limit: two columns wide from the `sm` breakpoint (spec 05-shell
 * §1.2).
 */
export const workspaceMenuWidth = "sm:max-w-[min(36rem,calc(100vw-16px))]";

/** The workspace menu's columns (spec 05-shell §1.2): one column below `sm`, two from it. */
export const workspaceMenuGrid = "grid sm:grid-cols-2";

/** A workspace menu column after the first: a rule above it when stacked, beside it when not. */
export const workspaceMenuNextColumn =
  "mt-1 border-t border-border pt-1 sm:mt-0 sm:border-l sm:border-t-0 sm:pt-0";

/**
 * The quick switcher's dialog (spec 05-shell §2.7): top-anchored at 12vh, 560px, full width when
 * narrow.
 */
export const switcherPanel = `m-0 mx-auto mt-[12vh] flex max-h-[76vh] w-[calc(100vw-32px)] max-w-[560px] flex-col overflow-hidden rounded-xl border border-border bg-popover p-0 text-popover-foreground shadow-2xl max-sm:mt-0 max-sm:max-h-[100dvh] max-sm:w-full max-sm:max-w-none max-sm:rounded-none ${dialogMotion}`;

/**
 * The dock's frame (spec 05-shell §1.4): the full-size card surface, and where it sits: beside the
 * stage (≥ 1024px), or over the stage card's body, below its title bar (narrower).
 */
export const dockFrame =
  "flex flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground";
export const dockPlacement = {
  beside: "relative shrink-0 shadow-sm",
  overlay: "absolute inset-y-2 right-2 z-40 shadow-lg",
  below: "relative w-full shrink-0 shadow-sm",
} as const;

/** The dock's title bar (spec 05-shell §1.4): one row, the title truncating. */
export const dockTitleBar =
  "flex shrink-0 items-center gap-2 border-b border-border bg-card px-3 py-3";

/**
 * The dock (spec 05-shell §1.4): its scrolling body and the grid of child tiles, the stage's
 * stretched tracks, as many columns as its width holds (one at the default width, decision 212).
 */
export const dockBody = `flex min-h-0 flex-1 flex-col overflow-auto bg-chlorofil-desktop py-4 px-[max(0px,calc(1rem-var(--chlorofil-scrollbar,0px)))] [--chlorofil-scroll-pad:1rem] [scrollbar-gutter:stable_both-edges] ${scrollArea}`;
/**
 * The body of a dock card's frame (decision 246): its tabs run edge to edge under the title bar.
 */
export const dockTabsBody = "flex min-h-0 flex-1 flex-col overflow-hidden bg-card";
export const dockGrid =
  "grid grid-cols-[repeat(auto-fill,minmax(var(--chlorofil-tile-column,288px),1fr))] auto-cols-[var(--chlorofil-tile-column,288px)] [--chlorofil-tile-width:100%] auto-rows-[var(--chlorofil-tile-row,148px)] gap-[var(--chlorofil-tile-gap,24px)]";

/**
 * The navigation panel's frame (spec 05-shell §2.3): docked beside the stage, in `classic` a
 * sidebar receding on `muted` at 40% so the stage leads (DS §2.3), in `cards` a card left of the
 * stage card (`card` surface, radius lg, as the dock on its right), or the overlay from the left
 * edge (below the `classic` top bar) on `popover`, which enters and leaves with `panelMotion`;
 * `flex` only while visible. Its
 * width is the `PANEL_WIDTH_VAR` custom property the shells set from `ui.panelWidth` (decision 206;
 * the overlay at most the viewport less 48px, the sheet below `sm` keeps its own width).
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

/** The CSS custom property holding the navigation panel's width (`navPanelFrame`). */
export const PANEL_WIDTH_VAR = "--chlorofil-panel-width";

/** The nest target of a drag (spec 03-views §4): the `accent` (primary) 2px ring. */
export const nestRing = "ring-2 ring-primary";

/**
 * The `danger` 2px ring of a drop on the trash (DS §3.11), on a frame that is already positioned.
 */
export const dangerRing = "ring-2 ring-destructive transition-shadow";

/**
 * A row of the trash, archive and activity lists (decisions 159, 218): icon, text and actions,
 * wrapping at narrow widths (the dock's 280px) without ever overflowing. `rowListText` takes the
 * room left beside the icon (it may shrink below its 10rem basis, so the icon keeps its line);
 * `rowListActions` wraps its buttons onto their own line(s) when they do not fit.
 */
export const rowListItem =
  "flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-2 last:border-b-0 [@media(pointer:coarse)]:min-h-16";
export const rowListText = "min-w-0 flex-1 basis-40";
export const rowListActions = "flex min-w-0 max-w-full flex-wrap gap-2";

/** A drop on the trash (DS §3.11): the `danger` 2px ring; the tile adds the `danger` tint. */
export const trashRing = `relative ${dangerRing}`;

/**
 * A card icon in the `danger` tone while the card is the trash's drop target (DS §3.11).
 * Important, and on its SVG too, so it beats the icon's own `muted-foreground` and hover colours.
 */
export const dangerIcon = "!text-destructive [&_svg]:!text-destructive";

/**
 * The nest and trash rings of a child icon cell or preview row: inset, as the tile's view clips
 * its overflow and an edge cell's outer ring would be cut.
 */
export const childNestRing = `ring-inset ${nestRing}`;
export const childDangerRing = `ring-inset ${dangerRing}`;

/** The trash's drop tint (DS §3.11) over a tile or body whose parent is `relative`. */
export const trashTint =
  "pointer-events-none absolute inset-0 z-10 rounded-[inherit] bg-destructive/10";

/** The save-failure banner (spec 06-persistence-sync §1.1). */
export const saveFailureBanner =
  "shrink-0 truncate bg-primary px-4 py-2 text-center text-sm font-medium text-primary-foreground";

/**
 * The persisted size warning banner (spec 05-shell §10): warning-tinted, below the save failure's
 * weight.
 */
export const sizeWarningBanner =
  "shrink-0 truncate border-b border-chlorofil-warning bg-chlorofil-warning/10 px-4 py-2 text-center text-sm font-medium text-foreground";

/**
 * The page-hold indicator (spec 05-shell §1.5): an accent strip under the bar while the page is
 * held.
 */
export const pageHoldBanner =
  "shrink-0 truncate border-b border-border bg-accent px-4 py-2 text-center text-sm font-medium text-accent-foreground";

/**
 * The themed tooltip (spec 05-shell §6.4, decision 195): a manual popover in the top layer, never
 * hit by the pointer, fading in with motion allowed.
 */
export const tooltipPopup =
  "pointer-events-none inset-auto m-0 max-w-xs whitespace-normal break-words rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md motion-safe:transition-opacity motion-safe:duration-enter motion-safe:ease-out [@starting-style]:opacity-0";

/**
 * A tooltip under its element by CSS anchor positioning (shell-common/overlays.ts `anchorMenu`):
 * 4px below, centred, flipped above near the viewport's bottom.
 */
export const tooltipAnchored = "mt-1 [position-area:bottom] [position-try-fallbacks:flip-block]";

/** A menu item's second line (`ctx.pick` descriptions, spec 03-views §1.7). */
export const menuItemDescription = "block truncate text-xs text-muted-foreground";

/**
 * The toast stack (spec 05-shell §5): bottom right, newest at the bottom; a manual popover in the
 * top layer without the popover's own box, inside the open modal dialog while one is open
 * (`joinModals`, decision 196).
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

/** A toast's action button: a text button, dimmed while its tool refuses. */
export const toastAction = `shrink-0 rounded-sm px-2 py-0.5 font-medium text-primary ${hoverSurface} ${focusRing} aria-disabled:cursor-not-allowed aria-disabled:text-muted-foreground/50 aria-disabled:hover:bg-transparent`;

/** A dialog panel of the shells' own sheets (History, the inbox): a scrolling column. */
export const sheetPanel = `flex max-h-[80vh] w-full max-w-lg flex-col gap-4 overflow-hidden rounded-xl bg-popover p-6 text-popover-foreground shadow-2xl ${dialogMotion}`;

/**
 * A chord in the shortcut list: on one line, in the UI font (a monospace stack falls back for the
 * arrow glyphs and draws them small).
 */
export const keyCap =
  "shrink-0 whitespace-nowrap rounded border border-input bg-muted px-1.5 py-0.5 font-sans text-xs font-medium tabular-nums text-foreground";

/**
 * The document root's control scheme (DS §2.10): `color-scheme` follows the `dark` class on the
 * element itself (`<html>`, or a Web Components shell frame), so native popups, pickers and
 * scrollbars draw in the theme; `accent-color` is the `primary` token. Both inherit.
 */
export const controlScheme = "[color-scheme:light] [&.dark]:[color-scheme:dark] accent-primary";

/**
 * On the theme root (`<html>`, or a Web Components shell frame) for the one frame a theme change
 * takes: no transitions inside it, so colours switch at once (spec 05-shell §6.3).
 */
export const quietThemeChange = "[&_*]:!transition-none";

/** The box every text-like control shares: border, radius, surface, focus, disabled, invalid. */
const fieldBox = `rounded-sm border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground focus:border-ring disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive ${focusRing}`;

/**
 * A text, email, URL, password, number, date or time input (DS §2.10). Every control class is
 * complete without `@tailwindcss/forms`; its `form-*` class only refines when the preset loads it
 * (plan decision 113), and these utilities win over it.
 */
export const fieldInput = `form-input ${fieldBox} px-2 py-1.5`;

/** A multi-line text field (DS §2.10); the view sets its height and resize behaviour. */
export const fieldTextarea = `form-textarea ${fieldBox} px-2 py-1.5`;

/**
 * A single-choice `<select>` (DS §2.10): `fieldInput`'s box, the native arrow replaced by a
 * caret drawn in `muted-foreground` with two gradients (no image, so it follows the token).
 */
export const fieldSelect = `form-select ${fieldBox} appearance-none py-1.5 pl-2 pr-7 [background-image:linear-gradient(45deg,transparent_50%,hsl(var(--muted-foreground))_50%),linear-gradient(135deg,hsl(var(--muted-foreground))_50%,transparent_50%)] [background-position:calc(100%_-_13px)_55%,calc(100%_-_8px)_55%] [background-repeat:no-repeat] [background-size:5px_5px,5px_5px]`;

/**
 * Checkbox and radio (DS §2.10): 16px, `primary` when checked, outline focus ring, disabled @50%.
 */
const checkBox =
  "size-4 shrink-0 cursor-pointer accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";

/**
 * A checkbox (DS §2.10): the browser's own control tinted by `accent-color`, which picks a
 * contrasting check for any theme's primary; the forms plugin's drawn mark would bake one colour.
 */
export const fieldCheckbox = `rounded ${checkBox}`;

/** A radio button (DS §2.10), native as `fieldCheckbox`. */
export const fieldRadio = `rounded-full ${checkBox}`;

/** The bell's unread count, over the icon's top right corner. */
export const bellCount =
  "pointer-events-none absolute -right-1 -top-1 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 tabular-nums text-primary-foreground";

/** One notification in the inbox; unread ones are marked by `unreadMark`. */
export const inboxItem = "flex items-start gap-3 rounded-md border border-border px-3 py-2 text-sm";
export const unreadMark = "mt-1.5 size-2 shrink-0 rounded-full bg-primary";
export const readMark = "mt-1.5 size-2 shrink-0";

/**
 * A resize handle's grip and line (spec 05-shell §1.4, §2.3): three 3px dots 5px apart on whole
 * pixels, 2px inside the frame's border edge, muted at rest and `primary` on hover; on hover a 1px
 * `primary` line runs along the border edge. Focus fills the strip and the dots take
 * `primary-foreground`.
 */
const resizeGripBase =
  "before:absolute before:top-[calc(round(down,50%,1px)-2px)] before:size-[3px] before:rounded-full before:bg-muted-foreground before:shadow-[0_-5px_0_hsl(var(--muted-foreground)),0_5px_0_hsl(var(--muted-foreground))] before:content-[''] hover:before:bg-primary hover:before:shadow-[0_-5px_0_hsl(var(--primary)),0_5px_0_hsl(var(--primary))] focus-visible:before:bg-primary-foreground focus-visible:before:shadow-[0_-5px_0_hsl(var(--primary-foreground)),0_5px_0_hsl(var(--primary-foreground))] after:absolute after:inset-y-0 after:w-px after:content-[''] hover:after:bg-primary";

/**
 * The dock's resize handle (spec 05-shell §1.4, DS §2.3): an 8px strip on the frame's left edge,
 * wider under a coarse pointer, with the grip and hover line at that edge; filled while focused.
 */
export const dockResizeHandle = `absolute inset-y-0 left-0 z-10 w-2 cursor-col-resize touch-none focus-visible:bg-primary focus-visible:outline-none [@media(pointer:coarse)]:w-3 ${resizeGripBase} before:left-[2px] after:left-0`;

/**
 * A resize handle's grip and line on a horizontal edge (the bottom dock, decision 239):
 * `resizeGripBase` turned a quarter: the three dots side by side, the hover line along the edge.
 */
const resizeGripRow =
  "before:absolute before:left-[calc(round(down,50%,1px)-2px)] before:size-[3px] before:rounded-full before:bg-muted-foreground before:shadow-[-5px_0_0_hsl(var(--muted-foreground)),5px_0_0_hsl(var(--muted-foreground))] before:content-[''] hover:before:bg-primary hover:before:shadow-[-5px_0_0_hsl(var(--primary)),5px_0_0_hsl(var(--primary))] focus-visible:before:bg-primary-foreground focus-visible:before:shadow-[-5px_0_0_hsl(var(--primary-foreground)),5px_0_0_hsl(var(--primary-foreground))] after:absolute after:inset-x-0 after:h-px after:content-[''] hover:after:bg-primary";

/**
 * The bottom dock's resize handle (spec 05-shell §1.4, decision 239): the side dock's strip on the
 * frame's top edge, 8px high, higher under a coarse pointer.
 */
export const dockResizeHandleTop = `absolute inset-x-0 top-0 z-10 h-2 cursor-row-resize touch-none focus-visible:bg-primary focus-visible:outline-none [@media(pointer:coarse)]:h-3 ${resizeGripRow} before:top-[2px] after:top-0`;

/**
 * The navigation panel's resize handle (spec 05-shell §2.3, decision 206): the dock's strip on the
 * panel's right edge; none under a coarse pointer or below `sm` (the sheet).
 */
export const panelResizeHandle = `absolute inset-y-0 right-0 z-10 w-2 cursor-col-resize touch-none focus-visible:bg-primary focus-visible:outline-none max-sm:hidden [@media(pointer:coarse)]:hidden ${resizeGripBase} before:right-[2px] after:right-0`;

/**
 * A canvas (spec 05-shell §1.7, decision 256): a grid of fixed tracks from the grid geometry,
 * `--chlorofil-canvas-cols` × `--chlorofil-canvas-rows` of them, scrolling sideways (the stage
 * scrolls down), its tiles filling their area; padded so the move handles on the top row show.
 */
export const canvasFrame =
  "grid w-full overflow-x-auto py-2 grid-cols-[repeat(var(--chlorofil-canvas-cols,4),var(--chlorofil-tile-column,288px))] grid-rows-[repeat(var(--chlorofil-canvas-rows,4),var(--chlorofil-tile-row,148px))] auto-rows-[var(--chlorofil-tile-row,148px)] gap-[var(--chlorofil-tile-gap,24px)] [--chlorofil-tile-width:100%]";
/**
 * A canvas tile's frame: at grid line `--chlorofil-canvas-col` / `-row`, spanning the tile's span,
 * stacked by `--chlorofil-canvas-z`; above every other tile while it is moved (`data-moving`).
 */
export const canvasItem =
  "group/canvas relative min-w-0 [grid-column:var(--chlorofil-canvas-col,1)/span_var(--chlorofil-tile-cols,1)] [grid-row:var(--chlorofil-canvas-row,1)/span_var(--chlorofil-tile-rows,2)] z-[var(--chlorofil-canvas-z,0)] data-[moving=true]:z-[999] data-[moving=true]:opacity-90";
/**
 * A canvas tile's move handle (spec 05-shell §1.7): a 40×12 grip pill centred on the frame's top
 * edge, `move` cursor, dotted; shown while the tile is hovered or holds focus or a move runs, and
 * always under a coarse pointer.
 */
export const canvasMoveHandle = `absolute left-1/2 top-0 z-10 h-3 w-10 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none rounded-full border border-border bg-card bg-[radial-gradient(hsl(var(--muted-foreground))_1px,transparent_1.5px)] [background-size:5px_5px] [background-position:center] shadow-sm opacity-0 transition-opacity hover:border-primary group-hover/canvas:opacity-100 group-focus-within/canvas:opacity-100 data-[moving=true]:opacity-100 [@media(pointer:coarse)]:opacity-100 ${focusRing}`;

/**
 * A tile's resize handle (spec 05-shell §1.6, DS §2.4.2): a 20px box in the frame's bottom-right
 * corner, `nwse-resize`, with the resize grip's dots (`resizeGripBase`) as a corner triangle of six
 * 3px dots 5px apart, muted and `primary` on hover. Shown while the tile is hovered or holds
 * focus, or while a drag runs (`data-resizing`); filled `primary` with `primary-foreground` dots
 * while focused; none under a coarse pointer.
 */
export const tileResizeHandle =
  "absolute bottom-0 right-0 z-10 size-5 cursor-nwse-resize touch-none rounded-tl-md opacity-0 transition-opacity group-hover/tile:opacity-100 group-focus-within/tile:opacity-100 data-[resizing=true]:opacity-100 focus-visible:bg-primary focus-visible:outline-none [@media(pointer:coarse)]:hidden before:absolute before:bottom-1 before:right-1 before:size-[3px] before:rounded-full before:bg-muted-foreground before:shadow-[-5px_0_0_hsl(var(--muted-foreground)),0_-5px_0_hsl(var(--muted-foreground)),-10px_0_0_hsl(var(--muted-foreground)),-5px_-5px_0_hsl(var(--muted-foreground)),0_-10px_0_hsl(var(--muted-foreground))] before:content-[''] hover:before:bg-primary hover:before:shadow-[-5px_0_0_hsl(var(--primary)),0_-5px_0_hsl(var(--primary)),-10px_0_0_hsl(var(--primary)),-5px_-5px_0_hsl(var(--primary)),0_-10px_0_hsl(var(--primary))] focus-visible:before:bg-primary-foreground focus-visible:before:shadow-[-5px_0_0_hsl(var(--primary-foreground)),0_-5px_0_hsl(var(--primary-foreground)),-10px_0_0_hsl(var(--primary-foreground)),-5px_-5px_0_hsl(var(--primary-foreground)),0_-10px_0_hsl(var(--primary-foreground))]";
/**
 * The outline of a tile resize's snapped span (DS §2.4.2): a manual popover in the top layer
 * (nothing clips it, the grid does not shift) without the popover's own box, a 2px dashed
 * `primary` border on a `primary` 5% fill; its size follows the span over `transition-enter`
 * (motion-scaled, none under reduced motion). Its inline style places it on the tile.
 */
export const tileResizeOutline =
  "pointer-events-none fixed inset-auto z-[60] m-0 block overflow-visible rounded-lg border-2 border-dashed border-primary bg-primary/5 p-0 motion-safe:transition-[width,height] motion-safe:duration-enter motion-safe:ease-out";
/** The outline's span label ("2×1"): Micro on `primary`, bottom right. */
export const tileResizeLabel =
  "absolute bottom-2 right-2 rounded-sm bg-primary px-1.5 py-0.5 text-xs font-medium tabular-nums text-primary-foreground shadow-sm";

/** A text button (DS §2.9): padding 8px / 14px, 14/20/500, disabled @50%. */
export const buttonBase = `rounded-sm px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

/** The text button variants (DS §2.9); `secondary` is the default. */
export const buttonVariant = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90",
  secondary: `border border-border text-foreground ${hoverSurface}`,
  destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
  ghost: hoverSurface,
} as const;

/** One row of the Manage workspaces dialog: name and markers, then its actions. */
export const workspaceRow =
  "flex items-center justify-between gap-3 rounded-lg border border-border p-3";

/** A workspace row's name: opens it; truncates only when the row has no room for it. */
export const workspaceRowName =
  "min-w-0 truncate text-left font-medium text-foreground hover:underline";

/** The Active marker of a workspace row. */
export const workspaceActiveBadge =
  "shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary";

/** Manage workspaces' tablist (decision 318): Workspaces and Members over a bottom rule. */
export const dialogTabList = "mt-4 flex gap-1 border-b border-border";

/** One tab of `dialogTabList`; `dialogTabActive` on the selected one. */
export const dialogTab = `-mb-px rounded-t-md border border-transparent px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground ${focusRing}`;
export const dialogTabActive = "border-border border-b-card bg-card text-foreground";

/** The tenant picker heading Manage workspaces and the empty state (decision 317). */
export const tenantPickerSelect = `${fieldSelect} min-w-40`;

/** The New workspace form's root type select (decision 298). */
export const rootTypeSelect = `${fieldSelect} w-32 shrink-0`;

/** A member row's role select and the invite form's (decision 318). */
export const memberRoleSelect = `${fieldSelect} w-28 shrink-0`;

/** A member row's email under its name. */
export const memberEmail = "min-w-0 truncate text-xs text-muted-foreground";

/** The Members tab's inline refusal (`role="alert"`). */
export const memberError =
  "rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive";

/** A workspace row's Rename button (`ghost`, compact). */
export const workspaceRowRename = "h-8 px-2 text-xs";

/**
 * A workspace row's Delete icon button (`ghost`, 32px square, its icon centred: the important
 * padding beats `buttonBase`'s), muted until hovered.
 */
export const workspaceRowDelete =
  "inline-flex h-8 w-8 items-center justify-center !p-0 text-muted-foreground hover:text-destructive aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground";

/**
 * A summary `badge` (spec 05-shell §4.11, decision 161): icon-size, after the number on an icon
 * tile's corner, in a thumbnail header, at the end of a panel row or switcher option; tinted by its
 * tone.
 */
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
 * A layout's frame (spec 03-views §3): its items' column, and a group heading. Its bottom carries
 * the scroller's padding (`--chlorofil-scroll-pad`, the stage's 24px, the dock's 16px; 0 elsewhere)
 * as padding cancelled by an equal negative margin: the view boxes it sits in shrink to the
 * scroller (`min-h-0`), so a long layout overflows them and the scroller's own bottom padding is
 * not part of the scroll range; this way the last row still ends that far above the bottom
 * (decision 218), and a layout that fits takes no extra height.
 */
export const layoutFrame =
  "flex flex-col gap-3 pb-[var(--chlorofil-scroll-pad,0px)] mb-[calc(-1*var(--chlorofil-scroll-pad,0px))]";
export const layoutGroupHeading =
  "text-xs font-semibold uppercase tracking-wide text-muted-foreground";

/**
 * A `list` row or a leaf row (spec 03-views §3.1): icon, title, summary line; `accent` on hover,
 * the opaque selected tint (it sits on the desktop background), deeper on hover.
 */
export function layoutRow(selected: boolean): string {
  return `flex min-w-0 items-start gap-3 px-3 py-2 text-sm text-card-foreground transition-colors ${focusRing} focus-visible:ring-inset ${selected ? selectedTintOpaque : "bg-card hover:bg-accent"}`;
}
export const layoutRows =
  "flex flex-col divide-y divide-border/60 overflow-hidden rounded-md border border-border";

/** A row's title button (Open). */
export const layoutRowTitle = `min-w-0 truncate rounded-sm text-left font-medium hover:underline ${focusRing}`;

/**
 * A `table` layout row: `accent` on hover, the opaque selected tint, deeper on hover (decision
 * 183).
 */
export function layoutTableRow(selected: boolean): string {
  return `transition-colors ${focusRing} ${selected ? selectedTintOpaque : "bg-card hover:bg-accent"}`;
}

/** The `table` layout: table, header cells and cells. */
export const layoutTable =
  "w-full border-collapse overflow-hidden rounded-md border border-border bg-card text-sm";
export const layoutTh =
  "border-b border-border bg-muted/50 px-3 py-2 text-left text-xs font-semibold text-muted-foreground";
export const layoutTd = "border-b border-border px-3 py-1.5 align-middle";

/**
 * The `board` layout: the lanes' row, one lane (a drop target, highlighted while over it) and the
 * count in its heading (tabular figures). A lane is 314px: a 288px tile, its 12px padding and 1px
 * border on each side.
 */
export const boardLanes = "flex min-h-0 items-start gap-4 overflow-x-auto pb-2";
export const boardLaneCount = "text-xs font-normal tabular-nums text-muted-foreground";
export const boardLane = `flex w-[314px] shrink-0 flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3 data-[drop=true]:ring-2 data-[drop=true]:ring-ring data-[drop=true]:bg-[color:color-mix(in_oklch,hsl(var(--card)),hsl(var(--primary))_10%)]`;

/**
 * The `calendar` layout (spec 03-views §3.1, DS §3.12): the grid, a weekday column header, one day
 * (a drop target), its date (today's a filled `primary` circle), an item (`accent` on hover) and
 * the day's "+N more".
 */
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

/**
 * The `timeline` layout: a row per bar, its track and the bar (`primary` at 90% on hover, ringed
 * selected).
 */
export const timelineTrack = "relative h-7 flex-1 rounded-sm bg-muted/40";
export const timelineBar = `absolute inset-y-0.5 flex min-w-0 items-center overflow-hidden rounded-sm bg-primary/80 px-2 text-left text-xs text-primary-foreground transition-colors hover:bg-primary/90 ${focusRing} ${selectedItemRing} data-[selected=true]:ring-offset-1 data-[selected=true]:ring-offset-card`;

/**
 * The bulk bar (spec 03-views §3.3): the count and the bulk items, floating at the bottom centre of
 * the viewport over the layout, so its arrival does not move the items under the pointer.
 */
export const bulkBar =
  "fixed inset-x-0 bottom-6 z-30 mx-auto flex w-fit max-w-[calc(100%-2rem)] flex-wrap items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm shadow-lg";
export const bulkButton = `inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-1 text-xs font-medium ${hoverSurface} ${focusRing} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`;

/** An inline tile of a reference token (spec 03-views §1.6): icon and title, Open on activation. */
export const inlineTile = `inline-flex max-w-full items-center gap-1 rounded-sm border border-border bg-muted px-1.5 py-0.5 align-baseline text-xs font-medium text-foreground hover:bg-accent ${focusRing}`;
export const inlineTileState =
  "inline-flex items-center gap-1 rounded-sm border border-dashed border-border px-1.5 py-0.5 align-baseline text-xs text-muted-foreground";

/**
 * The `tabs` layout (spec 03-views §3.1, 10-shell-conformance §3.6): tab list strip, tab items,
 * active tab item, close button, overflow "+N" button and tab panel.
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
/**
 * The `tabs` layout's host in a container's full view and its frame: they fill the view (DS §3.12).
 */
export const TABS_LAYOUT_HOST = "flex min-h-0 flex-1 flex-col";
export const tabsLayoutFrame = "min-h-0 flex-1";
/** The `tabs` layout as a card: the tile's frame, the strip its header (DS §3.12). */
export const tabsCard =
  "flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm";
export const tabPanel = "flex min-h-0 flex-1 flex-col overflow-auto bg-card p-3";
