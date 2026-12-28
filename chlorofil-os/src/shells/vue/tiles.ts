/**
 * The Vue shell's tiles (decisions 211–215, DS §2.4.2, spec 05-shell §1.6), for `TileGrid.vue`,
 * `CardThumbnail.vue`, `TileResizeHandle.vue` and `IconGrid.vue`: the grid's measured columns and
 * the spans `tileSpansIn` resolves, a tile's frame attributes, its resize handle on the tile resize
 * controller, and a thumbnail's child icons or preview rows (`list`, `table`, decision 189) and
 * their Open. The rules are shell-common's and core's.
 */
import {
  computed,
  type ComputedRef,
  onBeforeUpdate,
  onScopeDispose,
  onUpdated,
  type Ref,
  type ShallowRef,
  shallowRef,
  watch,
} from "vue";
import {
  type CardNode,
  type CardId,
  cardTypesRevision,
  onCardTypesChanged,
  selectSummary,
  type Summary,
  type ThumbnailSize,
  type TileBox,
  type ResolvedTile,
  type TileGrid,
  type TileSpan,
  tileSizeClass,
} from "@/core";
import { useWorkspace } from "@/bindings/vue";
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
import type { VueShell } from "./shell";

/** The registry's revision as a ref (card types registered or removed), for views and icons. */
export function useCardTypesRevision(): Readonly<ShallowRef<number>> {
  const revision = shallowRef(cardTypesRevision());
  onScopeDispose(
    onCardTypesChanged(() => {
      revision.value = cardTypesRevision();
    }),
  );
  return revision;
}

/**
 * Card `id`'s summary (spec 04-facts-query §1.2) read live: again on a store change and when card
 * types are registered or removed (a type registered after the mount gives its cards their facts).
 */
export function useSummary(shell: VueShell, id: CardId): ComputedRef<Summary> {
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  const revision = useCardTypesRevision();
  return computed(() => {
    void revision.value;
    return selectSummary(tree.value, id);
  });
}

/** A tile grid's state: its attributes and inline style, and the span of each node. */
interface TileGridState {
  readonly packing: ComputedRef<string>;
  readonly fit: ComputedRef<string>;
  readonly style: ComputedRef<Record<string, string>>;
  readonly spans: ComputedRef<readonly ResolvedTile[]>;
  /**
   * The grid as its tiles' resize handles see it (`tileGridFor`), the same object while it keeps.
   */
  readonly grid: ComputedRef<TileGrid>;
}

/**
 * Keeps keyboard focus on the element focused inside `el` across a re-render (spec 05-shell §2.6:
 * focus stays on a tile Alt+Shift+←/→ reorders): Vue's keyed diff may move the focused tile's own
 * node, which drops its focus, so it is focused again once the render is done.
 */
export function useKeptFocus(el: Readonly<Ref<HTMLElement | null>>): void {
  let focused: HTMLElement | null = null;
  onBeforeUpdate(() => {
    const active = document.activeElement;
    focused = active instanceof HTMLElement && el.value?.contains(active) ? active : null;
  });
  onUpdated(() => {
    const was = focused;
    focused = null;
    if (was?.isConnected && el.value?.contains(was) && document.activeElement !== was) {
      was.focus({ preventScroll: true });
    }
  });
}

/**
 * A grid of child tiles (decisions 211, 212): the container's options over the mount's, each tile
 * at the span `tileSpansIn` resolves for the columns the grid has (measured on `el`, so `clamp` and
 * `fit: "row"` follow a resize).
 */
export function useTileGrid(
  shell: VueShell,
  el: Readonly<Ref<HTMLElement | null | undefined>>,
  given: () => TileGrid,
  nodes: () => readonly CardNode[],
): TileGridState {
  const { tiles } = shell.context.config;
  const measure = shallowRef<GridMeasure | undefined>(undefined);
  let stop: (() => void) | undefined;
  watch(
    el,
    (grid) => {
      stop?.();
      stop = grid
        ? observeGridMeasure(grid, tiles, (m) => {
            measure.value = m;
          })
        : undefined;
    },
    { immediate: true, flush: "post" },
  );
  onScopeDispose(() => stop?.());
  const grid = computed((previous?: TileGrid) =>
    keptGrid(previous, given(), measure.value?.breakpoint),
  );
  return {
    grid,
    packing: computed(() => gridPacking(tiles, grid.value.options)),
    fit: computed(() => gridFit(tiles, grid.value.options)),
    style: computed(() => gridStyleOf(grid.value.options)),
    spans: computed(() => tileSpansIn(nodes(), tiles, grid.value, measure.value?.columns)),
  };
}

/**
 * A tile frame's attributes from its span: its size class, span, the span's custom properties and
 * its shape and breakpoint (`tileShapeAttrsOf`, decisions 258, 260).
 */
export function tileSpanAttrs(span: ResolvedTile): {
  readonly "data-tile-size": ThumbnailSize;
  readonly "data-tile-span": string;
  readonly style: Record<string, string>;
} {
  return {
    ...tileShapeAttrsOf(span),
    "data-tile-size": tileSizeClass(span),
    "data-tile-span": `${span.cols}x${span.rows}`,
    style: tileSpanStyleOf(span),
  };
}

/** The bar of `node`'s tile, numbered `number`, and whether it is in the multi-selection. */
export function useTileBar(
  shell: VueShell,
  node: () => CardNode,
  number: () => string,
): {
  /** The number shown (by `chrome` and the type's `display`) and the UUID as its tooltip. */
  readonly bar: ComputedRef<{ readonly number: string; readonly uid: string | undefined }>;
  readonly summary: ComputedRef<Summary>;
  readonly selected: Readonly<ShallowRef<boolean>>;
  /** The rollup count's words ("3 cards"), or "" without children. */
  readonly countText: (n: number) => string;
} {
  const { config } = shell.context;
  const { store } = shell.context;
  const id = node().id;
  const summary = useSummary(shell, id);
  const selected = useWorkspace(store, (state) => inSelection(state, id));
  return {
    bar: computed(() => {
      const current = node();
      return {
        number: shownNumber(config, current, number()),
        uid: showsCardId(config, current) ? current.id : undefined,
      };
    }),
    summary,
    selected,
    countText: (n) =>
      n > 0 ? counted(n, config.strings.childCountOne, config.strings.childCount) : "",
  };
}

/** The tile resize handle's attributes for `id` at `span` in `grid`, or null when it has none. */
export function useTileResizeHandle(
  shell: VueShell,
  el: Readonly<Ref<HTMLElement | null | undefined>>,
  id: CardId,
  span: () => TileSpan,
  grid: () => TileGrid | undefined,
): ComputedRef<Record<string, string> | null> {
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  const revision = useCardTypesRevision();
  const handle = computed(() => {
    void tree.value;
    void revision.value;
    return shell.tileResize.handle(id, span(), grid());
  });
  let stop: (() => void) | undefined;
  watch(
    [el, () => handle.value !== null],
    ([handleEl, shown]) => {
      stop?.();
      stop = undefined;
      if (!shown || !handleEl) return;
      stop = attachTileResize(
        handleEl,
        shell.tileResize.session({
          id,
          frame: () => handleEl.parentElement,
          span,
          grid,
        }),
      );
    },
    { immediate: true, flush: "post" },
  );
  onScopeDispose(() => stop?.());
  return handle;
}

/** A thumbnail's child icons or preview rows (shell-common/childIcons.ts `childIconGrid`). */
export function useIconGrid(
  shell: VueShell,
  parent: () => CardNode,
  parentNumber: () => string,
  size: () => ThumbnailSize,
  tile: () => TileBox | undefined,
): ComputedRef<ChildIconGrid> {
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  return computed(() =>
    childIconGrid(shell, tree.value, parent(), parentNumber(), size(), tile()),
  );
}
