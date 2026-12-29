/** The Lit shell's tile parts, as template functions; the rules are shell-common's and core's. */
import { html, nothing, type TemplateResult } from "lit";
import {
  type CardNode,
  selectSummary,
  type Summary,
  type ThumbnailSize,
  BASE_BREAKPOINT,
  type ResolvedTile,
  type TileShape,
  tileSizeClass,
} from "@/core";
import { cn } from "@/lib/cn";
import {
  badge,
  badgeTone,
  cardIconBox,
  cardIconButton,
  cardIconCell,
  cardIconClamp,
  cardIconText,
  cardPreviewButton,
  cardPreviewCell,
  cardPreviewIcon,
  cardPreviewOpen,
  cardPreviewRow,
  cardPreviewRowButton,
  cardPreviewTableRow,
  cardPreviewTitle,
  cardPreviewTitleCell,
  childDangerRing,
  childNestRing,
  dangerIcon,
  dragSourceFade,
  focusRing,
  layoutIconSelected,
  summaryBadge,
  summaryBadgeTone,
  tileNumber,
} from "@/shell-common/classes";
import { ICON_VIEW_BOX } from "@/shell-common/cardViewParts";
import { type ChildIcon, openChild } from "@/shell-common/childIcons";
import { typeIconRef } from "@/shell-common/icons";
import { localDateTime, shortWhen, typeNameOf } from "@/shell-common/strings";
import { tileSpanStyleOf } from "@/shell-common/tiles";
import { badgeOf } from "@/shell-common/typeEntries";
import { type DragMark, NO_MARK, tileDrag, trashOverlay } from "./drag";
import { styleText } from "@/shell-common/styleText";
import { icon } from "./element";
import type { LitShell } from "./shell";
import { cardMenuTriggers } from "./toolbar";

/** A tile frame's attributes from its span; `breakpoint` is undefined at `base`. */
export function tileSpanAttrs(span: ResolvedTile): {
  readonly size: ThumbnailSize;
  readonly span: string;
  readonly style: string;
  readonly shape: TileShape;
  readonly breakpoint: string | undefined;
} {
  const breakpoint = span.breakpoint;
  return {
    size: tileSizeClass(span),
    span: `${span.cols}x${span.rows}`,
    style: styleText(tileSpanStyleOf(span)),
    shape: span.shape ?? "rect",
    breakpoint: breakpoint && breakpoint !== BASE_BREAKPOINT ? breakpoint : undefined,
  };
}

/** A card's summary badge (spec 05-shell §4.11), its text also the tooltip; nothing without one. */
export function summaryBadgeOf(summary: Summary, extra?: string): TemplateResult | typeof nothing {
  const shown = badgeOf(summary);
  if (!shown) return nothing;
  return html`<span
    data-summary-badge=""
    title=${shown.text}
    class=${cn(summaryBadge, summaryBadgeTone[shown.tone], extra)}
    >${shown.text}</span
  >`;
}

interface LeadingOptions {
  readonly number: string;
  readonly numberId?: string | undefined;
  readonly uid?: string | undefined;
  readonly subtle?: boolean;
  /** A drop would move the dragged card to it, the trash: the icon in the danger tone. */
  readonly danger?: boolean;
}

/**
 * A card's type icon, number and summary badge, leading its thumbnail bar (`subtle`) and its full
 * title bar.
 */
export function cardLeading(
  shell: LitShell,
  tree: CardNode,
  node: CardNode,
  { number, numberId, uid, subtle = false, danger = false }: LeadingOptions,
): TemplateResult {
  return html`<div class="flex shrink-0 items-center gap-2">
    <span
      aria-hidden="true"
      class="contents"
      ${icon(
        typeIconRef(node),
        20,
        cn("shrink-0", danger ? "text-destructive" : "text-muted-foreground"),
        shell.iconResolver,
      )}
    ></span>
    ${number
      ? html`<span
          id=${numberId ?? nothing}
          title=${uid ?? nothing}
          data-card-number=""
          class=${subtle ? tileNumber : cn(badge, badgeTone.default)}
          >${number}</span
        >`
      : nothing}
    ${summaryBadgeOf(selectSummary(tree, node.id))}
  </div>`;
}

/** The corner Open glyph, with `chrome.openGlyph` only. */
function openGlyph(shell: LitShell, title: string, cls: string): TemplateResult | typeof nothing {
  if (!shell.context.config.chrome.openGlyph) return nothing;
  return html`<span aria-hidden="true" data-icon-open="" title=${title} class=${cls}
    ><span
      aria-hidden="true"
      class="contents"
      ${icon({ name: "maximize-2" }, 12, "", shell.iconResolver)}
    ></span
  ></span>`;
}

/**
 * One card icon, in a thumbnail and as an `item` of the `icons` layout. The whole cell is the Open
 * button, a drop target, and a drag source while the card may move or copy.
 */
export function iconCell(
  shell: LitShell,
  child: ChildIcon,
  item = false,
  selected = false,
  mark: DragMark = NO_MARK,
): TemplateResult {
  const { strings } = shell.context.config;
  const id = child.node.id;
  const fallback = html`<span data-chlorofil-card=${id} data-size="icon" class=${ICON_VIEW_BOX}>
    <span data-icon-box="" class=${cn(cardIconBox, mark.trashing && dangerIcon)}
      ><span
        aria-hidden="true"
        class="contents"
        ${icon(typeIconRef(child.node), 20, "", shell.iconResolver)}
      ></span
    ></span>
    <span class=${cardIconText} title=${child.tooltip}
      ><span class=${cardIconClamp}>${child.node.title}</span></span
    >
  </span>`;
  return html`<div
    data-selected=${selected ? "true" : nothing}
    class=${cn(
      cardIconCell,
      focusRing,
      item && layoutIconSelected,
      mark.dragging && dragSourceFade,
      mark.nesting && childNestRing,
      mark.trashing && cn("relative", childDangerRing),
    )}
    ${tileDrag(shell, id)}
  >
    ${mark.trashing ? trashOverlay(strings.dropToTrash) : nothing}
    <button
      type="button"
      data-chlorofil-card=${id}
      data-layout-item=${item ? id : nothing}
      aria-label=${child.label}
      aria-disabled=${child.openWhy !== null ? "true" : nothing}
      title=${child.openWhy ?? nothing}
      aria-description=${child.openWhy ?? nothing}
      class=${cardIconButton}
      ${cardMenuTriggers(shell, id)}
      @click=${(event: MouseEvent) => {
        openChild(shell, child, event);
      }}
    >
      <chlorofil-lit-icon-view
        .shell=${shell}
        .node=${child.node}
        .boxClass=${ICON_VIEW_BOX}
        .fallback=${fallback}
      ></chlorofil-lit-icon-view>
      ${openGlyph(
        shell,
        child.openWhy ? `${strings.open}: ${child.openWhy}` : strings.open,
        "absolute right-0 top-0 rounded-sm p-0.5 text-muted-foreground transition-colors group-hover:text-accent-foreground",
      )}
      ${summaryBadgeOf(child.summary, "absolute left-0 top-0")}
    </button>
  </div>`;
}

/**
 * A child's row in a thumbnail's child preview: one Open button, or as a `table` row a `<tr>` whose
 * title cell's Open button covers the row. The row is a drop target whose top and bottom edges
 * reorder and whose middle nests, and a drag source while the card may move or copy.
 */
export function previewRow(
  shell: LitShell,
  child: ChildIcon,
  table: boolean,
  mark: DragMark = NO_MARK,
): TemplateResult {
  const { strings } = shell.context.config;
  const node = child.node;
  const frameState = cn(
    mark.dragging && dragSourceFade,
    mark.nesting && childNestRing,
    mark.trashing && cn("relative", childDangerRing),
  );
  const overlay = mark.trashing ? trashOverlay(strings.dropToTrash) : nothing;
  const open = (event: MouseEvent) => {
    openChild(shell, child, event);
  };
  const button = (classes: string, content: unknown) =>
    html`<button
      type="button"
      data-chlorofil-card=${node.id}
      aria-label=${child.label}
      aria-disabled=${child.openWhy !== null ? "true" : nothing}
      title=${child.openWhy ?? child.tooltip}
      aria-description=${child.openWhy ?? nothing}
      class=${classes}
      ${cardMenuTriggers(shell, node.id)}
      @click=${open}
    >
      ${content}
    </button>`;
  if (table) {
    return html`<tr
      class=${cn(cardPreviewTableRow, frameState)}
      ${tileDrag(shell, node.id, { axis: "y" })}
    >
      <td class=${cardPreviewTitleCell}>${overlay}${button(cardPreviewRowButton, node.title)}</td>
      <td class=${cardPreviewCell}>${typeNameOf(strings, node.type)}</td>
      <td class=${cardPreviewCell} title=${localDateTime(node.updatedAt)}>
        ${shortWhen(node.updatedAt) || "—"}
      </td>
    </tr>`;
  }
  return html`<div
    class=${cn(cardPreviewRow, frameState)}
    ${tileDrag(shell, node.id, { axis: "y" })}
  >
    ${overlay}
    ${button(
      cardPreviewButton,
      html`<span class=${cn(cardPreviewIcon, mark.trashing && dangerIcon)}
          ><span
            aria-hidden="true"
            class="contents"
            ${icon(typeIconRef(node), 16, "", shell.iconResolver)}
          ></span
        ></span>
        <span class=${cardPreviewTitle}>${node.title}</span>
        ${summaryBadgeOf(child.summary)} ${openGlyph(shell, strings.open, cardPreviewOpen)}`,
    )}
  </div>`;
}
