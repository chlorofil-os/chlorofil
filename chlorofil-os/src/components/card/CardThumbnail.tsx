import { type CSSProperties, memo, type PointerEvent, useId, useMemo, useRef } from "react";
import { PanelBottom, PanelRight } from "lucide-react";
import {
  type CardNode,
  DEFAULT_TILE_SPAN,
  liveChildren,
  selectDockSlot,
  type TileGrid,
  type TileShape,
  tileSizeClass,
} from "@/core";
import { useCapabilities, useCardTypesRevision, useIsDocked, useWorkspace } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { useExitCopy, useTitleBinding } from "@/components/hooks";
import { CardViewHost } from "@/components/host/CardViewHost";
import { typeIconFor } from "@/components/typeIcon";
import { useCardMenuTriggers } from "@/components/useLongPress";
import { EditableText } from "@/components/ui";
import {
  cardToolbar,
  dockedTileTitle,
  focusRing,
  nestRing,
  tile,
  tileBody,
  tileCount,
  tileFrame,
  tileGridItem,
  tileHeader,
  tileShapeFrame,
  tileTitle,
  trashRing,
} from "@/shell-common/classes";
import { tileShapeAttrsOf, tileSpanStyleOf } from "@/shell-common/tiles";
import { inSelection } from "@/shell-common/selection";
import { cn } from "@/lib/cn";
import { counted, type ShellStrings, showsCardId, shownNumber } from "@/shell-common/strings";
import { CardLeading } from "./CardLeading";
import { IconGrid } from "./CardIcon";
import { CardMenuButton, CardToolbar } from "./CardToolbar";
import { TileResizeHandle } from "./TileResizeHandle";
import { TrashDropOverlay } from "./TrashDropOverlay";
import { useTileDrag } from "./useTileDrag";

interface CardThumbnailProps {
  node: CardNode;
  number: string;
  actions: CardActions;
  /** The tile's span in its grid (decision 211, `tileSpanIn`); default 1×2. */
  cols?: number;
  rows?: number;
  /** Its resolved shape (decision 257) and the breakpoint its span is at (260); default rect, base. */
  shape?: TileShape | undefined;
  breakpoint?: string | undefined;
  /**
   * The tile grid it is in (`tileGridFor`), for its resize handle (spec 05-shell §1.6); none = no
   * handle.
   */
  grid?: TileGrid | undefined;
  /** Appended last to the tile frame's classes (spec 05-shell §9; precedence: `cn`). */
  className?: string | undefined;
}

/**
 * The frame attributes of a tile of `cols` × `rows`: its size class, span and the span's custom
 * properties.
 */
function spanProps(cols: number, rows: number) {
  return {
    "data-tile-size": tileSizeClass({ cols, rows }),
    "data-tile-span": `${cols}x${rows}`,
    style: tileSpanStyleOf({ cols, rows }) as CSSProperties,
  };
}

/**
 * A child of the focused card (spec 02-card-types §1: card size is derived from depth relative to
 * the focused card, never stored; full = the stage, thumbnail = its children, icon =
 * grandchildren). The tile is the focus target when zooming out of this card (spec 05-shell §2.1).
 * It is a drag source while the card may move, and a drop target (spec 03-views §4: edges reorder,
 * middle nests, with the accent ring). One bar (decision 181): icon, subtle number, summary badge,
 * the editable title, the rollup count (live children) and the toolbar; no footer. Presses that
 * begin on the title or an input never start an HTML5 drag of the tile. No UUID line: the UUID is
 * the number's tooltip (spec 02-card-types §1). The body is the type's thumbnail view (spec
 * 02-card-types §1.1): it gets a `ThumbnailContext` (summary, no data, `tile` its span and view
 * box, decision 215), and the shell's child icons that fit the tile when it asks. Its box follows
 * its span (`cols` × `rows`, decision 211; `data-tile-span` "2x3", `data-tile-size` the size
 * class). Numbers and the UUID tooltip follow the shell's `chrome` and the type's `display` (spec
 * 05-shell §4.1). A card in the multi-selection (`ui.selection`) marks its tile `data-selected`
 * (spec 03-views §3.3, decision 201). In a tile grid that lets it be resized, the corner resize
 * handle (`TileResizeHandle`, spec 05-shell §1.6).
 */
export const CardThumbnail = memo(function CardThumbnail({
  node,
  number,
  actions,
  cols = DEFAULT_TILE_SPAN.cols,
  rows = DEFAULT_TILE_SPAN.rows,
  shape = "rect",
  breakpoint,
  grid,
  className,
}: CardThumbnailProps) {
  useCardTypesRevision();
  const { config } = actions;
  const caps = useCapabilities(node);
  const shown = shownNumber(config, node, number);
  const uid = showsCardId(config, node) ? node.id : undefined;
  const size = tileSizeClass({ cols, rows });
  const titleRef = useTitleBinding(actions, node.id);
  const numberId = useId();
  const titleId = useId();
  const pressOnNoDrag = useRef(false);
  const frameRef = useRef<HTMLElement>(null);
  useExitCopy(frameRef);
  const menuTriggers = useCardMenuTriggers(node.id, actions);
  const { movable, dragging, nesting, trashing, source, target } = useTileDrag(node, actions);
  const selected = useInSelection(node.id);
  const span = useMemo(
    () => ({ cols, rows, shape, ...(breakpoint ? { breakpoint } : {}) }),
    [cols, rows, shape, breakpoint],
  );

  return (
    <article
      ref={frameRef}
      data-chlorofil-card={node.id}
      aria-labelledby={shown ? `${numberId} ${titleId}` : titleId}
      tabIndex={-1}
      {...spanProps(cols, rows)}
      {...tileShapeAttrsOf(span)}
      data-selected={selected ? "true" : undefined}
      className={cn(
        tile,
        tileFrame,
        tileGridItem,
        tileShapeFrame[shape],
        nesting && nestRing,
        trashing && trashRing,
        className,
      )}
      draggable={movable}
      {...menuTriggers}
      onPointerDownCapture={(e: PointerEvent<HTMLElement>) => {
        pressOnNoDrag.current =
          e.target instanceof Element && e.target.closest("input, [data-no-drag]") !== null;
      }}
      {...target}
      onDragStart={(e) => {
        if (pressOnNoDrag.current || !movable) {
          e.preventDefault();
          return;
        }
        source.onDragStart(e);
      }}
      onDragEnd={source.onDragEnd}
      data-dragging={dragging ? "true" : undefined}
    >
      <header className={tileHeader}>
        <CardLeading
          Icon={typeIconFor(node)}
          number={shown}
          numberId={numberId}
          uid={uid}
          cardId={node.id}
          subtle
          danger={trashing}
        />
        <div data-no-drag data-tile-title="" className={tileTitle}>
          <EditableText
            key={node.id}
            ref={titleRef}
            id={titleId}
            value={node.title}
            onChange={(title) => actions.rename(node.id, title)}
            editable={caps.canRename}
            label={config.strings.titleLabel}
            hint={config.strings.clickToRename}
          />
        </div>
        <RollupCount n={liveChildren(node).length} strings={config.strings} />
        <CardToolbar size="thumbnail" node={node} actions={actions} />
      </header>

      <div className={tileBody[size]}>
        <CardViewHost
          node={node}
          size="thumbnail"
          strings={config.strings}
          tile={span}
          renderChildIcons={(box) => (
            <IconGrid
              parent={node}
              parentNumber={number}
              actions={actions}
              size={size}
              tile={box}
            />
          )}
        />
      </div>

      <TileResizeHandle node={node} span={{ cols, rows }} grid={grid} actions={actions} />
      {trashing ? <TrashDropOverlay label={config.strings.dropToTrash} /> : null}
    </article>
  );
});

/** Whether card `id` is in the multi-selection (`inSelection`, spec 03-views §3.3). */
function useInSelection(id: string): boolean {
  return useWorkspace((state) => inSelection(state, id));
}

/**
 * A tile's rollup count (decision 181): the number of live children, its words ("3 cards") as the
 * tooltip and the accessible text; none without children.
 */
function RollupCount({ n, strings }: { n: number; strings: ShellStrings }) {
  if (n === 0) return null;
  const text = counted(n, strings.childCountOne, strings.childCount);
  return (
    <span data-tile-count="" title={text} className={tileCount}>
      <span aria-hidden="true">{n}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/**
 * The docked card's tile in its parent's grid (spec 05-shell §1.4): a placeholder, never a second
 * live view. Its frame keeps the thumbnail's size and its one bar (number and title, not editable);
 * the body (dimmed, a "Docked" badge)
 * is a button that moves keyboard focus into the dock (`workspace.nav.focus` on the docked card);
 * the card menu (button, right-click, long press) offers Undock. A drop target like a thumbnail
 * (edges reorder beside its slot, middle nests into the docked card, a docked trash takes the whole
 * tile), never a drag source: Undock takes it out; Move re-parents it and it stays docked (plan
 * decision 94).
 */
const DockedTile = memo(function DockedTile({
  node,
  number,
  actions,
  cols = DEFAULT_TILE_SPAN.cols,
  rows = DEFAULT_TILE_SPAN.rows,
  className,
}: CardThumbnailProps) {
  useCardTypesRevision();
  const { config } = actions;
  const shown = shownNumber(config, node, number);
  const uid = showsCardId(config, node) ? node.id : undefined;
  const titleId = useId();
  const badgeId = useId();
  const menuTriggers = useCardMenuTriggers(node.id, actions);
  const { nesting, trashing, target } = useTileDrag(node, actions);
  const frameRef = useRef<HTMLElement>(null);
  useExitCopy(frameRef);
  const selected = useInSelection(node.id);
  const slot = useWorkspace((state) => selectDockSlot(state, node.id));
  return (
    <article
      ref={frameRef}
      data-chlorofil-card={node.id}
      data-docked-tile=""
      data-selected={selected ? "true" : undefined}
      aria-labelledby={`${titleId} ${badgeId}`}
      tabIndex={-1}
      {...spanProps(cols, rows)}
      className={cn(
        tile,
        tileFrame,
        tileGridItem,
        "bg-muted/40",
        nesting && nestRing,
        trashing && trashRing,
        className,
      )}
      {...menuTriggers}
      {...target}
    >
      <header className={tileHeader}>
        <CardLeading Icon={typeIconFor(node)} number={shown} uid={uid} subtle danger={trashing} />
        <span id={titleId} data-tile-title="" className={dockedTileTitle}>
          {node.title}
        </span>
        <div className={cardToolbar(true)}>
          <CardMenuButton size="xs" cardId={node.id} actions={actions} />
        </div>
      </header>
      <button
        type="button"
        className={cn(
          "flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-muted-foreground opacity-70 hover:opacity-100",
          focusRing,
          "focus-visible:ring-inset",
        )}
        aria-label={config.strings.showInDock}
        onClick={() => actions.focus(node.id)}
      >
        {slot === "bottom" ? (
          <PanelBottom size={24} aria-hidden="true" />
        ) : (
          <PanelRight size={24} aria-hidden="true" />
        )}
        <span
          id={badgeId}
          className="rounded-full border border-border px-2 py-0.5 text-xs font-medium"
        >
          {config.strings.docked}
        </span>
      </button>
      {trashing ? <TrashDropOverlay label={config.strings.dropToTrash} /> : null}
    </article>
  );
});

/** A child's tile: its thumbnail, or the placeholder while it is docked. */
export function ChildTile(props: CardThumbnailProps) {
  const Tile = useIsDocked(props.node.id) ? DockedTile : CardThumbnail;
  return <Tile {...props} />;
}
