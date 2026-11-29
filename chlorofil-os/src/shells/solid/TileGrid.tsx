/**
 * A grid of child tiles (decisions 211, 212, 218, DS §2.4.2), as the React shell's `TileGrid`:
 * the container's grid geometry and packing over the mount's, each tile a `CardThumbnail` at the
 * span `tileSpansIn` resolves for it, fitted to the columns the grid has (measured). The docked
 * card's tile is its placeholder, `DockedTile` (spec 05-shell §1.4). A tile keeps keyboard focus
 * when a reorder moves its node (tiles.ts `useKeptFocus`).
 *
 * @jsxImportSource solid-js
 */
import { createSignal, type JSX, Match, Switch } from "solid-js";
import { type CardNode, DEFAULT_TILE_SPAN, type TileGrid as Grid } from "@/core";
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
  const spanAt = (i: number) => tiles.spans[i] ?? DEFAULT_TILE_SPAN;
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
