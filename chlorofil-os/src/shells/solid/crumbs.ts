/**
 * The breadcrumb's state (spec 05-shell §2.2): the current path with this breadcrumb's own forward
 * trail, and the ancestors folded into the `…`, one more while the row overflows.
 */
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  untrack,
} from "solid-js";
import { selectCurrentPath } from "@/core";
import { useWorkspace } from "@/bindings/solid";
import {
  type CrumbItem,
  type CrumbTrail,
  forwardTrail,
  watchCrumbSpace,
} from "@/shell-common/breadcrumb";
import {
  type Crumb,
  type CrumbOwner,
  crumbRow,
  crumbsOf,
  hiddenCrumbEntries,
  NO_FOLD,
} from "@/shell-common/crumbRow";
import type { MenuEntry } from "@/shell-common/menuEntries";
import type { SolidShell } from "./shell";

interface BreadcrumbState {
  readonly crumbs: Accessor<readonly Crumb[]>;
  readonly current: Accessor<Crumb | undefined>;
  readonly forward: Accessor<readonly Crumb[]>;
  readonly items: Accessor<CrumbItem<Crumb>[]>;
  /** The crumb menu before the item whose first path index is `at`, or null. */
  readonly owners: (at: number) => CrumbOwner | null;
  /** The `…` menu's entries: the hidden ancestors. */
  readonly moreEntries: () => MenuEntry[];
}

/** The breadcrumb of `shell` drawn in `nav` with its crumbs in `list`. */
export function useBreadcrumb(
  shell: SolidShell,
  nav: () => HTMLElement | undefined,
  list: () => HTMLElement | undefined,
): BreadcrumbState {
  const { context } = shell;
  const path = useWorkspace(context.store, selectCurrentPath);
  const tree = useWorkspace(context.store, (state) => state.tree);
  const trail: CrumbTrail = { end: null };
  const crumbs = createMemo(() => crumbsOf(path()));
  const forward = createMemo<readonly Crumb[]>(() => {
    const focusId = path().at(-1)?.id;
    return context.config.chrome.crumbTrail && focusId
      ? crumbsOf(forwardTrail(trail, tree(), focusId))
      : [];
  });
  const [fold, setFold] = createSignal(NO_FOLD);
  const row = createMemo(() => crumbRow(crumbs(), forward(), fold()));
  const items = createMemo(() => row().items);
  const refit = () => {
    const ol = list();
    const next = ol && row().refit(ol);
    if (next) setFold(next);
  };
  createEffect(() => {
    row();
    untrack(refit);
  });
  onMount(() => {
    const el = nav();
    if (!el) return;
    onCleanup(
      watchCrumbSpace(el, () => {
        setFold(NO_FOLD);
        requestAnimationFrame(refit);
      }),
    );
  });

  return {
    crumbs,
    current: () => crumbs().at(-1),
    forward,
    items,
    owners: (at) => row().owners(at),
    moreEntries: () => hiddenCrumbEntries(shell, items()),
  };
}
