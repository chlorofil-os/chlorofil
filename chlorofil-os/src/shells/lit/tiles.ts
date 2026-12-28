/**
 * The Lit shell's tile parts (decisions 181, 189, 209, 211–215, DS §2.4.2, spec 05-shell §4.11),
 * as the Solid shell's tiles.ts, `CardLeading`, `SummaryBadge`, `CardIconCell` and `PreviewRow`:
 * template functions the stage, tile grid, icon grid and layouts render. A card's type icon,
 * number and summary badge leading a bar; a
 * child's icon (`childIconOf`: "Open <number> <title> <badge>", Open's refusal) as an icon cell or
 * a preview row (`list`, `table`), whose Open zooms in from the clicked element through the stage
 * controller (`openChild`), and which opens its card menu (toolbar.ts `cardMenuTriggers`); icon
 * cells and rows are drag sources and drop targets (drag.ts `tileDrag`, rows on the `y` axis),
 * showing the `DragMark` their owner reads; a tile frame's attributes from its span. The rules are
 * shell-common's and core's.
 */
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
import { typeIconRef } from "@/shell-common/icons";
import {
  iconTooltip,
  localDateTime,
  shortWhen,
  shownNumber,
  typeNameOf,
} from "@/shell-common/strings";
import { tileSpanStyleOf } from "@/shell-common/tiles";
import { badgeOf } from "@/shell-common/typeEntries";
import { type DragMark, NO_MARK, tileDrag, trashOverlay } from "./drag";
import { styleText } from "@/shell-common/styleText";
import { icon } from "./element";
import type { LitShell } from "./shell";
import { cardMenuTriggers } from "./toolbar";

/**
 * A tile frame's size class, span, the span's custom properties, its shape and its breakpoint
 * (undefined at `base`; decisions 258, 260).
 */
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

/** A card's summary badge: its text and tone, the text also its tooltip; nothing without one. */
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

/** What `cardLeading` shows besides the card. */
interface LeadingOptions {
  readonly number: string;
  readonly numberId?: string | undefined;
  readonly uid?: string | undefined;
  readonly subtle?: boolean;
  /** A drop would move the dragged card to it, the trash: the icon in the danger tone. */
  readonly danger?: boolean;
}

/** A card's type icon, number (outline, or the subtle tile number) and summary badge. */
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
 * Card `node`'s icon, numbered `number` in the tree (shown by `chrome` and the type's `display`).
 */
export function childIconOf(
  shell: LitShell,
  tree: CardNode,
  node: CardNode,
  number: string,
): ChildIcon {
  const { config } = shell.context;
  const shown = shownNumber(config, node, number);
  const summary = selectSummary(tree, node.id);
  const text = badgeOf(summary)?.text ?? "";
  return {
    node,
    number: shown,
    label: [config.strings.open, shown, node.title, text].filter(Boolean).join(" "),
    tooltip: iconTooltip(shown, node.title),
    openWhy: shell.openWhy(node),
    summary,
  };
}

/** A click on a child's Open control: zooms in from the clicked element unless Open is refused. */
function openChild(shell: LitShell, child: ChildIcon, event: MouseEvent): void {
  event.stopPropagation();
  if (child.openWhy !== null) return;
  const from = event.currentTarget instanceof Element ? event.currentTarget : undefined;
  shell.stage.open(child.node.id, from);
}

/** The corner Open glyph (decision 208), with `chrome.openGlyph` only. */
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
 * One card icon (spec 02-card-types §1, 05-shell §6.1), as the Solid shell's `CardIconCell`: the
 * whole cell the one Open button; inside it the type's own icon view (`<chlorofil-lit-icon-view>`)
 * or the shell's default icon. As a layout item (`item`) the button is `data-layout-item` and the
 * cell `data-selected` while its card is in the multi-selection.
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

/** A child's row in a thumbnail's `list` or `table` preview (decision 189), as `PreviewRow`. */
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
