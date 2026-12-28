/**
 * A grid of child tiles (decisions 181, 211, 212, 215, DS §2.4.2), `<chlorofil-lit-tile-grid>`, as
 * the Solid shell's `TileGrid`, `CardThumbnail`, `TileResizeHandle` and their tiles.ts parts: the
 * container's grid geometry and packing over the mount's, each tile at the span `tileSpansIn`
 * resolves for the columns the grid has (measured). Each tile is an `<article>` keyed by card id
 * (`repeat`), the grid's own child: one bar (type icon, subtle number, summary badge,
 * the title, the rollup count), the type's thumbnail view (`<chlorofil-lit-view>`) as its body
 * with `ctx.tile` its span and view box and the shell's child icons when the view asks
 * (`<chlorofil-lit-icon-grid>`), and the corner resize handle where the tile resize controller
 * gives one, attached to the controller's session while it is rendered. Its box follows its span
 * (`data-tile-span`, `data-tile-size`); a card in the multi-selection is `data-selected`. A tile
 * that a reorder moves keeps keyboard focus. The tile's bar ends with its card toolbar
 * (`<chlorofil-lit-card-toolbar>`, thumbnail), and the tile carries every card-menu entry point
 * (toolbar.ts `cardMenuTriggers`). The docked card's tile is its placeholder
 * (Thumbnail.ts `dockedTile`). Each tile shows the drag it takes part in (drag.ts `markOf`) and
 * holds its exit copy as it leaves.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { ref } from "lit/directives/ref.js";
import { repeat } from "lit/directives/repeat.js";
import {
  type CardNode,
  DEFAULT_TILE_SPAN,
  selectDockSlot,
  type ResolvedTile,
  type TileGrid as Grid,
  type WorkspaceState,
} from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { tileGrid, tileGridPacking, tileResizeHandle } from "@/shell-common/classes";
import { attachTileResize, TILE_RESIZE_ATTR } from "@/shell-common/tileResize";
import {
  gridFit,
  gridPacking,
  gridStyleOf,
  type GridMeasure,
  observeGridMeasure,
  tileGridFor,
  tileSpansIn,
} from "@/shell-common/tiles";
import { dragState, markOf } from "./drag";
import { styleText } from "@/shell-common/styleText";
import { attrs, ShellElement } from "./element";
import { Attachments, CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";
import { dockedTile, thumbnail } from "./Thumbnail";

export class LitTileGrid extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    grid: { attribute: false },
    nodes: { attribute: false },
    numberOf: { attribute: false },
    gridClass: { attribute: false },
    measure: { state: true },
  };

  declare shell: LitShell;
  declare grid: Grid;
  declare nodes: readonly CardNode[];
  declare numberOf: (node: CardNode) => string;
  declare gridClass: string | undefined;
  declare measure: GridMeasure | undefined;
  protected state: WorkspaceController<WorkspaceState> | undefined;
  protected drag: ReturnType<typeof dragState> | undefined;
  private readonly handles = new Attachments();
  protected readonly spans = new Map<string, ResolvedTile>();
  private shownGrid: Grid | undefined;
  private observed: HTMLElement | undefined;
  private stopColumns: (() => void) | undefined;
  private focused: HTMLElement | null = null;

  constructor() {
    super();
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    this.ensureControllers();
    super.connectedCallback();
  }

  /** The store, dock and drag bindings, made once `shell` is set (before the first render). */
  private ensureControllers(): void {
    const shell = this.shell as LitShell | undefined;
    if (this.state || !shell) return;
    this.state = new WorkspaceController(this, shell.context.store, (now) => now);
    this.drag = dragState(this, shell);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopColumns?.();
    this.stopColumns = undefined;
    this.observed = undefined;
  }

  /** The grid as its tiles' handles see it: the same object while layout, options and dock keep. */
  protected gridNow(): Grid {
    const { layout, options, docked } = this.grid;
    const was = this.shownGrid;
    const next = tileGridFor(layout, options, docked, this.measure?.breakpoint);
    if (
      was?.layout === layout &&
      was.options === options &&
      !!was.docked === !!docked &&
      was.breakpoint === next.breakpoint
    ) {
      return was;
    }
    this.shownGrid = next;
    return this.shownGrid;
  }

  protected override willUpdate(): void {
    this.ensureControllers();
    const active = document.activeElement;
    this.focused = active instanceof HTMLElement && this.contains(active) ? active : null;
  }

  protected override updated(): void {
    const el = this.querySelector<HTMLElement>(":scope > [data-tile-grid]");
    if (el && el !== this.observed) {
      this.stopColumns?.();
      this.observed = el;
      this.stopColumns = observeGridMeasure(el, this.shell.context.config.tiles, (m) => {
        queueMicrotask(() => {
          const was = this.measure;
          if (was?.columns !== m.columns || was.breakpoint !== m.breakpoint) this.measure = m;
        });
      });
    }
    const was = this.focused;
    this.focused = null;
    if (was?.isConnected && this.contains(was) && document.activeElement !== was) {
      was.focus({ preventScroll: true });
    }
  }

  /** The resize handle of `node`'s tile, attached to the controller's session while rendered. */
  protected handle(
    node: CardNode,
    span: ResolvedTile,
    grid: Grid,
  ): TemplateResult | typeof nothing {
    const given = this.shell.tileResize.handle(node.id, span, grid);
    if (!given) return nothing;
    const id = node.id;
    const attach = this.handles.ref(id, (el) =>
      attachTileResize(
        el,
        this.shell.tileResize.session({
          id,
          frame: () => el.parentElement,
          span: () => this.spans.get(id) ?? DEFAULT_TILE_SPAN,
          grid: () => this.shownGrid,
        }),
      ),
    );
    return html`<span
      ${ref(attach)}
      ${attrs({ ...given, [TILE_RESIZE_ATTR]: "" })}
      data-no-drag=""
      class=${tileResizeHandle}
    ></span>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    if (!state) return nothing;
    const { tiles } = this.shell.context.config;
    const grid = this.gridNow();
    const drag = this.drag?.value;
    const packing = gridPacking(tiles, grid.options);
    const spans = tileSpansIn(this.nodes, tiles, grid, this.measure?.columns);
    this.spans.clear();
    this.nodes.forEach((node, i) => {
      this.spans.set(node.id, spans[i] ?? DEFAULT_TILE_SPAN);
    });
    return html`<div
      data-tile-grid=""
      data-packing=${packing}
      data-fit=${gridFit(tiles, grid.options)}
      class=${cn(this.gridClass ?? tileGrid, tileGridPacking[packing])}
      style=${styleText(gridStyleOf(grid.options))}
    >
      ${repeat(
        this.nodes,
        (node) => node.id,
        (node) => {
          const span = this.spans.get(node.id) ?? DEFAULT_TILE_SPAN;
          const number = this.numberOf(node);
          const mark = markOf(drag, node.id);
          const slot = selectDockSlot(state, node.id);
          return slot
            ? dockedTile(this.shell, state, node, number, span, mark, slot)
            : thumbnail(this.shell, state, node, number, span, this.handle(node, span, grid), mark);
        },
      )}
    </div>`;
  }
}
