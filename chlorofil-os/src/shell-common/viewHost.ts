/** What every shell keeps around a card's view (spec 03-views §1): its load, mount and portals. */
import type {
  CardId,
  CardView,
  ConfirmOptions,
  ContextBySize,
  ContextHost,
  Disposable,
  FullContext,
  LayoutSpec,
  Lazy,
  PickOptions,
  PickValue,
  RecommendedAction,
  TileBox,
  TileSpan,
} from "@/core";
import { VIEW_BOX } from "./cardViewParts";
import { type Controller, createController, type Stop } from "./controller";
import type { NativeShell } from "./nativeShell";
import { recommendedOf, recommendedPlacement } from "./recommended";
import type { ShellStrings } from "./strings";
import { tileSpanCell, type ValueCell } from "./tiles";
import {
  type HostSize,
  loadedView,
  loadView,
  mountCardView,
  type MountSize,
  reportViewError,
} from "./viewMount";
import { createPromptSlot } from "./viewPrompts";

type ViewShell = Pick<NativeShell, "context" | "views">;

/** A lazy view's module: the view, "loading", the load's error, or undefined without a view. */
export type LoadedView<C> = CardView<C> | "loading" | Error | undefined;

export interface LazyViewController<C> extends Controller<LoadedView<C>> {
  /**
   * Shows the view `lazy` names, loaded once per loader and shared by every card of the type; a
   * failed load is reported as the view failure of `card()`, and loads again with the next call.
   */
  readonly follow: (
    lazy: Lazy<CardView<C>> | undefined,
    card: () => { readonly id: CardId; readonly size: MountSize },
  ) => void;
  /** Drops the load under way. */
  readonly stop: Stop;
}

export function createLazyView<C>({ context, views }: ViewShell): LazyViewController<C> {
  const { controller, state } = createController<LoadedView<C>>(undefined);
  let current: Lazy<CardView<C>> | undefined;
  return {
    ...controller,
    follow: (lazy, card) => {
      current = lazy;
      if (lazy === undefined) {
        state.set(undefined);
        return;
      }
      const ready = loadedView(lazy);
      state.set(ready ?? "loading");
      if (ready) return;
      loadView(lazy).then(
        (view) => {
          if (current === lazy) state.set(view);
        },
        (error: unknown) => {
          if (current !== lazy) return;
          const failure = error instanceof Error ? error : new Error(String(error));
          state.set(failure);
          const { id, size } = card();
          reportViewError(
            { store: context.store, onViewError: views.onViewError },
            failure,
            id,
            size,
          );
        },
      );
    },
    stop: () => {
      current = undefined;
    },
  };
}

/** A shell element drawn in an element a view handed over. */
export interface Portal<T> {
  readonly key: number;
  readonly el: HTMLElement;
  readonly what: T;
}

/** An open `ctx.confirm`: its key, request and the function that answers it. */
interface ConfirmAsk {
  readonly key: number;
  readonly request: ConfirmOptions;
  readonly answer: (yes: boolean) => void;
}

/** An open `ctx.pick`: its key, anchor, options and the function that answers it. */
interface PickAsk {
  readonly key: number;
  readonly anchor: HTMLElement;
  readonly options: PickOptions;
  readonly answer: (value: PickValue | null) => void;
}

/** What the shell draws in and around a mounted view. */
export interface ViewHostSnapshot {
  readonly layouts: readonly Portal<LayoutSpec>[];
  /** The inline tiles of reference tokens (`ctx.renderTile`): the target's id per element. */
  readonly tiles: readonly Portal<CardId>[];
  /** Where the view asked for the card's runtime fields form (`ctx.mountFields`). */
  readonly forms: readonly Portal<null>[];
  readonly icons: HTMLElement | null;
  /** The thumbnail's latest `ctx.tile`. */
  readonly tileBox: TileBox | undefined;
  /** The full view's latest context, with `recommended`. */
  readonly shown: FullContext | null;
  readonly confirmAsk: ConfirmAsk | null;
  readonly pickAsk: PickAsk | null;
}

interface ViewHostOptions {
  /** Full size: the type's recommended actions are read from the view's context. */
  readonly recommended?: boolean | undefined;
  /** The view failed (rule 5). */
  readonly onError: (error: unknown) => void;
  /** Draws the fields form itself; default: `forms`. */
  readonly mountFields?: (el: HTMLElement, id: CardId) => Disposable;
}

interface ViewHostMount<S extends HostSize> {
  readonly id: CardId;
  readonly size: S;
  readonly view: CardView<ContextBySize[S]>;
  /** The element the view container goes in. */
  readonly box: HTMLElement;
}

export interface ViewHostController extends Controller<ViewHostSnapshot> {
  /** A thumbnail in a tile frame: its resolved span (decision 215), before the mount and after. */
  readonly setSpan: (span: TileSpan) => void;
  /** Mounts a view (`mountCardView`); returns the stop. */
  readonly mount: <S extends HostSize>(mount: ViewHostMount<S>) => Stop;
}

let keys = 0;

/**
 * The host of one card's view: `ctx.mountLayout`, `ctx.renderTile`, `ctx.mountFields` and
 * `ctx.mountChildIcons` add the handed element to the snapshot until the view lets it go;
 * `ctx.confirm` and `ctx.pick` (spec 03-views §1.7) are its open prompts.
 */
export function createViewHost(shell: ViewShell, options: ViewHostOptions): ViewHostController {
  const { controller, state } = createController<ViewHostSnapshot>({
    layouts: [],
    tiles: [],
    forms: [],
    icons: null,
    tileBox: undefined,
    shown: null,
    confirmAsk: null,
    pickAsk: null,
  });
  const patch = (next: Partial<ViewHostSnapshot>) => state.update((now) => ({ ...now, ...next }));
  const portal = <T>(el: HTMLElement, what: T): Portal<T> => ({ key: (keys += 1), el, what });
  const without = <T>(list: readonly Portal<T>[], gone: Portal<T>) =>
    list.filter((entry) => entry !== gone);
  const confirms = createPromptSlot(false);
  const picks = createPromptSlot<PickValue | null>(null);
  let span: ValueCell<TileSpan> | undefined;

  const handlers = {
    mountLayout: (el, spec) => {
      const entry = portal(el, spec);
      patch({ layouts: [...state.get().layouts, entry] });
      return { unmount: () => patch({ layouts: without(state.get().layouts, entry) }) };
    },
    renderTile: (el, id) => {
      const entry = portal(el, id);
      patch({ tiles: [...state.get().tiles, entry] });
      return { unmount: () => patch({ tiles: without(state.get().tiles, entry) }) };
    },
    mountChildIcons: (el) => {
      patch({ icons: el });
      return {
        unmount: () => {
          if (state.get().icons === el) patch({ icons: null });
        },
      };
    },
    confirm: (request, signal) =>
      confirms.open(signal, (answer) => {
        const ask = { key: (keys += 1), request, answer };
        patch({ confirmAsk: ask });
        return () => {
          if (state.get().confirmAsk === ask) patch({ confirmAsk: null });
        };
      }),
    pick: (anchor, pickOptions, signal) =>
      picks.open(signal, (answer) => {
        const ask = { key: (keys += 1), anchor, options: pickOptions, answer };
        patch({ pickAsk: ask });
        return () => {
          if (state.get().pickAsk === ask) patch({ pickAsk: null });
        };
      }),
  } satisfies Partial<ContextHost>;
  const formInto = (el: HTMLElement): Disposable => {
    const entry = portal(el, null);
    patch({ forms: [...state.get().forms, entry] });
    return { unmount: () => patch({ forms: without(state.get().forms, entry) }) };
  };

  return {
    ...controller,
    setSpan: (next) => {
      if (span) span.set(next);
      else span = tileSpanCell(next);
    },
    mount: ({ id, size, view, box }) => {
      const { store, registry } = shell.context;
      const { mountFields = formInto } = options;
      return mountCardView({
        host: {
          store,
          registry,
          dev: import.meta.env.DEV,
          ...shell.views,
          ...handlers,
          mountFields: (el) => mountFields(el, id),
        },
        id,
        size,
        view,
        box,
        className: VIEW_BOX,
        onError: options.onError,
        ...(span ? { tile: span } : {}),
        onContext: (ctx) => {
          if (ctx.size === "full" && options.recommended) patch({ shown: ctx });
          if (ctx.size === "thumbnail") patch({ tileBox: ctx.tile });
        },
      });
    },
  };
}

/** Whether two tile boxes have the same span and size. */
export function sameTileBox(a: TileBox | undefined, b: TileBox | undefined): boolean {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.cols === b.cols &&
      a.rows === b.rows &&
      a.width === b.width &&
      a.height === b.height)
  );
}

/** The recommended actions of a full view (DS §3.9) and where they go. */
export interface RecommendedReader {
  readonly actions: () => readonly RecommendedAction[];
  readonly placement: () => "empty" | "strip" | null;
}

/** Reads them from `shown()`, the context the view was given last, once per context. */
export function recommendedReader(
  strings: ShellStrings,
  shown: () => FullContext | null,
): RecommendedReader {
  let cached: { ctx: FullContext; actions: readonly RecommendedAction[] } | undefined;
  const actions = () => {
    const ctx = shown();
    if (!ctx) return [];
    if (cached?.ctx !== ctx) cached = { ctx, actions: recommendedOf(ctx, strings) };
    return cached.actions;
  };
  return {
    actions,
    placement: () => {
      const ctx = shown();
      return ctx ? recommendedPlacement(ctx, actions()) : null;
    },
  };
}
