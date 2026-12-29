/**
 * The host side of the card view contract (spec 03-views §1) for every shell: which view a card
 * shows at a size, the lazy view cache, and the mount loop that owns a view's container.
 */
import {
  BASE_BREAKPOINT,
  CARD_ATTR,
  type CardId,
  type CardNode,
  type CardTypeDef,
  type CardView,
  type CardViewHandle,
  cardTypeStatus,
  type ContextBySize,
  contextBuilderFor,
  type ContextHost,
  getCardType,
  type IconContext,
  type Lazy,
  onCardTypesChanged,
  type ResolvedTile,
  SIZE_ATTR,
  selectNode,
  tileSafeInsets,
} from "@/core";
import type { ShellStrings } from "./strings";
import { estimateTileBox, observeViewBox, type ValueCell } from "./tiles";
import { wordedViewsOf } from "./wordedViews";

/** The sizes every card has a view at (its type's, or the shell's fallback). */
export type HostSize = "thumbnail" | "full";

/** Every size a view mounts at: `icon` only for a type's own `views.icon`. */
export type MountSize = HostSize | "icon";

export type SizedView<S extends HostSize> = Lazy<CardView<ContextBySize[S]>>;

/**
 * What a card shows at a size: its type's view, or why it has none (its type is not registered, or
 * its data is invalid for it). Each shell draws the two fallbacks itself.
 */
export type ViewSource<S extends HostSize> =
  | { readonly kind: "view"; readonly lazy: SizedView<S> }
  | { readonly kind: "unknown" }
  | { readonly kind: "invalid"; readonly def: CardTypeDef };

export function viewSourceOf<S extends HostSize>(
  node: CardNode,
  size: S,
  strings: ShellStrings,
): ViewSource<S> {
  const status = cardTypeStatus(node);
  const def = getCardType(node.type);
  if (!def || status === "unknown") return { kind: "unknown" };
  if (status === "invalid") return { kind: "invalid", def };
  const worded = wordedViewsOf(def);
  const views: { readonly [K in HostSize]: SizedView<K> } = worded ? worded(strings) : def.views;
  return { kind: "view", lazy: views[size] };
}

/**
 * The type's own icon view, or undefined: the shell then draws its default icon, also for an
 * unknown type or invalid data.
 */
export function iconViewOf(node: CardNode): Lazy<CardView<IconContext>> | undefined {
  if (cardTypeStatus(node) !== "ok") return undefined;
  return getCardType(node.type)?.views.icon;
}

const loaded = new WeakMap<object, CardView<never>>();

/** The view now: an eager one, a lazy one already loaded, else undefined. */
export function loadedView<C>(lazy: Lazy<CardView<C>>): CardView<C> | undefined {
  if (typeof lazy !== "function") return lazy;
  const view: CardView<C> | undefined = loaded.get(lazy);
  return view;
}

/**
 * Loads a lazy view's module, kept per loader so every card of the type shares it. A failed load is
 * not kept: the next call tries again.
 */
export function loadView<C>(lazy: Lazy<CardView<C>>): Promise<CardView<C>> {
  if (typeof lazy !== "function") return Promise.resolve(lazy);
  const view = loadedView(lazy);
  if (view) return Promise.resolve(view);
  return lazy().then((mod) => {
    const next = "default" in mod ? mod.default : mod;
    loaded.set(lazy, next);
    return next;
  });
}

/** Tells `host.onViewError` of a failure of card `id`'s view at `size`. */
export function reportViewError(
  host: {
    readonly store: ContextHost["store"];
    readonly onViewError?: ContextHost["onViewError"] | undefined;
  },
  error: unknown,
  id: CardId,
  size: MountSize,
): void {
  const type = selectNode(host.store.getState().tree, id)?.type;
  try {
    host.onViewError?.(error, { phase: "view", cardId: id, ...(type ? { type } : {}), size });
  } catch (hookError) {
    console.error(hookError);
  }
}

interface ViewMount<S extends MountSize> {
  /** Where the context's functions go. */
  readonly host: ContextHost;
  readonly id: CardId;
  readonly size: S;
  readonly view: CardView<ContextBySize[S]>;
  /** The element the view container is appended to. */
  readonly box: HTMLElement;
  readonly className: string;
  /**
   * The view threw while mounting or updating, or reported a later failure (`ctx.reportError`): the
   * shell shows its render failure.
   */
  readonly onError: (error: unknown) => void;
  /** Each context the view was given. */
  readonly onContext?: (ctx: ContextBySize[S]) => void;
  /**
   * A thumbnail in a tile frame: the tile's resolved span, shape and breakpoint. With it the
   * context gets `tile`: those, the view container's measured box (`estimateTileBox` until
   * measured) and the shape's safe box in the frame.
   */
  readonly tile?: ValueCell<ResolvedTile>;
}

/**
 * Mounts the view in a fresh container in `box`, and updates it when its context changes. `mount`
 * and `update` run in a microtask (coalesced per store change or card-type registration, which can
 * change summaries and path contexts), never inside a framework's render. A view's
 * `ctx.reportError` fails the mount as a throw does (once; not after it stopped). The returned
 * function stops the updates; the view is unmounted in a microtask, then its `ctx` closed and the
 * container removed.
 */
export function mountCardView<S extends MountSize>({
  host,
  id,
  size,
  view,
  box,
  className,
  onError,
  onContext,
  tile,
}: ViewMount<S>): () => void {
  const { store } = host;
  let handle: CardViewHandle<ContextBySize[S]> | undefined;
  let shown: ContextBySize[S] | undefined;
  let queued = false;
  let live = true;
  const fail = (error: unknown) => {
    if (!live) return;
    live = false;
    reportViewError(host, error, id, size);
    onError(error);
  };
  const container = box.ownerDocument.createElement("div");
  container.className = className;
  container.setAttribute(CARD_ATTR, id);
  container.setAttribute(SIZE_ATTR, size);
  box.append(container);
  const tiled = size === "thumbnail" ? tile : undefined;
  let measured: { width: number; height: number } | undefined;
  const builder = contextBuilderFor(
    tiled
      ? {
          ...host,
          tile: () => {
            const span = tiled.get();
            const { width, height } = measured ?? estimateTileBox(span);
            const shape = span.shape ?? "rect";
            const frame =
              shape === "rect" ? null : container.closest<HTMLElement>("[data-tile-span]");
            const safe = tileSafeInsets(shape, frame?.offsetWidth ?? 0, frame?.offsetHeight ?? 0);
            const breakpoint = span.breakpoint ?? BASE_BREAKPOINT;
            return { cols: span.cols, rows: span.rows, width, height, shape, safe, breakpoint };
          },
        }
      : host,
    id,
    size,
    fail,
  );
  const sync = () => {
    queued = false;
    const ctx = live ? builder.build(store.getState()) : undefined;
    if (!ctx || ctx === shown) return;
    shown = ctx;
    onContext?.(ctx);
    try {
      if (handle) handle.update(ctx);
      else handle = view.mount(container, ctx);
    } catch (error) {
      fail(error);
    }
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(sync);
  };
  schedule();
  const off = store.subscribe(schedule);
  const offSessionApprovals = host.registry.onSessionApprovalsChanged(schedule);
  const offTypes = onCardTypesChanged(schedule);
  const offSpan = tiled?.subscribe(schedule);
  const offBox = tiled
    ? observeViewBox(container, (next) => {
        measured = next;
        schedule();
      })
    : undefined;
  return () => {
    live = false;
    off();
    offSessionApprovals();
    offTypes();
    offSpan?.();
    offBox?.();
    queueMicrotask(() => {
      try {
        handle?.unmount();
      } catch (error) {
        console.error(error);
      }
      builder.close();
      container.remove();
    });
  };
}

/** One mount of a card view that may still have to load. */
interface LazyMount<S extends MountSize> extends Omit<ViewMount<S>, "view"> {
  readonly lazy: Lazy<CardView<ContextBySize[S]>>;
  /** The view has to load first. */
  readonly onPending?: () => void;
  /** The view is there: runs just before it mounts. */
  readonly onReady?: () => void;
}

/** `mountCardView` once `lazy` has loaded; a failed load is reported and goes to `onError`. */
export function mountLazyView<S extends MountSize>(mount: LazyMount<S>): () => void {
  const { lazy, onPending, onReady, ...rest } = mount;
  let live = true;
  let stop = (): void => undefined;
  const run = (view: CardView<ContextBySize[S]>) => {
    onReady?.();
    stop = mountCardView({ ...rest, view });
  };
  const ready = loadedView(lazy);
  if (ready) run(ready);
  else {
    onPending?.();
    loadView(lazy).then(
      (view) => {
        if (live) run(view);
      },
      (error: unknown) => {
        if (!live) return;
        reportViewError(rest.host, error, rest.id, rest.size);
        rest.onError(error);
      },
    );
  }
  return () => {
    live = false;
    stop();
  };
}
