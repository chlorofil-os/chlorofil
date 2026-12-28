/**
 * A tile's resize handle (spec 05-shell §1.6, DS §2.4.2): the corner grip shell-common
 * `attachTileResize` drives, drawn where the tile resize controller gives it attributes, with the
 * controller's session (each resize one `workspace.card.setTile`). Focusable with Shift+arrow
 * steps only with `tiles.resize.keys`.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createSignal, type JSX, Show } from "solid-js";
import type { CardNode, TileGrid, TileSpan } from "@/core";
import { tileResizeHandle } from "@/shell-common/classes";
import type { SolidShell } from "./shell";
import { TILE_RESIZE_ATTR } from "@/shell-common/tileResize";
import { useTileResizeHandle } from "./tiles";

export function TileResizeHandle(props: {
  shell: SolidShell;
  node: CardNode;
  span: TileSpan;
  grid?: TileGrid | undefined;
}): JSX.Element {
  const [el, setEl] = createSignal<HTMLElement>();
  const handle = useTileResizeHandle(
    props.shell,
    el,
    () => props.node.id,
    () => props.span,
    () => props.grid,
  );
  const attrs = createMemo(() => {
    const given = handle();
    if (!given) return null;
    const { tabindex, ...rest } = given;
    return { ...rest, [TILE_RESIZE_ATTR]: "", tabindex: Number(tabindex) };
  });
  return (
    <Show when={attrs() !== null}>
      <span ref={setEl} {...attrs()} data-no-drag="" class={tileResizeHandle} />
    </Show>
  );
}
