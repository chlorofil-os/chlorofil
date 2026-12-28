/** Vue bindings for a card's view (spec 03-views §1); the rules are shell-common/viewHost.ts. */
import { onScopeDispose, type Ref, type ShallowRef, watch } from "vue";
import type { CardId, CardView, ContextBySize, FullContext, Lazy, TileSpan } from "@/core";
import { useControllerSelect, useControllerSnapshot, useWorkspace } from "@/bindings/vue";
import type { Stop } from "@/shell-common/controller";
import {
  createLazyView,
  createViewHost,
  type LoadedView,
  type RecommendedReader,
  recommendedReader,
  type ViewHostSnapshot,
} from "@/shell-common/viewHost";
import type { HostSize, MountSize } from "@/shell-common/viewMount";
import type { VueShell } from "./shell";

/** The view `lazy()` names, loaded; again when `attempt` changes (Reload card, rule 5). */
export function useLoadedView<C>(
  shell: VueShell,
  lazy: () => Lazy<CardView<C>> | undefined,
  card: () => { readonly id: CardId; readonly size: MountSize },
  attempt: () => number = () => 0,
): Readonly<ShallowRef<LoadedView<C>>> {
  const view = createLazyView<C>(shell);
  onScopeDispose(view.stop);
  watch([lazy, attempt] as const, ([current]) => view.follow(current, card), { immediate: true });
  return useControllerSnapshot(view);
}

/** What `useMountedView` mounts. */
interface MountedViewOptions<S extends HostSize> {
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

/** What the shell draws in and around the view, a ref per part. */
type MountedView = {
  readonly [K in keyof ViewHostSnapshot]: Readonly<ShallowRef<ViewHostSnapshot[K]>>;
};

/** Mounts the view in `box` once that is rendered, and again for another card, view or box. */
export function useMountedView<S extends HostSize>(options: MountedViewOptions<S>): MountedView {
  const { shell, size, tile } = options;
  const host = createViewHost(shell, options);
  if (tile) {
    watch(
      tile,
      (span) => {
        if (span) host.setSpan(span);
      },
      { immediate: true },
    );
  }
  let stop: Stop | undefined;
  const unmount = () => {
    stop?.();
    stop = undefined;
  };
  watch(
    [options.box, options.id, options.view],
    ([box, id, view]) => {
      unmount();
      if (box && view) stop = host.mount({ id, size, view, box });
    },
    { immediate: true, flush: "post" },
  );
  onScopeDispose(unmount);
  const usePart = <K extends keyof ViewHostSnapshot>(key: K) =>
    useControllerSelect(host, (now) => now[key]);
  return {
    layouts: usePart("layouts"),
    tiles: usePart("tiles"),
    forms: usePart("forms"),
    icons: usePart("icons"),
    tileBox: usePart("tileBox"),
    shown: usePart("shown"),
    confirmAsk: usePart("confirmAsk"),
    pickAsk: usePart("pickAsk"),
  };
}

/** The recommended actions of a full view (DS §3.9): the actions, their placement, dismissed. */
export function useRecommended(
  shell: VueShell,
  id: CardId,
  shown: Readonly<ShallowRef<FullContext | null>>,
): RecommendedReader & { readonly dismissed: Readonly<ShallowRef<boolean>> } {
  const { store, config } = shell.context;
  return {
    ...recommendedReader(config.strings, () => shown.value),
    dismissed: useWorkspace(store, (state) => state.ui.dismissedActions?.includes(id) === true),
  };
}
