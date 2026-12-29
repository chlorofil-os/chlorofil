/**
 * A grid of child tiles, each at the span and shape `tileSpansIn` resolves for the columns and
 * breakpoint the grid has. The docked card's tile is its placeholder. A tile keeps keyboard focus
 * when a reorder moves its node.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, type JSX, Match, Switch } from "solid-js";
import { type CardNode, DEFAULT_TILE_SPAN, type ResolvedTile, type TileGrid as Grid } from "@/core";
import { cn } from "@/lib/cn";
import { tileGrid, tileGridPacking } from "@/shell-common/classes";
import { useDockSlots } from "./dock";
import { KeyedFor } from "./dom";
import type { SolidShell } from "./shell";
import { useKeptFocus, useTileGrid } from "./tiles";
import { CardThumbnail } from "./CardThumbnail";
import { DockedTile } from "./DockedTile";

export function TileGrid(props: {
  shell: SolidShell;
  grid: Grid;
  numberOf: (node: CardNode) => string;
  nodes: readonly CardNode[];
  gridClass?: string | undefined;
}): JSX.Element {
  const { shell } = props;
  const [el, setEl] = createSignal<HTMLElement>();
  const tiles = useTileGrid(
    shell,
    el,
    () => props.grid,
    () => props.nodes,
  );
  const spanAt = (i: number): ResolvedTile => tiles.spans[i] ?? DEFAULT_TILE_SPAN;
  const slotOf = useDockSlots(shell);
  useKeptFocus(el, () => props.nodes);
  return (
    <div
      ref={setEl}
      data-tile-grid=""
      data-packing={tiles.packing}
      data-fit={tiles.fit}
      class={cn(props.gridClass ?? tileGrid, tileGridPacking[tiles.packing])}
      style={tiles.style}
    >
      <KeyedFor each={props.nodes} by={(node) => node.id}>
        {(node, i) => {
          const slot = () => slotOf(node().id);
          return (
            <Switch>
              <Match when={slot()}>
                <DockedTile
                  shell={shell}
                  node={node()}
                  number={props.numberOf(node())}
                  cols={spanAt(i()).cols}
                  rows={spanAt(i()).rows}
                  position={slot()}
                />
              </Match>
              <Match when={!slot()}>
                <CardThumbnail
                  shell={shell}
                  node={node()}
                  number={props.numberOf(node())}
                  cols={spanAt(i()).cols}
                  rows={spanAt(i()).rows}
                  shape={spanAt(i()).shape}
                  breakpoint={spanAt(i()).breakpoint}
                  grid={tiles.grid}
                />
              </Match>
            </Switch>
          );
        }}
      </KeyedFor>
    </div>
  );
}
