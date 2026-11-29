/**
 * The docked card's tile in its parent's grid (spec 05-shell §1.4, 10-shell-conformance §3.3),
 * as the React shell's `DockedTile`: a placeholder (`data-docked-tile`), never a second live
 * view. Its frame keeps the thumbnail's span and its one bar (number and title, not editable,
 * the `⋮`); the body (dimmed, a "Docked" badge) is the "Show in dock" button,
 * `workspace.nav.focus` on the docked card, which moves keyboard focus into the dock.
 * Right-click, Shift+F10 or the ContextMenu key and long-press open its card menu, which offers
 * Undock. It is a drop target, never a drag source (spec 03-views §4, plan decision 94): ringed
 * while a drop would nest into the docked card. Leaving, it holds its exit copy (motion.ts).
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createSignal, createUniqueId, type JSX, Show } from "solid-js";
import { type CardNode, DEFAULT_TILE_SPAN, type DockPosition } from "@/core";
import { cn } from "@/lib/cn";
import {
  dockedTileTitle,
  focusRing,
  nestRing,
  tile,
  tileFrame,
  tileGridItem,
  tileHeader,
  trashRing,
} from "@/shell-common/classes";
import { useTileDrag } from "./drag";
import { useExitCopy } from "./motion";
import type { SolidShell } from "./shell";
import { tileSpanAttrs, useTileBar } from "./tiles";
import { contextMenuHandlers } from "./toolbar";
import { CardLeading } from "./CardLeading";
import { CardMenuButton } from "./CardMenuButton";
import { Icon } from "./Icon";
import { TrashDropOverlay } from "./TrashDropOverlay";

export function DockedTile(props: {
  shell: SolidShell;
  node: CardNode;
  number: string;
  cols?: number | undefined;
  rows?: number | undefined;
  position?: DockPosition | undefined;
}): JSX.Element {
  const { shell } = props;
  const spanAttrs = createMemo(() =>
    tileSpanAttrs({
      cols: props.cols ?? DEFAULT_TILE_SPAN.cols,
      rows: props.rows ?? DEFAULT_TILE_SPAN.rows,
    }),
  );
  const tileBar = useTileBar(
    shell,
    () => props.node,
    () => props.number,
  );
  const uid = createUniqueId();
  const ids = { title: `${uid}-title`, badge: `${uid}-badge` };
  const { strings } = shell.context.config;
  const menuTriggers = contextMenuHandlers(shell, () => props.node.id);
  const drag = useTileDrag(shell, () => props.node.id, { source: false });
  const bodyClass = cn(
    "flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-muted-foreground opacity-70 hover:opacity-100",
    focusRing,
    "focus-visible:ring-inset",
  );
  const [frame, setFrame] = createSignal<HTMLElement>();
  useExitCopy(frame);

  return (
    <article
      ref={setFrame}
      data-chlorofil-card={props.node.id}
      data-docked-tile=""
      data-selected={tileBar.selected ? "true" : undefined}
      aria-labelledby={`${ids.title} ${ids.badge}`}
      tabindex={-1}
      {...spanAttrs()}
      {...menuTriggers}
      {...drag.listeners}
      class={cn(
        tile,
        tileFrame,
        tileGridItem,
        "bg-muted/40",
        drag.nesting && nestRing,
        drag.trashing && trashRing,
      )}
    >
      <header class={tileHeader}>
        <CardLeading
          shell={shell}
          node={props.node}
          number={tileBar.bar.number}
          uid={tileBar.bar.uid}
          subtle
          danger={drag.trashing}
        />
        <span id={ids.title} data-tile-title="" class={dockedTileTitle}>
          {props.node.title}
        </span>
        <div class="ml-auto flex shrink-0 items-center">
          <CardMenuButton shell={shell} cardId={props.node.id} size="xs" />
        </div>
      </header>
      <button
        type="button"
        class={bodyClass}
        aria-label={strings.showInDock}
        on:click={() => {
          shell.actions.focus(props.node.id);
        }}
      >
        <Icon
          icon={{ name: props.position === "bottom" ? "panel-bottom" : "panel-right" }}
          px={24}
          resolver={shell.iconResolver}
        />
        <span
          id={ids.badge}
          class="rounded-full border border-border px-2 py-0.5 text-xs font-medium"
        >
          {strings.docked}
        </span>
      </button>
      <Show when={drag.trashing}>
        <TrashDropOverlay label={strings.dropToTrash} />
      </Show>
    </article>
  );
}
