/**
 * A child of the focused card as a tile (spec 02-card-types §1: thumbnail size, from depth), as
 * the React shell's `CardThumbnail`: one bar (decision 181: type icon, subtle number, summary
 * badge, the title, editable in place, the rollup count, the card toolbar on demand), the type's
 * thumbnail view as its body with `ctx.tile` its span and view box (decision 215) and the shell's
 * child icons when the view asks, and the corner resize handle in a grid that allows it (spec
 * 05-shell §1.6). Its box follows its span (`data-tile-span`, `data-tile-size`, decision 211); a
 * card in the multi-selection is `data-selected`. It is the focus target when zooming out of this
 * card (spec 05-shell §2.1). Right-click, Shift+F10 or the ContextMenu key and long-press open its
 * card menu (spec 05-shell §3). It is a drag source while the card may move or copy and a drop
 * target (spec 03-views §4, drag.ts `useTileDrag`): faded while dragged (`data-dragging`), ringed
 * while a drop would nest into it, the trash highlight while a drop would move the card to it, the
 * trash. Leaving, it holds its exit copy (motion.ts).
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createSignal, type JSX, Show } from "solid-js";
import {
  type CardNode,
  DEFAULT_TILE_SPAN,
  liveChildren,
  type TileGrid,
  type TileShape,
  sameResolvedTile,
  tileSizeClass,
} from "@/core";
import { cn } from "@/lib/cn";
import {
  nestRing,
  tile,
  tileBody,
  tileCount,
  tileFrame,
  tileGridItem,
  tileHeader,
  tileShapeFrame,
  tileTitle,
  trashRing,
} from "@/shell-common/classes";
import { useTileDrag } from "./drag";
import { useExitCopy } from "./motion";
import type { SolidShell } from "./shell";
import { tileSpanAttrs, useTileBar } from "./tiles";
import { contextMenuHandlers, type TitleRef, useCapabilities, useTitleBinding } from "./toolbar";
import { CardLeading } from "./CardLeading";
import { CardToolbar } from "./CardToolbar";
import { CardView } from "./CardView";
import { EditableText } from "./EditableText";
import { IconGrid } from "./IconGrid";
import { TileResizeHandle } from "./TileResizeHandle";
import { TrashDropOverlay } from "./TrashDropOverlay";

export function CardThumbnail(props: {
  shell: SolidShell;
  node: CardNode;
  number: string;
  cols?: number | undefined;
  rows?: number | undefined;
  shape?: TileShape | undefined;
  breakpoint?: string | undefined;
  grid?: TileGrid | undefined;
  frameClass?: string | undefined;
}): JSX.Element {
  const { shell } = props;
  const span = createMemo(
    () => ({
      cols: props.cols ?? DEFAULT_TILE_SPAN.cols,
      rows: props.rows ?? DEFAULT_TILE_SPAN.rows,
      shape: props.shape ?? "rect",
      ...(props.breakpoint ? { breakpoint: props.breakpoint } : {}),
    }),
    undefined,
    { equals: sameResolvedTile },
  );
  const size = createMemo(() => tileSizeClass(span()));
  const tileBar = useTileBar(
    shell,
    () => props.node,
    () => props.number,
  );
  const count = createMemo(() => liveChildren(props.node).length);
  const id = props.node.id;
  const ids = { number: `${id}-tile-number`, title: `${id}-tile-title` };
  const { strings } = shell.context.config;
  const rename = (value: string) => {
    shell.actions.rename(props.node.id, value);
  };
  let title: TitleRef | undefined;
  useTitleBinding(
    shell,
    () => props.node.id,
    () => title,
  );
  const caps = useCapabilities(shell, () => props.node);
  const menuTriggers = contextMenuHandlers(shell, () => props.node.id);
  const drag = useTileDrag(shell, () => props.node.id);
  const [frame, setFrame] = createSignal<HTMLElement>();
  useExitCopy(frame);
  return (
    <article
      ref={setFrame}
      data-chlorofil-card={props.node.id}
      aria-labelledby={tileBar.bar.number ? `${ids.number} ${ids.title}` : ids.title}
      tabindex="-1"
      data-selected={tileBar.selected ? "true" : undefined}
      data-dragging={drag.dragging ? "true" : undefined}
      draggable={drag.movable ? "true" : "false"}
      class={cn(
        tile,
        tileFrame,
        tileGridItem,
        tileShapeFrame[span().shape],
        drag.nesting && nestRing,
        drag.trashing && trashRing,
        props.frameClass,
      )}
      {...tileSpanAttrs(span())}
      {...menuTriggers}
      {...drag.listeners}
    >
      <header class={tileHeader}>
        <CardLeading
          shell={shell}
          node={props.node}
          number={tileBar.bar.number}
          numberId={ids.number}
          uid={tileBar.bar.uid}
          subtle
          danger={drag.trashing}
        />
        <div data-no-drag="" data-tile-title="" class={tileTitle}>
          <EditableText
            ref={(given) => {
              title = given;
            }}
            textId={ids.title}
            value={props.node.title}
            editable={caps().canRename}
            label={strings.titleLabel}
            hint={strings.clickToRename}
            onChange={rename}
          />
        </div>
        <Show when={count() > 0}>
          <span data-tile-count="" title={tileBar.countText(count())} class={tileCount}>
            <span aria-hidden="true">{count()}</span>
            <span class="sr-only">{tileBar.countText(count())}</span>
          </span>
        </Show>
        <CardToolbar shell={shell} node={props.node} size="thumbnail" />
      </header>
      <div class={tileBody[size()]}>
        <CardView
          shell={shell}
          node={props.node}
          size="thumbnail"
          tile={span()}
          icons={(box) => (
            <IconGrid
              shell={shell}
              parent={props.node}
              parentNumber={props.number}
              size={size()}
              tile={box()}
            />
          )}
        />
      </div>
      <TileResizeHandle shell={shell} node={props.node} span={span()} grid={props.grid} />
      <Show when={drag.trashing}>
        <TrashDropOverlay label={strings.dropToTrash} />
      </Show>
    </article>
  );
}
