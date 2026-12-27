/**
 * The Svelte shell's side of the card view contract (spec 03-views §1), for `CardView.svelte`:
 * which view a card shows (shell-common/viewMount.ts `viewSourceOf`), the lazy view's module, and
 * the shared mount loop (`mountCardView`) run on the view box, with the elements a view hands over
 * for the shell's layouts and child icons kept as portal lists the component moves its content
 * into (dom.ts `portal`). A view's `ctx.confirm` and `ctx.pick` (spec 03-views §1.7, decision 195)
 * are the mount's open prompts (shell-common/viewPrompts.ts), which the component draws with the
 * shell's confirmation and menu. The recommended actions (DS §3.9) read the context the full view
 * was given.
 */
import { onDestroy, untrack } from "svelte";
import {
  type CardId,
  type CardView,
  type ConfirmOptions,
  type ContextBySize,
  type Disposable,
  type FullContext,
  type Lazy,
  type LayoutSpec,
  type PickOptions,
  type PickValue,
  type RecommendedAction,
  type TileBox,
  type TileSpan,
} from "@/core";
import { type ValueCell, tileSpanCell } from "@/shell-common/tiles";
import {
  type HostSize,
  loadedView,
  type MountSize,
  loadView,
  mountCardView,
  reportViewError,
} from "@/shell-common/viewMount";
import { recommendedOf, recommendedPlacement } from "@/shell-common/recommended";
import { createPromptSlot } from "@/shell-common/viewPrompts";
import { type Current, workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** A shell element moved into an element a view handed over. */
export interface Portal<T> {
  readonly key: number;
  readonly el: HTMLElement;
  readonly what: T;
}

let portalKeys = 0;

/** A lazy view's module: the view, "loading", the load's error, or undefined without a view. */
export type LoadedView<C> = CardView<C> | "loading" | Error | undefined;

/**
 * The view `lazy()` names, loaded once per loader (`loadView`) and shared by every card of the
 * type; a failed load is reported to `onViewError` as the card's view failure, and loads again when
 * `attempt` changes (Reload card, rule 5).
 */
export function useLoadedView<C>(
  shell: SvelteShell,
  lazy: () => Lazy<CardView<C>> | undefined,
  card: () => { readonly id: CardId; readonly size: MountSize },
  attempt: () => number = () => 0,
): Current<LoadedView<C>> {
  let value = $state.raw<LoadedView<C>>(undefined);
  let live = true;
  onDestroy(() => {
    live = false;
  });
  const wanted = $derived(lazy());
  const tries = $derived(attempt());
  $effect.pre(() => {
    const current = wanted;
    void tries;
    untrack(() => {
      if (current === undefined) {
        value = undefined;
        return;
      }
      const ready = loadedView(current);
      if (ready) {
        value = ready;
        return;
      }
      value = "loading";
      loadView(current).then(
        (view) => {
          if (live && lazy() === current) value = view;
        },
        (error: unknown) => {
          if (!live || lazy() !== current) return;
          const failure = error instanceof Error ? error : new Error(String(error));
          value = failure;
          const { id, size } = card();
          reportViewError(
            { store: shell.context.store, onViewError: shell.views.onViewError },
            failure,
            id,
            size,
          );
        },
      );
    });
  });
  return {
    get current() {
      return value;
    },
  };
}

/** What `useMountedView` mounts. */
export interface MountedViewOptions<S extends HostSize> {
  readonly shell: SvelteShell;
  /** The element the view container goes in; mounted while it is set. */
  readonly box: () => HTMLElement | undefined;
  readonly id: () => CardId;
  readonly size: S;
  readonly view: () => CardView<ContextBySize[S]> | undefined;
  /** A thumbnail in a tile frame: its resolved span (decision 215). */
  readonly tile?: () => TileSpan | undefined;
  /** Full size: the type's recommended actions are read from the view's context. */
  readonly recommended?: boolean;
  /** The view failed (rule 5). */
  readonly onError: (error: unknown) => void;
}

/** An open `ctx.confirm`: its key, request and the function that answers it. */
export interface ConfirmAsk {
  readonly key: number;
  readonly request: ConfirmOptions;
  readonly answer: (yes: boolean) => void;
}

/** An open `ctx.pick`: its key, anchor, options and the function that answers it. */
export interface PickAsk {
  readonly key: number;
  readonly anchor: HTMLElement;
  readonly options: PickOptions;
  readonly answer: (value: PickValue | null) => void;
}

/** The mounted view's portals and what the shell draws around it. */
export interface MountedView {
  /** The view's open confirmation, if any. */
  readonly confirmAsk: ConfirmAsk | null;
  /** The view's open picker, if any. */
  readonly pickAsk: PickAsk | null;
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
}

/**
 * Runs `mountCardView` on `box` once it is rendered, and again for another card, size, view or
 * box (a view read anew as the same object, or the same card id read off a new node, mounts
 * nothing new: the effect reads them through `$derived`, an effect alone re-runs on every change
 * of a signal it read); the stop runs before the next mount and on destroy. `ctx.mountLayout`,
 * `ctx.renderTile`, `ctx.mountFields` and `ctx.mountChildIcons` add the handed element to the
 * portal lists until the view lets it go.
 */
export function useMountedView<S extends HostSize>(options: MountedViewOptions<S>): MountedView {
  const { shell, size } = options;
  let layouts = $state.raw<readonly Portal<LayoutSpec>[]>([]);
  let tiles = $state.raw<readonly Portal<CardId>[]>([]);
  let forms = $state.raw<readonly Portal<null>[]>([]);
  let icons = $state.raw<HTMLElement | null>(null);
  let tileBox = $state.raw<TileBox | undefined>(undefined);
  let shown = $state.raw<FullContext | null>(null);
  let confirmAsk = $state.raw<ConfirmAsk | null>(null);
  let pickAsk = $state.raw<PickAsk | null>(null);
  const confirms = createPromptSlot(false);
  const picks = createPromptSlot<PickValue | null>(null);
  const confirm = (request: ConfirmOptions, signal: AbortSignal) =>
    confirms.open(signal, (answer) => {
      const ask = { key: (portalKeys += 1), request, answer };
      confirmAsk = ask;
      return () => {
        if (confirmAsk === ask) confirmAsk = null;
      };
    });
  const pick = (anchor: HTMLElement, pickOptions: PickOptions, signal: AbortSignal) =>
    picks.open(signal, (answer) => {
      const ask = { key: (portalKeys += 1), anchor, options: pickOptions, answer };
      pickAsk = ask;
      return () => {
        if (pickAsk === ask) pickAsk = null;
      };
    });
  const first = options.tile?.();
  const spanCell: ValueCell<TileSpan> | undefined = first ? tileSpanCell(first) : undefined;
  if (spanCell && options.tile) {
    const span = options.tile;
    $effect.pre(() => {
      const next = span();
      if (next) untrack(() => spanCell.set(next));
    });
  }
  const mountLayout = (el: HTMLElement, what: LayoutSpec): Disposable => {
    const key = (portalKeys += 1);
    layouts = [...layouts, { key, el, what }];
    return {
      unmount: () => {
        layouts = layouts.filter((p) => p.key !== key);
      },
    };
  };
  const renderTile = (el: HTMLElement, what: CardId): Disposable => {
    const key = (portalKeys += 1);
    tiles = [...tiles, { key, el, what }];
    return {
      unmount: () => {
        tiles = tiles.filter((p) => p.key !== key);
      },
    };
  };
  const mountFields = (el: HTMLElement): Disposable => {
    const key = (portalKeys += 1);
    forms = [...forms, { key, el, what: null }];
    return {
      unmount: () => {
        forms = forms.filter((p) => p.key !== key);
      },
    };
  };
  const mountChildIcons = (el: HTMLElement): Disposable => {
    icons = el;
    return {
      unmount: () => {
        if (icons === el) icons = null;
      },
    };
  };
  const shownView = $derived(options.view());
  const shownId = $derived(options.id());
  $effect(() => {
    const box = options.box();
    const id = shownId;
    const view = shownView;
    if (!box || !view) return;
    return untrack(() => {
      const { store, registry } = shell.context;
      return mountCardView({
        host: {
          store,
          registry,
          dev: import.meta.env.DEV,
          ...shell.views,
          mountLayout,
          mountChildIcons,
          renderTile,
          mountFields,
          confirm,
          pick,
        },
        id,
        size,
        view,
        box,
        className: VIEW_BOX,
        onError: options.onError,
        ...(spanCell ? { tile: spanCell } : {}),
        onContext: (ctx: ContextBySize[S]) => {
          if (ctx.size === "full" && options.recommended) shown = ctx;
          if (ctx.size === "thumbnail") tileBox = ctx.tile;
        },
      });
    });
  });
  return {
    get layouts() {
      return layouts;
    },
    get tiles() {
      return tiles;
    },
    get forms() {
      return forms;
    },
    get icons() {
      return icons;
    },
    get tileBox() {
      return tileBox;
    },
    get shown() {
      return shown;
    },
    get confirmAsk() {
      return confirmAsk;
    },
    get pickAsk() {
      return pickAsk;
    },
  };
}

/** The view box: fills the frame's body; the container a DOM view gets has the same classes. */
export const VIEW_BOX = "flex min-h-0 flex-1 flex-col";

/** The recommended actions of a full view (DS §3.9): the actions, their placement, dismissed. */
export interface Recommended {
  readonly actions: () => readonly RecommendedAction[];
  readonly placement: () => "empty" | "strip" | null;
  readonly dismissed: boolean;
}

/** The recommended actions of card `id`'s full view, from the context it was given last. */
export function useRecommended(
  shell: SvelteShell,
  id: CardId,
  shown: () => FullContext | null,
): Recommended {
  const { strings } = shell.context.config;
  let cached: { ctx: FullContext; actions: readonly RecommendedAction[] } | undefined;
  const actions = () => {
    const ctx = shown();
    if (!ctx) return [];
    if (cached?.ctx !== ctx) cached = { ctx, actions: recommendedOf(ctx, strings) };
    return cached.actions;
  };
  const dismissed = workspaceCurrent(
    shell.context.store,
    (state) => state.ui.dismissedActions?.includes(id) === true,
  );
  return {
    actions,
    placement: () => {
      const ctx = shown();
      return ctx ? recommendedPlacement(ctx, actions()) : null;
    },
    get dismissed() {
      return dismissed.current;
    },
  };
}
