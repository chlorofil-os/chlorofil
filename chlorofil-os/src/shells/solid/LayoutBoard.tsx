/**
 * The `board` layout (spec 03-views §3.1, §3.2), as the React shell's `LayoutBoard`: a lane
 * (`data-lane`) per value of `by` (the `lanes` order, else the values found), the cards without
 * one in "None", each heading with its count; each item a thumbnail tile one column wide
 * (decision 211), as many rows as the board gives it. Dropping a tile on another lane calls its
 * type's `dropAction` with `{ value }` (no-drop while `checkCall` refuses, layouts.ts
 * `useLayoutDrop`); a refusal at the call leaves the card where it was and posts a notice.
 * Reordering within a lane is not offered.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX } from "solid-js";
import {
  type CardLayoutOptions,
  type CardNode,
  selectDisplayNumber,
  type WorkspaceState,
} from "@/core";
import { boardLane, boardLaneCount, boardLanes } from "@/shell-common/classes";
import { boardLanes as lanesOf, type LayoutItem } from "@/shell-common/layouts";
import { tileGridFor, tileSpanIn } from "@/shell-common/tiles";
import { KeyedFor } from "./dom";
import { useLayoutDrop } from "./layouts";
import type { SolidShell } from "./shell";
import { CardThumbnail } from "./CardThumbnail";

export function LayoutBoard(props: {
  shell: SolidShell;
  state: WorkspaceState;
  items: readonly LayoutItem[];
  options?: CardLayoutOptions | undefined;
}): JSX.Element {
  const { shell } = props;
  const { config } = shell.context;
  const drop = useLayoutDrop(
    shell,
    () => props.state,
    () => props.options,
  );
  const lanes = createMemo(() => lanesOf(props.state, props.items, props.options, config.strings));
  const grid = createMemo(() => tileGridFor("board", props.options));
  const rowsOf = (node: CardNode) => tileSpanIn(node, config.tiles, grid(), 1).rows;
  return (
    <div
      data-layout-board=""
      class={boardLanes}
      on:dragstart={{ handleEvent: drop.capture, capture: true }}
      on:dragend={{ handleEvent: drop.end, capture: true }}
    >
      <KeyedFor each={lanes()} by={(lane) => lane.key}>
        {(lane) => (
          <section
            data-lane={lane().key}
            aria-label={lane().label}
            class={boardLane}
            {...drop.target(lane().key, lane().value)}
          >
            <h3 class="flex items-center gap-2 text-sm font-semibold text-foreground">
              <span class="min-w-0 truncate">{lane().label}</span>
              <span data-lane-count="" class={boardLaneCount}>
                {lane().items.length}
              </span>
            </h3>
            <KeyedFor each={lane().items} by={(item) => item.id}>
              {(item) => (
                <div data-layout-item={item().id}>
                  <CardThumbnail
                    shell={shell}
                    node={item().node}
                    number={selectDisplayNumber(props.state.tree, item().id)}
                    cols={1}
                    rows={rowsOf(item().node)}
                  />
                </div>
              )}
            </KeyedFor>
          </section>
        )}
      </KeyedFor>
    </div>
  );
}
