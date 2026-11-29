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
  ref,
} from "vue";
import { selectChildren, selectCurrentPath } from "@/core";
import { useWorkspace } from "@/bindings/vue";
import {
  type CrumbItem,
  type CrumbTrail,
  crumbBase,
  crumbItems,
  crumbsOverflow,
  forwardTrail,
  watchCrumbSpace,
} from "@/shell-common/breadcrumb";
import { typeIconRef } from "@/shell-common/icons";
import type { MenuEntry } from "./menu";
import type { VueShell } from "./shell";

/** A crumb: a card on the path or the trail. */
export interface Crumb {
  readonly id: string;
  readonly title: string;
}

/**
 * The crumb menu before the item at a path index: whose children it lists, which is on the path.
 */
export interface CrumbOwner {
  readonly owner: Crumb;
  readonly onPath: Crumb;
}

/** What `useBreadcrumb` gives the template. */
export interface BreadcrumbState {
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
  const { context, actions } = shell;
  const path = useWorkspace(context.store, selectCurrentPath);
  const tree = useWorkspace(context.store, (state) => state.tree);
  const trail: CrumbTrail = { end: null };
  const crumbs = computed<readonly Crumb[]>(() =>
    path.value.map((n) => ({ id: n.id, title: n.title })),
  );
  const forward = computed<readonly Crumb[]>(() => {
    const focusId = path.value.at(-1)?.id;
    return context.config.chrome.crumbTrail && focusId
      ? forwardTrail(trail, tree.value, focusId).map((n) => ({ id: n.id, title: n.title }))
      : [];
  });
  const full = computed(() => [...crumbs.value, ...forward.value]);
  const pathKey = computed(
    () =>
      `${full.value.map((c) => `${c.id}\u0000${c.title}`).join("\u0001")}\u0002${String(crumbs.value.length)}`,
  );
  const fold = ref({ key: "", count: 0 });
  const base = computed(() => crumbBase(crumbs.value.length));
  const folded = computed(() =>
    fold.value.key !== pathKey.value ? 0 : Math.min(fold.value.count, base.value),
  );
  const items = computed(() => crumbItems(crumbs.value, base.value - folded.value));

  const refit = () => {
    const ol = list.value;
    if (!ol) return;
    const overflows = crumbsOverflow(ol);
    if (folded.value >= base.value || !overflows) return;
    fold.value = { key: pathKey.value, count: folded.value + 1 };
  };
  let stopSpace: (() => void) | undefined;
  onUpdated(refit);
  onMounted(() => {
    refit();
    if (!nav.value) return;
    stopSpace = watchCrumbSpace(nav.value, () => {
      fold.value = { key: "", count: 0 };
      requestAnimationFrame(refit);
    });
  });
  onBeforeUnmount(() => stopSpace?.());

  return {
    crumbs,
    current: computed(() => crumbs.value.at(-1)),
    forward,
    items,
    owners: (at) => {
      const owner = full.value[at - 1];
      const onPath = full.value[at];
      return owner && onPath ? { owner, onPath } : null;
    },
    moreEntries: () => {
      const hidden = items.value.find((item) => item.kind === "more");
      return hidden?.kind === "more"
        ? hidden.hidden.map((c) => ({
            kind: "item",
            key: c.id,
            label: c.title,
            onSelect: () => actions.navigate(c.id),
          }))
        : [];
    },
  };
}

/**
 * A crumb menu's entries (spec 05-shell §2.2): `ownerId`'s children in child order with their type
 * icons, the one on the path (`onPathId`) current; read from the state when the menu opens.
 */
export function crumbMenuEntries(shell: VueShell, ownerId: string, onPathId: string): MenuEntry[] {
  const { context, actions } = shell;
  return selectChildren(context.store.getState().tree, ownerId).map((child) => ({
    kind: "item",
    key: child.id,
    label: child.title,
    icon: typeIconRef(child),
    current: child.id === onPathId,
    onSelect: () => actions.navigate(child.id),
  }));
}
