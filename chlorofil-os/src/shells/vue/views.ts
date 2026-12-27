/**
 * The Vue shell's side of the card view contract (spec 03-views §1), for `CardView.vue`: which view
 * a card shows (shell-common/viewMount.ts `viewSourceOf`), the lazy view's module, and the shared
 * mount loop (`mountCardView`) run on the view box, with the elements a view hands over for the
 * shell's layouts and child icons kept as portal lists the component teleports into. A view's
 * `ctx.confirm` and `ctx.pick` (spec 03-views §1.7, decision 195) are the mount's open prompts
 * (shell-common/viewPrompts.ts), which the component draws with the shell's confirmation and menu.
 * The recommended actions (DS §3.9) read the context the full view was given.
 */
import { onScopeDispose, type Ref, type ShallowRef, shallowRef, watch } from "vue";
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
import { useWorkspace } from "@/bindings/vue";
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
import type { VueShell } from "./shell";

/** A shell element teleported into an element a view handed over. */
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
  shell: VueShell,
  lazy: () => Lazy<CardView<C>> | undefined,
  card: () => { readonly id: CardId; readonly size: MountSize },
  attempt: () => number = () => 0,
): Readonly<ShallowRef<LoadedView<C>>> {
  const value = shallowRef<LoadedView<C>>(undefined);
  let live = true;
  onScopeDispose(() => {
    live = false;
  });
  watch(
    [lazy, attempt] as const,
    ([current]) => {
      if (current === undefined) {
        value.value = undefined;
        return;
      }
      const ready = loadedView(current);
      if (ready) {
        value.value = ready;
        return;
      }
      value.value = "loading";
      loadView(current).then(
        (view) => {
          if (live && lazy() === current) value.value = view;
        },
        (error: unknown) => {
          if (!live || lazy() !== current) return;
          const failure = error instanceof Error ? error : new Error(String(error));
          value.value = failure;
          const { id, size } = card();
          reportViewError(
            { store: shell.context.store, onViewError: shell.views.onViewError },
            failure,
            id,
            size,
          );
        },
      );
    },
    { immediate: true },
  );
  return value;
}

/** What `useMountedView` mounts. */
export interface MountedViewOptions<S extends HostSize> {
  readonly shell: VueShell;
  /** The element the view container goes in; mounted while it is set. */
  readonly box: Readonly<Ref<HTMLElement | null | undefined>>;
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
  readonly confirmAsk: Readonly<ShallowRef<ConfirmAsk | null>>;
  /** The view's open picker, if any. */
  readonly pickAsk: Readonly<ShallowRef<PickAsk | null>>;
  readonly layouts: Readonly<ShallowRef<readonly Portal<LayoutSpec>[]>>;
  /** The inline tiles of reference tokens (`ctx.renderTile`): the target's id per element. */
  readonly tiles: Readonly<ShallowRef<readonly Portal<CardId>[]>>;
  /** Where the view asked for the card's runtime fields form (`ctx.mountFields`). */
  readonly forms: Readonly<ShallowRef<readonly Portal<null>[]>>;
  readonly icons: Readonly<ShallowRef<HTMLElement | null>>;
  /** The thumbnail's latest `ctx.tile`. */
  readonly tileBox: Readonly<ShallowRef<TileBox | undefined>>;
  /** The full view's latest context, with `recommended`. */
  readonly shown: Readonly<ShallowRef<FullContext | null>>;
}

/**
 * Runs `mountCardView` on `box` once it is rendered, and again for another card, size, view or
 * box; the stop runs before the next mount and with the scope. `ctx.mountLayout`,
 * `ctx.renderTile`, `ctx.mountFields` and `ctx.mountChildIcons` add the handed element to the
 * portal lists until the view lets it go.
 */
export function useMountedView<S extends HostSize>(options: MountedViewOptions<S>): MountedView {
  const { shell, size } = options;
  const layouts = shallowRef<readonly Portal<LayoutSpec>[]>([]);
  const tiles = shallowRef<readonly Portal<CardId>[]>([]);
  const forms = shallowRef<readonly Portal<null>[]>([]);
  const icons = shallowRef<HTMLElement | null>(null);
  const tileBox = shallowRef<TileBox | undefined>(undefined);
  const shown = shallowRef<FullContext | null>(null);
  const confirmAsk = shallowRef<ConfirmAsk | null>(null);
  const pickAsk = shallowRef<PickAsk | null>(null);
  const confirms = createPromptSlot(false);
  const picks = createPromptSlot<PickValue | null>(null);
  const confirm = (request: ConfirmOptions, signal: AbortSignal) =>
    confirms.open(signal, (answer) => {
      const ask = { key: (portalKeys += 1), request, answer };
      confirmAsk.value = ask;
      return () => {
        if (confirmAsk.value === ask) confirmAsk.value = null;
      };
    });
  const pick = (anchor: HTMLElement, options: PickOptions, signal: AbortSignal) =>
    picks.open(signal, (answer) => {
      const ask = { key: (portalKeys += 1), anchor, options, answer };
      pickAsk.value = ask;
      return () => {
        if (pickAsk.value === ask) pickAsk.value = null;
      };
    });
  const first = options.tile?.();
  const spanCell: ValueCell<TileSpan> | undefined = first ? tileSpanCell(first) : undefined;
  if (spanCell && options.tile) {
    const span = options.tile;
    watch(span, (next) => {
      if (next) spanCell.set(next);
    });
  }
  const mountLayout = portalInto(layouts);
  const renderTile = portalInto(tiles);
  const formInto = portalInto(forms);
  const mountFields = (el: HTMLElement) => formInto(el, null);
  const mountChildIcons = (el: HTMLElement): Disposable => {
    icons.value = el;
    return {
      unmount: () => {
        if (icons.value === el) icons.value = null;
      },
    };
  };
  let stop: (() => void) | undefined;
  const unmount = () => {
    stop?.();
    stop = undefined;
  };
  watch(
    [options.box, options.id, options.view],
    ([box, id, view]) => {
      unmount();
      if (!box || !view) return;
      const { store, registry } = shell.context;
      stop = mountCardView({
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
          if (ctx.size === "full" && options.recommended) shown.value = ctx;
          if (ctx.size === "thumbnail") tileBox.value = ctx.tile;
        },
      });
    },
    { immediate: true, flush: "post" },
  );
  onScopeDispose(unmount);
  return { layouts, tiles, forms, icons, tileBox, shown, confirmAsk, pickAsk };
}

/** Adds an element a view hands over to `list` with what it shows, until the view lets it go. */
function portalInto<T>(list: ShallowRef<readonly Portal<T>[]>) {
  return (el: HTMLElement, what: T): Disposable => {
    const key = (portalKeys += 1);
    list.value = [...list.value, { key, el, what }];
    return {
      unmount: () => {
        list.value = list.value.filter((p) => p.key !== key);
      },
    };
  };
}

/** The view box: fills the frame's body; the container a DOM view gets has the same classes. */
export const VIEW_BOX = "flex min-h-0 flex-1 flex-col";

/** The recommended actions of a full view (DS §3.9): the actions, their placement, dismissed. */
export function useRecommended(
  shell: VueShell,
  id: CardId,
  shown: Readonly<ShallowRef<FullContext | null>>,
): {
  readonly actions: () => readonly RecommendedAction[];
  readonly placement: () => "empty" | "strip" | null;
  readonly dismissed: Readonly<ShallowRef<boolean>>;
} {
  const { strings } = shell.context.config;
  let cached: { ctx: FullContext; actions: readonly RecommendedAction[] } | undefined;
  const actions = () => {
    const ctx = shown.value;
    if (!ctx) return [];
    if (cached?.ctx !== ctx) cached = { ctx, actions: recommendedOf(ctx, strings) };
    return cached.actions;
  };
  const dismissed = useWorkspace(
    shell.context.store,
    (state) => state.ui.dismissedActions?.includes(id) === true,
  );
  return {
    actions,
    placement: () => {
      const ctx = shown.value;
      return ctx ? recommendedPlacement(ctx, actions()) : null;
    },
    dismissed,
  };
}
