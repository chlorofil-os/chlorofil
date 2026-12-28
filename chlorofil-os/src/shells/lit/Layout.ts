/**
 * A shell-owned layout of a set of cards (spec 03-views §3, decision 154, 10-shell-conformance
 * §3.6), what `ctx.mountLayout` renders in the Lit shell, `<chlorofil-lit-layout>`, as the Solid
 * shell's `CardLayout`, `LayoutItems`, `LayoutRows`, `LayoutRow`, `LayoutBoard`,
 * `LayoutTimeline` and `BulkBar`: the frame (`data-layout`, `data-layout-owner`,
 * `data-layout-count`) over the items of the spec (shell-common `layoutSource`; the card's
 * children or its query's matches). `grid`: the non-leaf items as a grid of thumbnails
 * (`<chlorofil-lit-tile-grid>`, numbered as the tree numbers them; a bin's items as `data-bin-tile`
 * thumbnails captioned with their facts, decision 198), the leaf cards as rows under it (decision
 * 156); on the stage the card's own grid mounts the first `tileLimit` tiles (a zoom's first
 * render, spec 05-shell §10), in the dock (`docked`) the dock's one column. `icons`: every item an
 * icon cell (decision 209). `canvas`: `<chlorofil-lit-canvas>` (decision 254), leaf rows under
 * it. `list`: rows in a multi-selectable listbox named by the owner, each an
 * `option` (`data-layout-item`, a shell frame `data-chlorofil-card`) with type icon, title (its
 * Open button), summary badge and the summary line, or a leaf's thumbnail view; a query's match
 * shows its location, a bin item its facts; the card menu from `⋮`, right-click, Shift+F10 and
 * long-press. `table`: `<chlorofil-lit-layout-table>`. `board`: a lane (`data-lane`) per value of
 * `by` with its count, each item a one-column thumbnail (decision 211); dropping a tile on another
 * lane calls its type's `dropAction` (layoutState.ts `LayoutDrop`). `calendar`:
 * `<chlorofil-lit-layout-calendar>`. `timeline`: a row per card with a `start`, its bar placed in
 * the range of all bars, opening its card. With `group`, a `data-layout-group` section per group
 * under its heading. Above them, while some items are selected, the bulk bar (`data-bulk-bar`, a
 * `toolbar` with the count as a polite live line and the `bulkItems`, a refused one
 * `aria-disabled` with its reason). Ctrl/Cmd- and Shift-clicks on any item select before the item
 * sees them (decision 201), in the layout's drawn order (`layoutOrder`); the selection controller
 * is started with the element (layoutState.ts `LayoutSelection`).
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import {
  type CardId,
  type CardNode,
  childNumber,
  type IconRef,
  type LayoutSpec,
  liveIndexOf,
  selectDisplayNumber,
  selectNode,
  selectReadOnly,
  type WorkspaceState,
} from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { binDetails } from "@/shell-common/binFacts";
import { canvasOptions } from "@/shell-common/canvas";
import { childIconOf } from "@/shell-common/childIcons";
import {
  binTileGrid,
  boardLane,
  boardLaneCount,
  boardLanes,
  bulkBar,
  bulkButton,
  dockGrid,
  layoutFrame,
  layoutGroupHeading,
  layoutIconGrid,
  layoutRow,
  layoutRows,
  layoutRowTitle,
  tabsLayoutFrame,
  tileGrid,
  timelineBar,
  timelineTrack,
} from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import { selectableRow } from "@/shell-common/layoutEvents";
import {
  boardLanes as lanesOf,
  type LayoutItem,
  layoutOrder,
  layoutSource,
  layoutValue,
  tableColumns,
  timeline,
  undatedText,
  valueText,
} from "@/shell-common/layouts";
import { bulkItems, inSelection, layoutItemAt, selectedText } from "@/shell-common/selection";
import { tileGridFor, tileSpanIn } from "@/shell-common/tiles";
import { iconSpan } from "./controls";
import { dragState, markOf } from "./drag";
import { styleText } from "@/shell-common/styleText";
import { ShellElement } from "./element";
import { LayoutDrop, LayoutSelection } from "./layoutState";
import { CardTypesRevision, toolsListen } from "./reactive";
import type { LitShell } from "./shell";
import { iconCell, summaryBadgeOf } from "./tiles";
import { cardMenuTriggers } from "./toolbar";

export class LitLayout extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    ownerId: { attribute: false },
    spec: { attribute: false },
    docked: { attribute: false },
    tileLimit: { attribute: false },
  };

  declare shell: LitShell;
  declare ownerId: string;
  declare spec: LayoutSpec;
  declare docked: boolean | undefined;
  declare tileLimit: number | undefined;
  private state: WorkspaceController<WorkspaceState> | undefined;
  private selection: LayoutSelection | undefined;
  private drop: LayoutDrop | undefined;
  private drag: ReturnType<typeof dragState> | undefined;

  constructor() {
    super();
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    if (!this.state) {
      this.state = new WorkspaceController(this, this.shell.context.store, (now) => now);
      this.selection = new LayoutSelection(this, this.shell);
      this.drop = new LayoutDrop(this, this.shell);
      this.drag = dragState(this, this.shell);
      toolsListen(this, this.shell.context.registry);
    }
    super.connectedCallback();
  }

  /** The number of `node` as an item of this layout: its place among the owner's children. */
  private readonly numberOf = (node: CardNode): string => {
    const tree = this.state?.value.tree;
    if (!tree) return "";
    const owner = selectNode(tree, this.ownerId);
    const index = owner ? liveIndexOf(owner, node) : -1;
    return index < 0
      ? selectDisplayNumber(tree, node.id)
      : childNumber(selectDisplayNumber(tree, this.ownerId), index);
  };

  private readonly onClickCapture = {
    capture: true,
    handleEvent: (event: MouseEvent) => {
      const root = event.currentTarget;
      const selection = this.selection;
      if (!(root instanceof Element) || !selection) return;
      const id = layoutItemAt(event.composedPath(), root, selection.ordered);
      if (id !== undefined) selection.events.onItemClick(event, id);
    },
  };

  private bulk(state: WorkspaceState, ids: readonly CardId[]): TemplateResult {
    const shell = this.shell;
    const { registry, config } = shell.context;
    const items = bulkItems(registry, config.strings, state, ids, {
      openPicker: shell.actions.openPicker,
    });
    return html`<div
      role="toolbar"
      aria-label=${config.strings.bulkActions}
      data-bulk-bar=""
      class=${bulkBar}
    >
      <span role="status" aria-live="polite" class="font-medium"
        >${selectedText(config.strings, ids.length)}</span
      >
      ${repeat(
        items,
        (item) => item.key,
        (item) => {
          const ref: IconRef = typeof item.icon === "string" ? { name: item.icon } : item.icon;
          return html`<button
            type="button"
            data-bulk=${item.key}
            aria-disabled=${item.disabledReason !== null ? "true" : nothing}
            title=${item.disabledReason ?? nothing}
            aria-description=${item.disabledReason ?? nothing}
            class=${bulkButton}
            @click=${() => {
              if (item.disabledReason === null) item.onSelect();
            }}
          >
            ${iconSpan(ref, 14, "", shell.iconResolver)} ${item.label}
          </button>`;
        },
      )}
    </div>`;
  }

  private row(state: WorkspaceState, item: LayoutItem, query: boolean): TemplateResult {
    const shell = this.shell;
    const selection = this.selection;
    const { strings } = shell.context.config;
    const id = item.id;
    const view = selection?.view();
    const selected = view?.selected.includes(id) ?? false;
    const open = () => {
      shell.actions.focus(id);
    };
    const handlers = selection ? selectableRow(selection.events, () => id, open) : undefined;
    const line = item.read.summary.text ?? item.read.summary.status?.label ?? "";
    const facts = item.bin ? binDetails(strings, item.bin.item, item.bin.archive) : "";
    return html`<div
      role="option"
      aria-selected=${selected ? "true" : "false"}
      data-layout-item=${id}
      data-query-item=${query ? id : nothing}
      data-chlorofil-card=${id}
      data-leaf=${item.leaf ? "" : nothing}
      data-readonly=${selectReadOnly(state, id) ? "" : nothing}
      tabindex=${view?.active === id ? 0 : -1}
      class=${layoutRow(selected)}
      ${cardMenuTriggers(shell, id)}
      @focus=${handlers?.focus}
      @keydown=${handlers?.keydown}
    >
      ${iconSpan(
        typeIconRef(item.node),
        16,
        "mt-0.5 shrink-0 text-muted-foreground",
        shell.iconResolver,
      )}
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <div class="flex min-w-0 items-center gap-2">
          <button
            type="button"
            tabindex="-1"
            class=${layoutRowTitle}
            @click=${(event: MouseEvent) => {
              event.stopPropagation();
              open();
            }}
          >
            ${item.read.meta.title}
          </button>
          ${summaryBadgeOf(item.read.summary)}
        </div>
        ${query && item.read.location
          ? html`<p class="truncate text-xs text-muted-foreground" title=${item.read.location}>
              ${item.read.location}
            </p>`
          : nothing}
        ${facts
          ? html`<p data-bin-facts="" class="truncate text-xs text-muted-foreground" title=${facts}>
              ${facts}
            </p>`
          : nothing}
        ${item.leaf
          ? html`<div class="flex min-h-0 flex-col text-sm">
              <chlorofil-lit-view
                .shell=${shell}
                .node=${item.node}
                size="thumbnail"
              ></chlorofil-lit-view>
            </div>`
          : line
            ? html`<p class="line-clamp-2 break-words text-xs text-muted-foreground">${line}</p>`
            : nothing}
      </div>
      <chlorofil-lit-card-menu-button
        .shell=${shell}
        .cardId=${id}
        .size=${"xs"}
      ></chlorofil-lit-card-menu-button>
    </div>`;
  }

  private rows(
    state: WorkspaceState,
    items: readonly LayoutItem[],
    label: string,
    query: boolean,
  ): TemplateResult {
    return html`<div
      role="listbox"
      aria-multiselectable="true"
      aria-label=${label}
      class=${layoutRows}
    >
      ${repeat(
        items,
        (item) => item.id,
        (item) => this.row(state, item, query),
      )}
    </div>`;
  }

  private items(
    state: WorkspaceState,
    items: readonly LayoutItem[],
    label: string,
    query: boolean,
    hostGrid: boolean,
    all: readonly LayoutItem[] = items,
  ): unknown {
    const shell = this.shell;
    const spec = this.spec;
    const { strings } = shell.context.config;
    switch (spec.layout) {
      case "grid": {
        const tileItems = items.filter((item) => !item.leaf);
        const leaves = items.filter((item) => item.leaf);
        const inDock = hostGrid && !!this.docked;
        const nodes = tileItems.map((item) => item.node);
        const tiles =
          hostGrid && !this.docked
            ? nodes.slice(0, this.tileLimit ?? Number.POSITIVE_INFINITY)
            : nodes;
        const binned = tileItems.some((item) => item.bin);
        const grid =
          tiles.length === 0
            ? nothing
            : binned
              ? html`<div class=${binTileGrid}>
                  ${repeat(
                    tileItems,
                    (item) => item.id,
                    (item) => {
                      const facts = item.bin
                        ? binDetails(strings, item.bin.item, item.bin.archive)
                        : "";
                      return html`<div data-bin-tile=${item.id} class="flex min-w-0 flex-col gap-1">
                        <chlorofil-lit-thumbnail
                          .shell=${shell}
                          .node=${item.node}
                          .number=${selectDisplayNumber(state.tree, item.id)}
                        ></chlorofil-lit-thumbnail>
                        ${facts
                          ? html`<p
                              data-bin-facts=""
                              class="truncate px-1 text-xs text-muted-foreground"
                              title=${facts}
                            >
                              ${facts}
                            </p>`
                          : nothing}
                      </div>`;
                    },
                  )}
                </div>`
              : html`<chlorofil-lit-tile-grid
                  .shell=${shell}
                  .grid=${tileGridFor(spec.layout, spec.options, inDock)}
                  .nodes=${tiles}
                  .numberOf=${this.numberOf}
                  .gridClass=${inDock ? dockGrid : tileGrid}
                ></chlorofil-lit-tile-grid>`;
        return html`${grid}${leaves.length > 0 ? this.rows(state, leaves, label, query) : nothing}`;
      }
      case "canvas": {
        const leaves = items.filter((item) => item.leaf);
        return html`<chlorofil-lit-canvas
            .shell=${shell}
            .grid=${tileGridFor(spec.layout, canvasOptions(state, this.ownerId, spec))}
            .nodes=${items.filter((item) => !item.leaf).map((item) => item.node)}
            .numberOf=${this.numberOf}
          ></chlorofil-lit-canvas
          >${leaves.length > 0 ? this.rows(state, leaves, label, query) : nothing}`;
      }
      case "icons":
        return html`<div data-layout-icons="" class=${layoutIconGrid}>
          ${repeat(
            items,
            (item) => item.id,
            (item) =>
              iconCell(
                shell,
                childIconOf(shell, state.tree, item.node, selectDisplayNumber(state.tree, item.id)),
                true,
                inSelection(state, item.id),
                markOf(this.drag?.value, item.id),
              ),
          )}
        </div>`;
      case "list":
        return this.rows(state, items, label, query);
      case "table":
        return html`<chlorofil-lit-layout-table
          .shell=${shell}
          .items=${items}
          .columns=${tableColumns(state, all, spec.options, strings, !query)}
          .sort=${this.selection?.sort ?? null}
          .selection=${this.selection}
          .view=${this.selection?.view()}
          .label=${label}
        ></chlorofil-lit-layout-table>`;
      default:
        return nothing;
    }
  }

  private board(state: WorkspaceState, items: readonly LayoutItem[]): TemplateResult {
    const shell = this.shell;
    const { config } = shell.context;
    const options = this.spec.options;
    const drop = this.drop;
    if (drop) {
      drop.state = state;
      drop.options = options;
    }
    const lanes = lanesOf(state, items, options, config.strings);
    const grid = tileGridFor("board", options);
    return html`<div
      data-layout-board=""
      class=${boardLanes}
      @dragstart=${drop?.capture}
      @dragend=${{ capture: true, handleEvent: () => drop?.end() }}
    >
      ${repeat(
        lanes,
        (lane) => lane.key,
        (lane) => {
          const target = drop?.target(lane.key, lane.value);
          return html`<section
            data-lane=${lane.key}
            aria-label=${lane.label}
            class=${boardLane}
            data-drop=${target?.over ? "true" : nothing}
            @dragover=${target?.dragover}
            @dragleave=${target?.dragleave}
            @drop=${target?.drop}
          >
            <h3 class="flex items-center gap-2 text-sm font-semibold text-foreground">
              <span class="min-w-0 truncate">${lane.label}</span>
              <span data-lane-count="" class=${boardLaneCount}>${lane.items.length}</span>
            </h3>
            ${repeat(
              lane.items,
              (item) => item.id,
              (item) =>
                html`<div data-layout-item=${item.id}>
                  <chlorofil-lit-thumbnail
                    .shell=${shell}
                    .node=${item.node}
                    .number=${selectDisplayNumber(state.tree, item.id)}
                    .span=${{ cols: 1, rows: tileSpanIn(item.node, config.tiles, grid, 1).rows }}
                  ></chlorofil-lit-thumbnail>
                </div>`,
            )}
          </section>`;
        },
      )}
    </div>`;
  }

  private timeline(
    state: WorkspaceState,
    items: readonly LayoutItem[],
    selected: readonly CardId[],
  ): TemplateResult {
    const shell = this.shell;
    const { strings } = shell.context.config;
    const options = this.spec.options;
    const line = timeline(state, items, options?.start, options?.end);
    const undated = undatedText(strings, line.undated);
    return html`<div data-layout-timeline="" class="flex flex-col gap-1">
      ${line.bars.length > 0
        ? html`<div class="flex justify-between text-[11px] text-muted-foreground">
            <span>${line.from}</span>
            <span>${line.to}</span>
          </div>`
        : nothing}
      ${repeat(
        line.bars,
        (bar) => bar.item.id,
        (bar) =>
          html`<div class="flex items-center gap-3">
            <span class="w-40 shrink-0 truncate text-sm">${bar.item.read.meta.title}</span>
            <div class=${timelineTrack}>
              <button
                type="button"
                data-layout-item=${bar.item.id}
                data-chlorofil-card=${bar.item.id}
                data-start=${bar.start}
                data-end=${bar.end}
                data-selected=${selected.includes(bar.item.id) ? "true" : nothing}
                title=${`${bar.start} – ${bar.end}`}
                class=${timelineBar}
                style=${styleText({ left: `${bar.left}%`, width: `${bar.width}%` })}
                @click=${() => {
                  shell.actions.focus(bar.item.id);
                }}
              >
                <span class="truncate"
                  >${valueText(state, layoutValue(state, bar.item, { meta: "title" }))}</span
                >
              </button>
            </div>
          </div>`,
      )}
      ${undated ? html`<p class="text-xs text-muted-foreground">${undated}</p>` : nothing}
    </div>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    const selection = this.selection;
    if (!state || !selection) return nothing;
    const shell = this.shell;
    const spec = this.spec;
    const { strings } = shell.context.config;
    const source = layoutSource(state, this.ownerId, spec);
    selection.ordered = layoutOrder(state, source, spec, strings, selection.sort);
    const { selected } = selection.view();
    const label = selectNode(state.tree, this.ownerId)?.title ?? "";
    const query = spec.source !== "children";
    const tabs = spec.layout === "tabs";
    let body: unknown;
    if (tabs) {
      body = html`<chlorofil-lit-tabs-layout
        .shell=${shell}
        .ownerId=${this.ownerId}
        .spec=${spec}
        .docked=${this.docked}
      ></chlorofil-lit-tabs-layout>`;
    } else if (spec.layout === "board") body = this.board(state, source.items);
    else if (spec.layout === "calendar") {
      body = html`<chlorofil-lit-layout-calendar
        .shell=${shell}
        .items=${source.items}
        .selected=${selected}
        .options=${spec.options}
      ></chlorofil-lit-layout-calendar>`;
    } else if (spec.layout === "timeline") body = this.timeline(state, source.items, selected);
    else if (spec.layout !== "canvas" && spec.options?.group) {
      body = repeat(
        source.groups,
        (group) => group.key,
        (group) =>
          html`<section data-layout-group=${group.key} class="flex flex-col gap-2">
            <h3 class=${layoutGroupHeading}>${valueText(state, group.value) || "—"}</h3>
            ${this.items(state, group.items, label, query, false, source.items)}
          </section>`,
      );
    } else body = this.items(state, source.items, label, query, !query);
    return html`<div
      data-layout=${spec.layout}
      data-layout-owner=${this.ownerId}
      data-layout-count=${source.items.length}
      ?data-layout-tabs=${tabs}
      class=${cn(layoutFrame, tabs && tabsLayoutFrame)}
      @click=${this.onClickCapture}
    >
      ${selected.length > 0 ? this.bulk(state, selected) : nothing} ${body}
    </div>`;
  }
}
