/** The breadcrumb's row (spec 05-shell §2.2): its crumbs, the width fold and the menus' entries. */
import { type CardNode, selectChildren } from "@/core";
import { crumbBase, type CrumbItem, crumbItems, crumbsOverflow } from "./breadcrumb";
import { typeIconRef } from "./icons";
import type { MenuEntry } from "./menuEntries";
import type { NativeShell } from "./nativeShell";

/** A crumb: a card on the path or the trail. */
export interface Crumb {
  readonly id: string;
  readonly title: string;
}

/** The crumb menu before an item: whose children it lists, which of them is on the path. */
export interface CrumbOwner {
  readonly owner: Crumb;
  readonly onPath: Crumb;
}

/** How many ancestors the width fit folded, for the row keyed `key`. */
export interface CrumbFold {
  readonly key: string;
  readonly count: number;
}

export const NO_FOLD: CrumbFold = { key: "", count: 0 };

export interface CrumbRow {
  /** The ancestors shown, with the `…` in place of the folded ones. */
  readonly items: CrumbItem<Crumb>[];
  /** The crumb menu before the item whose first path index is `at`, or null. */
  readonly owners: (at: number) => CrumbOwner | null;
  /** An ancestor is left to fold. */
  readonly foldable: boolean;
  /** Fits the row rendered in `ol`: the fold to render next, or null when it fits. */
  readonly refit: (ol: HTMLElement) => CrumbFold | null;
}

export function crumbsOf(nodes: readonly CardNode[]): readonly Crumb[] {
  return nodes.map(({ id, title }) => ({ id, title }));
}

/** The row of `crumbs` (root..current) and the `forward` trail; a `fold` of another row is void. */
export function crumbRow(
  crumbs: readonly Crumb[],
  forward: readonly Crumb[],
  fold: CrumbFold,
): CrumbRow {
  const full = [...crumbs, ...forward];
  const cards = full.map((c) => `${c.id}\u0000${c.title}`).join("\u0001");
  const key = `${cards}\u0002${String(crumbs.length)}`;
  const base = crumbBase(crumbs.length);
  const folded = fold.key === key ? Math.min(fold.count, base) : 0;
  const foldable = folded < base;
  return {
    items: crumbItems(crumbs, base - folded),
    owners: (at) => {
      const owner = full[at - 1];
      const onPath = full[at];
      return owner && onPath ? { owner, onPath } : null;
    },
    foldable,
    refit: (ol) => (crumbsOverflow(ol) && foldable ? { key, count: folded + 1 } : null),
  };
}

type Navigator = Pick<NativeShell, "context" | "actions">;

/** The `…` menu's entries: the ancestors hidden in `items`. */
export function hiddenCrumbEntries(
  { actions }: Navigator,
  items: readonly CrumbItem<Crumb>[],
): MenuEntry[] {
  const hidden = items.flatMap((item) => (item.kind === "more" ? item.hidden : []));
  return hidden.map((c) => ({
    kind: "item",
    key: c.id,
    label: c.title,
    onSelect: () => actions.navigate(c.id),
  }));
}

/**
 * A crumb menu's entries: the owner's children in child order with their type icons, the one on the
 * path current; read from the state when the menu opens.
 */
export function crumbMenuEntries(
  { context, actions }: Navigator,
  { owner, onPath }: CrumbOwner,
): MenuEntry[] {
  return selectChildren(context.store.getState().tree, owner.id).map((child) => ({
    kind: "item",
    key: child.id,
    label: child.title,
    icon: typeIconRef(child),
    current: child.id === onPath.id,
    onSelect: () => actions.navigate(child.id),
  }));
}
