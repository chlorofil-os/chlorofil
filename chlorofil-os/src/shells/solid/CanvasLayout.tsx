/**
 * The `canvas` layout (decisions 254–256, spec 05-shell §1.7), as the React shell's
 * `CanvasLayout`: each child's thumbnail in a `data-canvas-item` frame at its cell, with a move
 * handle where it can be moved. Model and behaviour are shell-common's (`canvas.ts`).
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, onCleanup, onMount, Show } from "solid-js";
import {
  type CardLayoutOptions,
  type CardNode,
  selectDisplayNumber,
  type WorkspaceState,
} from "@/core";
import { canvasFrame, canvasItem, canvasMoveHandle } from "@/shell-common/classes";
import {
  attachCanvas,
  canvasHandleAttrs,
  canvasItemAttrs,
  canvasItemStyle,
  canvasModel,
  canvasMovable,
} from "@/shell-common/canvas";
import { CardThumbnail } from "./CardThumbnail";
import { KeyedFor } from "./dom";
import type { SolidShell } from "./shell";

export function CanvasLayout(props: {
  shell: SolidShell;
  state: WorkspaceState;
  nodes: readonly CardNode[];
  options: CardLayoutOptions | undefined;
}): JSX.Element {
  const { shell } = props;
  const { registry, config } = shell.context;
  const model = createMemo(() => canvasModel(props.nodes, config.tiles, props.options));
  let el: HTMLDivElement | undefined;
  onMount(() => {
    if (el) onCleanup(attachCanvas(el, { registry, strings: config.strings }));
  });
  return (
    <div
      ref={(node) => (el = node)}
      data-canvas=""
      data-tile-grid=""
      class={canvasFrame}
      style={model().style}
    >
      <KeyedFor each={model().tiles} by={(tile) => tile.node.id}>
        {(tile) => (
          <div
            {...canvasItemAttrs(tile().placement)}
            class={canvasItem}
            style={canvasItemStyle(tile().placement)}
          >
            <CardThumbnail
              shell={shell}
              node={tile().node}
              number={selectDisplayNumber(props.state.tree, tile().node.id)}
              cols={tile().placement.span.cols}
              rows={tile().placement.span.rows}
              grid={model().grid}
            />
            <Show when={canvasMovable(registry, tile().node.id)}>
              <button
                {...canvasHandleAttrs(config.strings, tile().node.title, tile().placement)}
                class={canvasMoveHandle}
              />
            </Show>
          </div>
        )}
      </KeyedFor>
    </div>
  );
}
