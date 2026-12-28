/**
 * The Vue shell's breadcrumb (spec 05-shell §2.2), for `Breadcrumb.vue` and `CrumbMenu.vue`: the
 * current path and, with `chrome.crumbTrail`, its forward trail (decision 186, this breadcrumb's
 * own), the ancestors kept and folded into the `…` (shell-common/breadcrumb.ts: five items at most,
 * then one more folded while the row overflows, re-fitted when the space around it changes), the
 * owner of each separator's crumb menu, and the menus' entries. Navigating is a zoom (the card
 * actions' `navigate`).
 */
import {
  computed,
  type ComputedRef,
  onBeforeUnmount,
  onMounted,
  onUpdated,
  type Ref,
  shallowRef,
} from "vue";
import { selectCurrentPath } from "@/core";
import { useWorkspace } from "@/bindings/vue";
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
import type { MenuEntry } from "./menu";
import type { VueShell } from "./shell";

/** What `useBreadcrumb` gives the template. */
interface BreadcrumbState {
  readonly crumbs: ComputedRef<readonly Crumb[]>;
  readonly current: ComputedRef<Crumb | undefined>;
  readonly forward: ComputedRef<readonly Crumb[]>;
  readonly items: ComputedRef<CrumbItem<Crumb>[]>;
  /** The crumb menu before the item whose first path index is `at`, or null. */
  readonly owners: (at: number) => CrumbOwner | null;
  /** The `…` menu's entries: the hidden ancestors. */
  readonly moreEntries: () => MenuEntry[];
}

/** The breadcrumb of `shell` drawn in `nav` with its crumbs in `list`. */
export function useBreadcrumb(
  shell: VueShell,
  nav: Readonly<Ref<HTMLElement | null>>,
  list: Readonly<Ref<HTMLElement | null>>,
): BreadcrumbState {
  const { context } = shell;
  const path = useWorkspace(context.store, selectCurrentPath);
  const tree = useWorkspace(context.store, (state) => state.tree);
  const trail: CrumbTrail = { end: null };
  const crumbs = computed(() => crumbsOf(path.value));
  const forward = computed<readonly Crumb[]>(() => {
    const focusId = path.value.at(-1)?.id;
    return context.config.chrome.crumbTrail && focusId
      ? crumbsOf(forwardTrail(trail, tree.value, focusId))
      : [];
  });
  const fold = shallowRef(NO_FOLD);
  const row = computed(() => crumbRow(crumbs.value, forward.value, fold.value));
  const items = computed(() => row.value.items);
  const refit = () => {
    const next = list.value && row.value.refit(list.value);
    if (next) fold.value = next;
  };
  let stopSpace: (() => void) | undefined;
  onUpdated(refit);
  onMounted(() => {
    refit();
    if (!nav.value) return;
    stopSpace = watchCrumbSpace(nav.value, () => {
      fold.value = NO_FOLD;
      requestAnimationFrame(refit);
    });
  });
  onBeforeUnmount(() => stopSpace?.());

  return {
    crumbs,
    current: computed(() => crumbs.value.at(-1)),
    forward,
    items,
    owners: (at) => row.value.owners(at),
    moreEntries: () => hiddenCrumbEntries(shell, items.value),
  };
}
