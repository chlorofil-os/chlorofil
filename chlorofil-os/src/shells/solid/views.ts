/** Solid bindings for a card's view (spec 03-views §1); the rules are shell-common/viewHost.ts. */
import {
  type Accessor,
  createComputed,
  createEffect,
  createMemo,
  onCleanup,
  untrack,
} from "solid-js";
import type { CardId, CardView, ContextBySize, FullContext, Lazy, TileSpan } from "@/core";
import { useControllerSelect, useControllerSnapshot, useWorkspace } from "@/bindings/solid";
import {
  createLazyView,
  createViewHost,
  type LoadedView,
  type RecommendedReader,
  recommendedReader,
  sameTileBox,
  type ViewHostSnapshot,
} from "@/shell-common/viewHost";
import type { HostSize, MountSize } from "@/shell-common/viewMount";
import type { SolidShell } from "./shell";

/** The view `lazy()` names, loaded; again when `attempt` changes (Reload card, rule 5). */
export function useLoadedView<C>(
  shell: SolidShell,
  lazy: () => Lazy<CardView<C>> | undefined,
  card: () => { readonly id: CardId; readonly size: MountSize },
  attempt: () => number = () => 0,
): Accessor<LoadedView<C>> {
  const view = createLazyView<C>(shell);
  onCleanup(view.stop);
  const loaded = useControllerSnapshot(view);
  createComputed(() => {
    const current = lazy();
    attempt();
    untrack(() => view.follow(current, card));
  });
  return loaded;
}

/** What `useMountedView` mounts. */
interface MountedViewOptions<S extends HostSize> {
  readonly shell: SolidShell;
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

/** What the shell draws in and around the view, an accessor per part. */
type MountedView = { readonly [K in keyof ViewHostSnapshot]: Accessor<ViewHostSnapshot[K]> };

/** Mounts the view in `box` once that is rendered, and again for another card, view or box. */
export function useMountedView<S extends HostSize>(options: MountedViewOptions<S>): MountedView {
  const { shell, size, tile } = options;
  const host = createViewHost(shell, options);
  if (tile) {
    createComputed(() => {
      const span = tile();
      if (span) untrack(() => host.setSpan(span));
    });
  }
  const cardId = createMemo(() => options.id());
  const shownView = createMemo(() => options.view());
  createEffect(() => {
    const box = options.box();
    const id = cardId();
    const view = shownView();
    if (box && view) onCleanup(untrack(() => host.mount({ id, size, view, box })));
  });
  const part = <K extends keyof ViewHostSnapshot>(key: K) =>
    useControllerSelect(host, (now) => now[key]);
  return {
    layouts: part("layouts"),
    tiles: part("tiles"),
    forms: part("forms"),
    icons: part("icons"),
    tileBox: createMemo(part("tileBox"), undefined, { equals: sameTileBox }),
    shown: part("shown"),
    confirmAsk: part("confirmAsk"),
    pickAsk: part("pickAsk"),
  };
}

/** The recommended actions of card `id`'s full view, from the context it was given last. */
export function useRecommended(
  shell: SolidShell,
  id: CardId,
  shown: () => FullContext | null,
): RecommendedReader & { readonly dismissed: boolean } {
  const { store, config } = shell.context;
  const dismissed = useWorkspace(
    store,
    (state) => state.ui.dismissedActions?.includes(id) === true,
  );
  return {
    ...recommendedReader(config.strings, shown),
    get dismissed() {
      return dismissed();
    },
  };
}
