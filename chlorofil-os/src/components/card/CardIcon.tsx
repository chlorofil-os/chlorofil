import { Maximize2 } from "lucide-react";
import {
  type CardNode,
  childNumber,
  childPreviewOf,
  type ThumbnailSize,
  type TileBox,
  liveIndexOf,
  selectRowChildren,
} from "@/core";
import { useWorkspace } from "@/bindings/react";
import { SummaryBadge } from "@/components/ui";
import type { CardActions } from "@/components/cardActions";
import { IconViewHost } from "@/components/host/CardViewHost";
import { typeIconFor } from "@/components/typeIcon";
import {
  cardIconBox,
  dangerIcon,
  cardIconButton,
  cardIconCell,
  cardIconClamp,
  cardIconGrid,
  cardIconMore,
  cardIconText,
  focusRing,
  layoutIconSelected,
} from "@/shell-common/classes";
import { foldIconGrid, iconGridFit, iconGridStyleOf } from "@/shell-common/icons";
import { inSelection } from "@/shell-common/selection";
import { cn } from "@/lib/cn";
import { fill, iconTooltip } from "@/shell-common/strings";
import { PreviewList, PreviewTable } from "./CardPreview";
import { TrashDropOverlay } from "./TrashDropOverlay";
import { useChildOpener } from "./useChildOpener";

/** The icon tile's view box: the shell's default icon, or the type's icon view container. */
const ICON_VIEW_BOX = "flex w-full flex-col items-center gap-1.5";

/**
 * The icons of a thumbnail's children: grandchildren of the focused card (spec 02-card-types §1);
 * leaf cards are no icon tiles (decision 156). The cells that fit the tile (`iconGridFit` of its
 * `ctx.tile`; without one, two rows for the tile's `size`); or, as the parent's type's
 * `childPreview` says (decision 189), the `list` rows or `table` rows that fit.
 */
export function IconGrid({
  parent,
  parentNumber,
  actions,
  size,
  tile,
}: {
  parent: CardNode;
  parentNumber: string;
  actions: CardActions;
  size: ThumbnailSize;
  tile?: TileBox | undefined;
}) {
  const preview = childPreviewOf(parent);
  const fit = iconGridFit(preview, tile, size);
  const { shown, more } = foldIconGrid(selectRowChildren(parent), fit.slots);
  if (preview !== "icons") {
    const rows = shown.map((node) => ({
      node,
      number: childNumber(parentNumber, liveIndexOf(parent, node)),
    }));
    const moreText = more > 0 ? fill(actions.config.strings.moreCards, { n: more }) : null;
    const Preview = preview === "list" ? PreviewList : PreviewTable;
    return <Preview rows={rows} more={moreText} actions={actions} />;
  }
  return (
    <div className="flex h-full flex-col">
      <div className={cardIconGrid} style={iconGridStyleOf(fit.columns)}>
        {shown.map((child) => (
          <CardIcon
            key={child.id}
            node={child}
            number={childNumber(parentNumber, liveIndexOf(parent, child))}
            actions={actions}
          />
        ))}
        {more > 0 ? (
          <p className={cardIconMore}>{fill(actions.config.strings.moreCards, { n: more })}</p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * An item of the `icons` layout (spec 03-views §3.1, decision 209): the child icon of a thumbnail,
 * drawn on the stage, its Open button the layout item (`data-layout-item`, so a reveal finds it),
 * its cell `data-selected` while its card is in the multi-selection (decision 201).
 */
export function LayoutIcon({
  node,
  number,
  actions,
}: {
  node: CardNode;
  number: string;
  actions: CardActions;
}) {
  const selected = useWorkspace((state) => inSelection(state, node.id));
  return <CardIcon node={node} number={number} actions={actions} selected={selected} />;
}

/**
 * The whole tile is the one Open button (spec 02-card-types §1, 05-shell §6.1): a single tab stop
 * named "Open <number> <title>"; the corner Maximize2, shown only with `chrome.openGlyph` (decision
 * 208), is decorative. The caption is the title only, the number in the name and the caption's
 * tooltip (decision 181). When focused, it is the card menu's opener, where focus returns (spec
 * 05-shell §3). The button is the icon's frame; inside it the type's own icon view (`views.icon`,
 * mounted by `IconViewHost`) or the shell's default icon is the view container (`data-size="icon"`,
 * spec 03-views §1 rule 1). A drag source and drop target like a thumbnail (spec 03-views §4). The
 * docked card's icon is a drop target only: not draggable, and a drag started on it is cancelled
 * rather than dragging the parent's tile (spec 05-shell §1.4, 03-views §4, plan decision 94);
 * opening it switches to the dock (decision 93).
 */
function CardIcon({
  node,
  number,
  actions,
  selected,
}: {
  node: CardNode;
  number: string;
  actions: CardActions;
  /** A layout item's selection (`LayoutIcon`); undefined in a thumbnail. */
  selected?: boolean;
}) {
  const Icon = typeIconFor(node);
  const o = useChildOpener(node, number, actions);
  const { open } = actions.config.strings;
  const { openGlyph } = actions.config.chrome;
  return (
    <div
      {...o.frame}
      data-selected={selected ? "true" : undefined}
      className={cn(
        cardIconCell,
        focusRing,
        selected !== undefined && layoutIconSelected,
        o.frameState,
      )}
    >
      {o.trashing ? <TrashDropOverlay label={actions.config.strings.dropToTrash} /> : null}
      <button
        type="button"
        data-chlorofil-card={node.id}
        data-layout-item={selected !== undefined ? node.id : undefined}
        aria-label={o.label}
        aria-disabled={o.openWhy !== null ? "true" : undefined}
        title={o.openWhy ?? undefined}
        aria-description={o.openWhy ?? undefined}
        {...o.menuTriggers}
        onClick={o.onClick}
        className={cardIconButton}
      >
        <IconViewHost
          node={node}
          className={ICON_VIEW_BOX}
          fallback={
            <span data-chlorofil-card={node.id} data-size="icon" className={ICON_VIEW_BOX}>
              <span data-icon-box="" className={cn(cardIconBox, o.trashing && dangerIcon)}>
                <Icon size={20} />
              </span>
              <span className={cardIconText} title={iconTooltip(o.shown, node.title)}>
                <span className={cardIconClamp}>{node.title}</span>
              </span>
            </span>
          }
        />
        {openGlyph ? (
          <span
            aria-hidden="true"
            data-icon-open=""
            title={o.openWhy ? `${open}: ${o.openWhy}` : open}
            className="absolute right-0 top-0 rounded-sm p-0.5 text-muted-foreground transition-colors group-hover:text-accent-foreground"
          >
            <Maximize2 size={12} />
          </span>
        ) : null}
        <SummaryBadge summary={o.summary} className="absolute left-0 top-0" />
      </button>
    </div>
  );
}
