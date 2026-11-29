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
import { selectChildren, selectCurrentPath } from "@/core";
import { useWorkspace } from "@/bindings/solid";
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
import type { SolidShell } from "./shell";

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

/** What `useBreadcrumb` gives the component. */
export interface BreadcrumbState {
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
  const { context, actions } = shell;
  const path = useWorkspace(context.store, selectCurrentPath);
  const tree = useWorkspace(context.store, (state) => state.tree);
  const trail: CrumbTrail = { end: null };
  const crumbs = createMemo<readonly Crumb[]>(() =>
    path().map((n) => ({ id: n.id, title: n.title })),
  );
  const forward = createMemo<readonly Crumb[]>(() => {
    const focusId = path().at(-1)?.id;
    return context.config.chrome.crumbTrail && focusId
      ? forwardTrail(trail, tree(), focusId).map((n) => ({ id: n.id, title: n.title }))
      : [];
  });
  const full = createMemo(() => [...crumbs(), ...forward()]);
  const pathKey = createMemo(
    () =>
      `${full()
        .map((c) => `${c.id}\u0000${c.title}`)
        .join("\u0001")}\u0002${String(crumbs().length)}`,
  );
  const [fold, setFold] = createSignal({ key: "", count: 0 });
  const base = createMemo(() => crumbBase(crumbs().length));
  const folded = createMemo(() => (fold().key !== pathKey() ? 0 : Math.min(fold().count, base())));
  const items = createMemo(() => crumbItems(crumbs(), base() - folded()));

  const refit = () => {
    const ol = list();
    if (!ol) return;
    const overflows = crumbsOverflow(ol);
    if (folded() >= base() || !overflows) return;
    setFold({ key: pathKey(), count: folded() + 1 });
  };
  createEffect(() => {
    items();
    forward();
    untrack(refit);
  });
  onMount(() => {
    const el = nav();
    if (!el) return;
    onCleanup(
      watchCrumbSpace(el, () => {
        setFold({ key: "", count: 0 });
        requestAnimationFrame(refit);
      }),
    );
  });

  return {
    crumbs,
    current: () => crumbs().at(-1),
    forward,
    items,
    owners: (at) => {
      const owner = full()[at - 1];
      const onPath = full()[at];
      return owner && onPath ? { owner, onPath } : null;
    },
    moreEntries: () => {
      const hidden = items().find((item) => item.kind === "more");
      return hidden?.kind === "more"
        ? hidden.hidden.map((c) => ({
            kind: "item",
            key: c.id,
            label: c.title,
            onSelect: () => {
              actions.navigate(c.id);
            },
          }))
        : [];
    },
  };
}

/**
 * A crumb menu's entries (spec 05-shell §2.2): `ownerId`'s children in child order with their type
 * icons, the one on the path (`onPathId`) current; read from the state when the menu opens.
 */
export function crumbMenuEntries(
  shell: SolidShell,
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
    onSelect: () => {
      actions.navigate(child.id);
    },
  }));
}
