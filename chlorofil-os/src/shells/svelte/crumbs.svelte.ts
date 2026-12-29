/**
 * The breadcrumb's state (spec 05-shell §2.2): the current path with this breadcrumb's own forward trail, and the
 * ancestors folded into the `…`, one more while the row overflows.
 */
import { onMount, untrack } from "svelte";
import { selectCurrentPath } from "@/core";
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
import { workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

interface BreadcrumbState {
  readonly crumbs: readonly Crumb[];
  readonly current: Crumb | undefined;
  readonly forward: readonly Crumb[];
  readonly items: CrumbItem<Crumb>[];
  /** The crumb menu before the item whose first path index is `at`, or null. */
  readonly owners: (at: number) => CrumbOwner | null;
  /** The `…` menu's entries: the hidden ancestors. */
  readonly moreEntries: () => MenuEntry[];
}

/** The breadcrumb of `shell` drawn in `nav` with its crumbs in `list`. */
export function useBreadcrumb(
  shell: SvelteShell,
  nav: () => HTMLElement | undefined,
  list: () => HTMLElement | undefined,
): BreadcrumbState {
  const { context } = shell;
  const path = workspaceCurrent(context.store, selectCurrentPath);
  const tree = workspaceCurrent(context.store, (state) => state.tree);
  const trail: CrumbTrail = { end: null };
  const crumbs = $derived(crumbsOf(path.current));
  const forward = $derived.by((): readonly Crumb[] => {
    const focusId = path.current.at(-1)?.id;
    return context.config.chrome.crumbTrail && focusId
      ? crumbsOf(forwardTrail(trail, tree.current, focusId))
      : [];
  });
  let fold = $state.raw(NO_FOLD);
  const row = $derived(crumbRow(crumbs, forward, fold));
  const refit = () => {
    const ol = list();
    const next = ol && row.refit(ol);
    if (next) fold = next;
  };
  $effect(() => {
    void row;
    untrack(refit);
  });
  onMount(() => {
    const el = nav();
    if (!el) return;
    return watchCrumbSpace(el, () => {
      fold = NO_FOLD;
      requestAnimationFrame(refit);
    });
  });
  return {
    get crumbs() {
      return crumbs;
    },
    get current() {
      return crumbs.at(-1);
    },
    get forward() {
      return forward;
    },
    get items() {
      return row.items;
    },
    owners: (at) => row.owners(at),
    moreEntries: () => hiddenCrumbEntries(shell, row.items),
  };
}
