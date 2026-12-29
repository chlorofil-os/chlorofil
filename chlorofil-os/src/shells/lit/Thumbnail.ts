/**
 * A card's tiles, as template functions that show the `DragMark` their owner reads. Leaving, each
 * holds its exit copy.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import {
  type CardNode,
  DEFAULT_TILE_SPAN,
  type DockPosition,
  liveChildren,
  type TileSpan,
  type WorkspaceState,
} from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import {
  cardToolbar,
  dockedTileTitle,
  focusRing,
  tile,
  tileBody,
  tileCount,
  tileFrame,
  tileGridItem,
  tileHeader,
  tileShapeFrame,
  tileTitle,
  nestRing,
  trashRing,
} from "@/shell-common/classes";
import { inSelection } from "@/shell-common/selection";
import { counted, shownNumber, showsCardId } from "@/shell-common/strings";
import { iconSpan } from "./controls";
import {
  type DragMark,
  dragState,
  exitCopy,
  markOf,
  NO_MARK,
  tileDrag,
  trashOverlay,
} from "./drag";
import { ShellElement } from "./element";
import { CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";
import { cardLeading, tileSpanAttrs } from "./tiles";
import { cardMenuTriggers } from "./toolbar";

/**
 * A child of the focused card as a tile (spec 02-card-types §1), numbered `rawNumber` in its
 * parent: its bar, the type's thumbnail view and the resize handle its owner gives. It is a drop
 * target, and a drag source while the card may move or copy.
 */
export function thumbnail(
  shell: LitShell,
  state: WorkspaceState,
  node: CardNode,
  rawNumber: string,
  span: TileSpan,
  handle: unknown = nothing,
  mark: DragMark = NO_MARK,
): TemplateResult {
  const { config } = shell.context;
  const id = node.id;
  const ids = { number: `${id}-tile-number`, title: `${id}-tile-title` };
  const number = shownNumber(config, node, rawNumber);
  const count = liveChildren(node).length;
  const countText =
    count > 0 ? counted(count, config.strings.childCountOne, config.strings.childCount) : "";
  const box = tileSpanAttrs(span);
  const icons = (tileBox: unknown) =>
    html`<chlorofil-lit-icon-grid
      .shell=${shell}
      .parent=${node}
      .parentNumber=${rawNumber}
      .size=${box.size}
      .tile=${tileBox}
    ></chlorofil-lit-icon-grid>`;
  return html`<article
    data-chlorofil-card=${id}
    aria-labelledby=${number ? `${ids.number} ${ids.title}` : ids.title}
    tabindex="-1"
    data-selected=${inSelection(state, id) ? "true" : nothing}
    data-dragging=${mark.dragging ? "true" : nothing}
    class=${cn(
      tile,
      tileFrame,
      tileGridItem,
      tileShapeFrame[box.shape],
      mark.nesting && nestRing,
      mark.trashing && trashRing,
    )}
    data-tile-size=${box.size}
    data-tile-span=${box.span}
    data-tile-shape=${box.shape}
    data-tile-breakpoint=${box.breakpoint ?? nothing}
    style=${box.style}
    ${cardMenuTriggers(shell, id)}
    ${tileDrag(shell, id)}
    ${exitCopy()}
  >
    <header class=${tileHeader}>
      ${cardLeading(shell, state.tree, node, {
        number,
        numberId: ids.number,
        uid: showsCardId(config, node) ? id : undefined,
        subtle: true,
        danger: mark.trashing,
      })}
      <div data-no-drag="" data-tile-title="" class=${tileTitle}>
        <chlorofil-lit-title
          .shell=${shell}
          .node=${node}
          .textId=${ids.title}
        ></chlorofil-lit-title>
      </div>
      ${count > 0
        ? html`<span data-tile-count="" title=${countText} class=${tileCount}
            ><span aria-hidden="true">${count}</span><span class="sr-only">${countText}</span></span
          >`
        : nothing}
      <chlorofil-lit-card-toolbar
        .shell=${shell}
        .node=${node}
        size="thumbnail"
      ></chlorofil-lit-card-toolbar>
    </header>
    <div class=${tileBody[box.size]}>
      <chlorofil-lit-view
        .shell=${shell}
        .node=${node}
        size="thumbnail"
        .tile=${span}
        .icons=${icons}
      ></chlorofil-lit-view>
    </div>
    ${handle} ${mark.trashing ? trashOverlay(config.strings.dropToTrash) : nothing}
  </article>`;
}

const DOCKED_BODY = cn(
  "flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-muted-foreground opacity-70 hover:opacity-100",
  focusRing,
  "focus-visible:ring-inset",
);

/**
 * The docked card's tile in its parent's grid (spec 05-shell §1.4): a placeholder, never a second
 * live view. Its body is the "Show in dock" button, which moves keyboard focus into the dock. It is
 * a drop target, never a drag source.
 */
export function dockedTile(
  shell: LitShell,
  state: WorkspaceState,
  node: CardNode,
  rawNumber: string,
  span: TileSpan,
  mark: DragMark = NO_MARK,
  position: DockPosition = "side",
): TemplateResult {
  const { config } = shell.context;
  const { strings } = config;
  const id = node.id;
  const ids = { title: `${id}-docked-title`, badge: `${id}-docked-badge` };
  const box = tileSpanAttrs(span);
  return html`<article
    data-chlorofil-card=${id}
    data-docked-tile=""
    data-selected=${inSelection(state, id) ? "true" : nothing}
    aria-labelledby=${`${ids.title} ${ids.badge}`}
    tabindex="-1"
    data-tile-size=${box.size}
    data-tile-span=${box.span}
    style=${box.style}
    class=${cn(
      tile,
      tileFrame,
      tileGridItem,
      "bg-muted/40",
      mark.nesting && nestRing,
      mark.trashing && trashRing,
    )}
    ${cardMenuTriggers(shell, id)}
    ${tileDrag(shell, id, { source: false })}
    ${exitCopy()}
  >
    <header class=${tileHeader}>
      ${cardLeading(shell, state.tree, node, {
        number: shownNumber(config, node, rawNumber),
        uid: showsCardId(config, node) ? id : undefined,
        subtle: true,
        danger: mark.trashing,
      })}
      <span id=${ids.title} data-tile-title="" class=${dockedTileTitle}>${node.title}</span>
      <div class=${cardToolbar(true)}>
        <chlorofil-lit-card-menu-button
          .shell=${shell}
          .cardId=${id}
          .size=${"xs"}
        ></chlorofil-lit-card-menu-button>
      </div>
    </header>
    <button
      type="button"
      class=${DOCKED_BODY}
      aria-label=${strings.showInDock}
      @click=${() => {
        shell.actions.focus(id);
      }}
    >
      ${iconSpan(
        { name: position === "bottom" ? "panel-bottom" : "panel-right" },
        24,
        "",
        shell.iconResolver,
      )}
      <span
        id=${ids.badge}
        class="rounded-full border border-border px-2 py-0.5 text-xs font-medium"
        >${strings.docked}</span
      >
    </button>
    ${mark.trashing ? trashOverlay(strings.dropToTrash) : nothing}
  </article>`;
}

/** One thumbnail tile outside a tile grid (a board lane, a bin's grid). */
export class LitThumbnail extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    node: { attribute: false },
    number: { attribute: false },
    span: { attribute: false },
  };

  declare shell: LitShell;
  declare node: CardNode;
  declare number: string;
  declare span: TileSpan | undefined;
  private state: WorkspaceController<WorkspaceState> | undefined;
  private drag: ReturnType<typeof dragState> | undefined;

  constructor() {
    super();
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    this.state ??= new WorkspaceController(this, this.shell.context.store, (now) => now);
    this.drag ??= dragState(this, this.shell);
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    if (!state) return nothing;
    return thumbnail(
      this.shell,
      state,
      this.node,
      this.number,
      this.span ?? DEFAULT_TILE_SPAN,
      nothing,
      markOf(this.drag?.value, this.node.id),
    );
  }
}
