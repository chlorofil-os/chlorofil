/**
 * The Solid shell's breadcrumb (spec 05-shell §2.2), for `Breadcrumb.tsx` and `CrumbMenu.tsx`: the
 * current path and, with `chrome.crumbTrail`, its forward trail (decision 186, this breadcrumb's
 * own), the ancestors kept and folded into the `…` (shell-common/breadcrumb.ts: five items at most,
 * then one more folded while the row overflows, re-fitted after each render and when the space
 * around it changes), the owner of each separator's crumb menu, and the menus' entries. Navigating
 * is a zoom (the card actions' `navigate`).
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

/** What `useBreadcrumb` gives the component. */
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
