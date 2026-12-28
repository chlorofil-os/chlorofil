/** Svelte bindings for a card's view (spec 03-views §1); the rules are shell-common/viewHost.ts. */
import { onDestroy, untrack } from "svelte";
import type { CardId, CardView, ContextBySize, FullContext, Lazy, TileSpan } from "@/core";
import { controllerState } from "@/bindings/svelte";
import {
  createLazyView,
  createViewHost,
  type LoadedView,
  type RecommendedReader,
  recommendedReader,
  type ViewHostSnapshot,
} from "@/shell-common/viewHost";
import type { HostSize, MountSize } from "@/shell-common/viewMount";
import { type Current, workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** The view `lazy()` names, loaded; again when `attempt` changes (Reload card, rule 5). */
export function useLoadedView<C>(
  shell: SvelteShell,
  lazy: () => Lazy<CardView<C>> | undefined,
  card: () => { readonly id: CardId; readonly size: MountSize },
  attempt: () => number = () => 0,
): Current<LoadedView<C>> {
  const view = createLazyView<C>(shell);
  onDestroy(view.stop);
  const wanted = $derived(lazy());
  const tries = $derived(attempt());
  $effect.pre(() => {
    const current = wanted;
    void tries;
    untrack(() => view.follow(current, card));
  });
  return controllerState(view);
}

/** What `useMountedView` mounts. */
interface MountedViewOptions<S extends HostSize> {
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

/** What the shell draws in and around the view, a reactive value per part. */
type MountedView = { readonly [K in keyof ViewHostSnapshot]: Current<ViewHostSnapshot[K]> };

/**
 * Mounts the view in `box` once that is rendered, and again for another card, view or box. The
 * effect reads the card and the view through `$derived`: the same view read anew mounts nothing.
 */
export function useMountedView<S extends HostSize>(options: MountedViewOptions<S>): MountedView {
  const { shell, size, tile } = options;
  const host = createViewHost(shell, options);
  if (tile) {
    const setSpan = (span: TileSpan | undefined) => {
      if (span) host.setSpan(span);
    };
    setSpan(tile());
    $effect.pre(() => {
      const span = tile();
      untrack(() => setSpan(span));
    });
  }
  const shownView = $derived(options.view());
  const shownId = $derived(options.id());
  $effect(() => {
    const box = options.box();
    const id = shownId;
    const view = shownView;
    if (!box || !view) return;
    return untrack(() => host.mount({ id, size, view, box }));
  });
  const part = <K extends keyof ViewHostSnapshot>(key: K) =>
    controllerState(host, (now) => now[key]);
  return {
    layouts: part("layouts"),
    tiles: part("tiles"),
    forms: part("forms"),
    icons: part("icons"),
    tileBox: part("tileBox"),
    shown: part("shown"),
    confirmAsk: part("confirmAsk"),
    pickAsk: part("pickAsk"),
  };
}

/** The recommended actions of card `id`'s full view, from the context it was given last. */
export function useRecommended(
  shell: SvelteShell,
  id: CardId,
  shown: () => FullContext | null,
): RecommendedReader & { readonly dismissed: boolean } {
  const { store, config } = shell.context;
  const dismissed = workspaceCurrent(
    store,
    (state) => state.ui.dismissedActions?.includes(id) === true,
  );
  return {
    ...recommendedReader(config.strings, shown),
    get dismissed() {
      return dismissed.current;
    },
  };
}
