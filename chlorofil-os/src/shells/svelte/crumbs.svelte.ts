/**
 * The Svelte shell's breadcrumb (spec 05-shell §2.2), for `Breadcrumb.svelte` and
 * `CrumbMenu.svelte`: the current path and, with `chrome.crumbTrail`, its forward trail (decision
 * 186, this breadcrumb's own), the ancestors kept and folded into the `…`
 * (shell-common/breadcrumb.ts: five items at most, then one more folded while the row overflows,
 * re-fitted after each render and when the space around it changes), the owner of each
 * separator's crumb menu, and the menus' entries. Navigating is a zoom (the card actions'
 * `navigate`).
 */
import { onMount, untrack } from "svelte";
import { selectChildren, selectCurrentPath } from "@/core";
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
import type { MenuEntry } from "@/shell-common/menuEntries";
import { workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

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
  const { context, actions } = shell;
  const path = workspaceCurrent(context.store, selectCurrentPath);
  const tree = workspaceCurrent(context.store, (state) => state.tree);
  const trail: CrumbTrail = { end: null };
  const crumbs = $derived<readonly Crumb[]>(
    path.current.map((n) => ({ id: n.id, title: n.title })),
  );
  const forward = $derived.by((): readonly Crumb[] => {
    const focusId = path.current.at(-1)?.id;
    return context.config.chrome.crumbTrail && focusId
      ? forwardTrail(trail, tree.current, focusId).map((n) => ({ id: n.id, title: n.title }))
      : [];
  });
  const full = $derived([...crumbs, ...forward]);
  const pathKey = $derived(
    `${full.map((c) => `${c.id}\u0000${c.title}`).join("\u0001")}\u0002${String(crumbs.length)}`,
  );
  let fold = $state.raw({ key: "", count: 0 });
  const base = $derived(crumbBase(crumbs.length));
  const folded = $derived(fold.key !== pathKey ? 0 : Math.min(fold.count, base));
  const items = $derived(crumbItems(crumbs, base - folded));
  const refit = () => {
    const ol = list();
    if (!ol) return;
    const overflows = crumbsOverflow(ol);
    if (folded >= base || !overflows) return;
    fold = { key: pathKey, count: folded + 1 };
  };
  $effect(() => {
    void items;
    void forward;
    untrack(refit);
  });
  onMount(() => {
    const el = nav();
    if (!el) return;
    return watchCrumbSpace(el, () => {
      fold = { key: "", count: 0 };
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
      return items;
    },
    owners: (at) => {
      const owner = full[at - 1];
      const onPath = full[at];
      return owner && onPath ? { owner, onPath } : null;
    },
    moreEntries: () => {
      const hidden = items.find((item) => item.kind === "more");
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
 * A crumb menu's entries (spec 05-shell §2.2): `ownerId`'s children in child order with their
 * type icons, the one on the path (`onPathId`) current; read from the state when the menu opens.
 */
export function crumbMenuEntries(
  shell: SvelteShell,
  ownerId: string,
  onPathId: string,
): MenuEntry[] {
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
