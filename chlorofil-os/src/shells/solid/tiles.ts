/**
 * The Solid shell's tiles (decisions 211–215, DS §2.4.2, spec 05-shell §1.6), for `TileGrid.tsx`,
 * `CardThumbnail.tsx`, `TileResizeHandle.tsx` and `IconGrid.tsx`: the grid's measured columns and
 * the spans `tileSpansIn` resolves, a tile's frame attributes, its resize handle on the tile
 * resize controller, and a thumbnail's child icons or preview rows (`list`, `table`, decision 189)
 * and their Open. The rules are shell-common's and core's.
 */
import {
  type Accessor,
  createComputed,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
} from "solid-js";
import {
  type CardNode,
  type CardId,
  selectSummary,
  type Summary,
  type ThumbnailSize,
  type TileBox,
  type TileGrid,
  type TilePacking,
  type ResolvedTile,
  type TileSpan,
  tileSizeClass,
} from "@/core";
import { useWorkspace } from "@/bindings/solid";
import { type ChildIconGrid, childIconGrid } from "@/shell-common/childIcons";
import { keptGrid } from "@/shell-common/keptGrid";
import { inSelection } from "@/shell-common/selection";
import { counted, shownNumber, showsCardId } from "@/shell-common/strings";
import { attachTileResize } from "@/shell-common/tileResize";
import {
  gridFit,
  gridPacking,
  gridStyleOf,
  type GridMeasure,
  observeGridMeasure,
  tileShapeAttrsOf,
  tileSpanStyleOf,
  tileSpansIn,
} from "@/shell-common/tiles";
import { styleText } from "@/shell-common/styleText";
import { cardTypesAccessor } from "./reactive";
import type { SolidShell } from "./shell";

/**
 * Card `id`'s summary (spec 04-facts-query §1.2) read live: again on a store change and when card
 * types are registered or removed (a type registered after the mount gives its cards their facts).
 */
export function useSummary(shell: SolidShell, id: () => CardId): Accessor<Summary> {
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  const revision = cardTypesAccessor();
  return createMemo(() => {
    revision();
    return selectSummary(tree(), id());
  });
}

/**
 * Keeps keyboard focus on the element focused inside `el` across a re-render of `items` (spec
 * 05-shell §2.6: focus stays on a tile Alt+Shift+←/→ reorders): Solid's `For` moves the focused
 * tile's own node, which drops its focus, so it is focused again once the render is done.
 */
export function useKeptFocus(el: () => HTMLElement | undefined, items: () => unknown): void {
  let focused: HTMLElement | null = null;
  createComputed(() => {
    items();
    untrack(() => {
      const active = document.activeElement;
      focused = active instanceof HTMLElement && el()?.contains(active) ? active : null;
    });
  });
  createEffect(() => {
    items();
    untrack(() => {
      const was = focused;
      focused = null;
      if (was?.isConnected && el()?.contains(was) && document.activeElement !== was) {
        was.focus({ preventScroll: true });
      }
    });
  });
}

/** A tile grid's state: its attributes and inline style, and the span of each node. */
interface TileGridState {
  readonly packing: TilePacking;
  readonly fit: string;
  readonly style: string;
  readonly spans: readonly ResolvedTile[];
  /**
   * The grid as its tiles' resize handles see it (`tileGridFor`), the same object while it keeps.
   */
  readonly grid: TileGrid;
}

/**
 * A grid of child tiles (decisions 211, 212): the container's options over the mount's, each tile
 * at the span `tileSpansIn` resolves for the columns the grid has (measured on `el`, so `clamp` and
 * `fit: "row"` follow a resize).
 */
export function useTileGrid(
  shell: SolidShell,
  el: () => HTMLElement | undefined,
  given: () => TileGrid,
  nodes: () => readonly CardNode[],
): TileGridState {
  const { tiles } = shell.context.config;
  const [measure, setMeasure] = createSignal<GridMeasure | undefined>(undefined);
  createEffect(() => {
    const grid = el();
    if (!grid) return;
    onCleanup(
      observeGridMeasure(grid, tiles, (m) => {
        setMeasure(m);
      }),
    );
  });
  const grid = createMemo((previous: TileGrid | undefined) =>
    keptGrid(previous, given(), measure()?.breakpoint),
  );
  const packing = createMemo(() => gridPacking(tiles, grid().options));
  const fit = createMemo(() => gridFit(tiles, grid().options));
  const style = createMemo(() => styleText(gridStyleOf(grid().options)));
  const spans = createMemo(() => tileSpansIn(nodes(), tiles, grid(), measure()?.columns));
  return {
    get grid() {
      return grid();
    },
    get packing() {
      return packing();
    },
    get fit() {
      return fit();
    },
    get style() {
      return style();
    },
    get spans() {
      return spans();
    },
  };
}

/**
 * A tile frame's attributes from its span: its size class, span, the span's custom properties and
 * its shape and breakpoint (`tileShapeAttrsOf`, decisions 258, 260).
 */
export function tileSpanAttrs(span: ResolvedTile): {
  readonly "data-tile-size": ThumbnailSize;
  readonly "data-tile-span": string;
  readonly style: string;
} {
  return {
    ...tileShapeAttrsOf(span),
    "data-tile-size": tileSizeClass(span),
    "data-tile-span": `${span.cols}x${span.rows}`,
    style: styleText(tileSpanStyleOf(span)),
  };
}

/** What a tile's bar shows. */
interface TileBar {
  /** The number shown (by `chrome` and the type's `display`) and the UUID as its tooltip. */
  readonly bar: { readonly number: string; readonly uid: string | undefined };
  readonly summary: Summary;
  /** Whether the card is in the multi-selection. */
  readonly selected: boolean;
  /** The rollup count's words ("3 cards"), or "" without children. */
  readonly countText: (n: number) => string;
}

/** The bar of `node`'s tile, numbered `number`, and whether it is in the multi-selection. */
export function useTileBar(shell: SolidShell, node: () => CardNode, number: () => string): TileBar {
  const { config, store } = shell.context;
  const summary = useSummary(shell, () => node().id);
  const id = untrack(node).id;
  const selected = useWorkspace(store, (state) => inSelection(state, id));
  const bar = createMemo(() => {
    const current = node();
    return {
      number: shownNumber(config, current, number()),
      uid: showsCardId(config, current) ? current.id : undefined,
    };
  });
  return {
    get bar() {
      return bar();
    },
    get summary() {
      return summary();
    },
    get selected() {
      return selected();
    },
    countText: (n) =>
      n > 0 ? counted(n, config.strings.childCountOne, config.strings.childCount) : "",
  };
}

/**
 * The tile resize handle's attributes for `id` at `span` in `grid`, or null when it has none; the
 * handle element `el` gets the controller's session while it is rendered.
 */
export function useTileResizeHandle(
  shell: SolidShell,
  el: () => HTMLElement | undefined,
  id: () => CardId,
  span: () => TileSpan,
  grid: () => TileGrid | undefined,
): Accessor<Record<string, string> | null> {
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  const revision = cardTypesAccessor();
  const handle = createMemo(() => {
    tree();
    revision();
    return shell.tileResize.handle(id(), span(), grid());
  });
  const shown = createMemo(() => handle() !== null);
  createEffect(() => {
    const handleEl = el();
    if (!shown() || !handleEl) return;
    onCleanup(
      untrack(() =>
        attachTileResize(
          handleEl,
          shell.tileResize.session({
            id: id(),
            frame: () => handleEl.parentElement,
            span,
            grid,
          }),
        ),
      ),
    );
  });
  return handle;
}

/** A thumbnail's child icons or preview rows (shell-common/childIcons.ts `childIconGrid`). */
export function useIconGrid(
  shell: SolidShell,
  parent: () => CardNode,
  parentNumber: () => string,
  size: () => ThumbnailSize,
  tile: () => TileBox | undefined,
): Accessor<ChildIconGrid> {
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  return createMemo(() =>
    childIconGrid(shell, tree(), parent(), parentNumber(), size(), tile()),
  );
}
