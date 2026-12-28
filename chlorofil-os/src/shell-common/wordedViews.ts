/**
 * Card types whose views take the shell's wording (spec 05-shell §1.2 `strings`), such as the
 * built-in link views: for those the host mounts `views(strings)` instead of the type's own
 * `views`, which carry the default wording. Keyed by the definition's `views` object, not its name:
 * a spread copy (`{ ...trashType, label: "Bin" }`) keeps them, while an app's own type of the same
 * name (`note` with `builtInTypes: false`) or a copy with other `views` keeps its own. A card-type
 * module registers its builder; the host never imports it. Recommended actions (DS §3.9) are worded
 * the same way (`registerWordedActions`).
 */
import type {
  CardTypeDef,
  CardView,
  FullContext,
  Lazy,
  RecommendedAction,
  ThumbnailContext,
} from "@/core";
import type { ShellStrings } from "./strings";

/**
 * The thumbnail, full and (optional) Settings views worded by `strings`, each eager or lazy as on
 * the type's own `views`; made once per strings object by the builder. `D` is the type's data.
 */
export type WordedViews<D = unknown> = (strings: ShellStrings) => {
  readonly thumbnail: Lazy<CardView<ThumbnailContext>>;
  readonly full: Lazy<CardView<FullContext<D>>>;
  readonly settings?: Lazy<CardView<FullContext<D>>>;
};

/** `make`, called once per pair of its first two arguments. */
export function oncePerPair<
  A extends object,
  B extends object,
  R extends unknown[],
  T extends object,
>(make: (a: A, b: B, ...rest: R) => T): (a: A, b: B, ...rest: R) => T {
  const made = new WeakMap<A, WeakMap<B, T>>();
  return (a, b, ...rest) => {
    const forA = made.get(a) ?? new WeakMap<B, T>();
    made.set(a, forA);
    const value = forA.get(b) ?? make(a, b, ...rest);
    forA.set(b, value);
    return value;
  };
}

const byViews = new WeakMap<object, WordedViews>();
const viewsIn = oncePerPair((views: WordedViews, strings: ShellStrings) => views(strings));

/**
 * The host words cards of type `def`, and of any definition sharing its `views`, with `views`;
 * returns the function that removes it.
 */
export function registerWordedViews<D>(def: CardTypeDef<D>, views: WordedViews<D>): () => void {
  byViews.set(def.views, views);
  return () => {
    if (byViews.get(def.views) === views) byViews.delete(def.views);
  };
}

/** The worded-views builder for the type definition `def`'s `views`, if one is registered. */
export function wordedViewsOf(def: CardTypeDef): WordedViews | undefined {
  const worded = byViews.get(def.views);
  return worded && ((strings) => viewsIn(worded, strings));
}

/**
 * A type's recommended actions (DS §3.9) worded by `strings`, as `recommendedActions` takes them.
 */
type WordedActions = (strings: ShellStrings) => (ctx: FullContext) => readonly RecommendedAction[];

const byActions = new WeakMap<object, WordedActions>();

/**
 * The host words the recommended actions of `def`, and of any definition sharing its `views` (as
 * `registerWordedViews`), with `actions`; returns the function that removes it.
 */
export function registerWordedActions<D>(def: CardTypeDef<D>, actions: WordedActions): () => void {
  byActions.set(def.views, actions);
  return () => {
    if (byActions.get(def.views) === actions) byActions.delete(def.views);
  };
}

const actionsIn = oncePerPair((actions: WordedActions, strings: ShellStrings) => actions(strings));

/** The worded recommended actions of `def` for `strings`, if a builder is registered. */
export function wordedActionsOf(
  def: CardTypeDef,
  strings: ShellStrings,
): ReturnType<WordedActions> | undefined {
  const actions = byActions.get(def.views);
  return actions && actionsIn(actions, strings);
}
