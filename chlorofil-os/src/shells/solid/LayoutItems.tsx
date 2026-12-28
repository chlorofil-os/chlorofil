/**
 * The items of a `grid`, `icons`, `list` or `table` layout, or of one of its groups (spec
 * 03-views §3.1), for `CardLayout.tsx`. `grid`: the non-leaf items as a grid of thumbnails,
 * numbered as the tree numbers them (a bin's items as `data-bin-tile` thumbnails captioned with
 * their facts, decision 198), the leaf cards as rows under it (decision 156); `hostGrid` is the
 * card's own grid of its children (on the stage, or the dock's one column with `docked`); on the
 * stage it mounts the first `tileLimit` tiles (a zoom's first render, spec 05-shell §10).
 * `icons`: every item a `CardIconCell` (decision 209). `list`: `LayoutRows`. `table`:
 * `LayoutTable`. `canvas`: `CanvasLayout` (decision 254), the leaf rows under it.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, Match, Show, Switch } from "solid-js";
import {
  type CardNode,
  childNumber,
  type LayoutSpec,
  liveIndexOf,
  selectDisplayNumber,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { childIconOf } from "@/shell-common/childIcons";
import { binDetails } from "@/shell-common/binFacts";
import { canvasOptions } from "@/shell-common/canvas";
import { binTileGrid, dockGrid, layoutIconGrid, tileGrid } from "@/shell-common/classes";
import type { LayoutItem, TableColumn } from "@/shell-common/layouts";
import { inSelection } from "@/shell-common/selection";
import { tileGridFor } from "@/shell-common/tiles";
import { CanvasLayout } from "./CanvasLayout";
import { CardIconCell } from "./CardIconCell";
import { CardThumbnail } from "./CardThumbnail";
import { KeyedFor } from "./dom";
import { type LayoutSelection } from "./layouts";
import { LayoutRows } from "./LayoutRows";
import { LayoutTable } from "./LayoutTable";
import type { SolidShell } from "./shell";
import { TileGrid } from "./TileGrid";

export function LayoutItems(props: {
  shell: SolidShell;
  state: WorkspaceState;
  ownerId: string;
  spec: LayoutSpec;
  items: readonly LayoutItem[];
  label: string;
  query?: boolean | undefined;
  selection: LayoutSelection;
  columns?: readonly TableColumn[] | undefined;
  hostGrid?: boolean | undefined;
  docked?: boolean | undefined;
  tileLimit?: number | undefined;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const tileItems = createMemo(() => props.items.filter((item) => !item.leaf));
  const tiles = createMemo(() => {
    const nodes = tileItems().map((item) => item.node);
    return props.hostGrid && !props.docked
      ? nodes.slice(0, props.tileLimit ?? Number.POSITIVE_INFINITY)
      : nodes;
  });
  const leaves = createMemo(() => props.items.filter((item) => item.leaf));
  const binned = createMemo(() => tileItems().some((item) => item.bin));
  const inDock = createMemo(() => !!(props.hostGrid && props.docked));
  const grid = createMemo(() => tileGridFor(props.spec.layout, props.spec.options, inDock()));
  const gridClass = createMemo(() => (inDock() ? dockGrid : tileGrid));
  const numberOf = (node: CardNode) => {
    const { tree } = props.state;
    const owner = selectNode(tree, props.ownerId);
    const index = owner ? liveIndexOf(owner, node) : -1;
    return index < 0
      ? selectDisplayNumber(tree, node.id)
      : childNumber(selectDisplayNumber(tree, props.ownerId), index);
  };
  const factsOf = (item: LayoutItem) =>
    item.bin ? binDetails(strings, item.bin.item, item.bin.archive) : "";
  const iconOf = (item: LayoutItem) =>
    childIconOf(shell, props.state.tree, item.node, selectDisplayNumber(props.state.tree, item.id));

  return (
    <Switch>
      <Match when={props.spec.layout === "grid"}>
        <Show when={tiles().length > 0}>
          <Show
            when={!binned()}
            fallback={
              <div class={binTileGrid}>
                <KeyedFor each={tileItems()} by={(item) => item.id}>
                  {(item) => (
                    <div data-bin-tile={item().id} class="flex min-w-0 flex-col gap-1">
                      <CardThumbnail
                        shell={shell}
                        node={item().node}
                        number={selectDisplayNumber(props.state.tree, item().id)}
                      />
                      <Show when={factsOf(item())}>
                        <p
                          data-bin-facts=""
                          class="truncate px-1 text-xs text-muted-foreground"
                          title={factsOf(item())}
                        >
                          {factsOf(item())}
                        </p>
                      </Show>
                    </div>
                  )}
                </KeyedFor>
              </div>
            }
          >
            <TileGrid
              shell={shell}
              grid={grid()}
              nodes={tiles()}
              numberOf={numberOf}
              gridClass={gridClass()}
            />
          </Show>
        </Show>
        <Show when={leaves().length > 0}>
          <LayoutRows
            shell={shell}
            items={leaves()}
            label={props.label}
            selection={props.selection}
            query={props.query}
          />
        </Show>
      </Match>
      <Match when={props.spec.layout === "canvas"}>
        <CanvasLayout
          shell={shell}
          state={props.state}
          nodes={tileItems().map((item) => item.node)}
          options={canvasOptions(props.state, props.ownerId, props.spec)}
        />
        <Show when={leaves().length > 0}>
          <LayoutRows
            shell={shell}
            items={leaves()}
            label={props.label}
            selection={props.selection}
            query={props.query}
          />
        </Show>
      </Match>
      <Match when={props.spec.layout === "icons"}>
        <div data-layout-icons="" class={layoutIconGrid}>
          <KeyedFor each={props.items} by={(item) => item.id}>
            {(item) => (
              <CardIconCell
                shell={shell}
                icon={iconOf(item())}
                item
                selected={inSelection(props.state, item().id)}
              />
            )}
          </KeyedFor>
        </div>
      </Match>
      <Match when={props.spec.layout === "list"}>
        <LayoutRows
          shell={shell}
          items={props.items}
          label={props.label}
          selection={props.selection}
          query={props.query}
        />
      </Match>
      <Match when={props.spec.layout === "table"}>
        <LayoutTable
          shell={shell}
          state={props.state}
          items={props.items}
          columns={props.columns ?? []}
          selection={props.selection}
          label={props.label}
        />
      </Match>
    </Switch>
  );
}
