/**
 * The `canvas` layout (spec 05-shell §1.7): each child's thumbnail at its cell, with a move handle
 * where it can be moved. Its model and behaviour are canvas.ts's.
 */
import { html, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { selectDockSlot } from "@/core";
import { canvasFrame, canvasItem, canvasMoveHandle } from "@/shell-common/classes";
import {
  attachCanvas,
  canvasHandleAttrs,
  canvasItemAttrs,
  canvasItemStyle,
  canvasModel,
  canvasMovable,
} from "@/shell-common/canvas";
import { markOf } from "./drag";
import { styleText } from "@/shell-common/styleText";
import { attrs } from "./element";
import { dockedTile, thumbnail } from "./Thumbnail";
import { LitTileGrid } from "./TileGrid";

export class LitCanvas extends LitTileGrid {
  private frame: HTMLElement | undefined;
  private stopCanvas: (() => void) | undefined;

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopCanvas?.();
    this.stopCanvas = undefined;
    this.frame = undefined;
  }

  protected override updated(): void {
    super.updated();
    const el = this.querySelector<HTMLElement>(":scope > [data-canvas]");
    if (!el || el === this.frame) return;
    this.stopCanvas?.();
    this.frame = el;
    const { registry, config } = this.shell.context;
    this.stopCanvas = attachCanvas(el, { registry, strings: config.strings });
  }

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    if (!state) return nothing;
    const { registry, config } = this.shell.context;
    const grid = this.gridNow();
    const model = canvasModel(state, this.nodes, config, grid.options);
    const drag = this.drag?.value;
    return html`<div
      data-canvas=""
      data-tile-grid=""
      class=${canvasFrame}
      style=${styleText(model.style)}
    >
      ${repeat(
        model.tiles,
        ({ node }) => node.id,
        ({ node, placement }) => {
          this.spans.set(node.id, placement.span);
          const slot = selectDockSlot(state, node.id);
          const mark = markOf(drag, node.id);
          return html`<div
            ${attrs(canvasItemAttrs(placement))}
            class=${canvasItem}
            style=${styleText(canvasItemStyle(placement))}
          >
            ${slot
              ? dockedTile(this.shell, state, node, this.numberOf(node), placement.span, mark, slot)
              : thumbnail(
                  this.shell,
                  state,
                  node,
                  this.numberOf(node),
                  placement.span,
                  this.handle(node, placement.span, grid),
                  mark,
                )}
            ${canvasMovable(registry, node.id)
              ? html`<button
                  ${attrs(canvasHandleAttrs(config.strings, node.title, placement))}
                  class=${canvasMoveHandle}
                ></button>`
              : nothing}
          </div>`;
        },
      )}
    </div>`;
  }
}
