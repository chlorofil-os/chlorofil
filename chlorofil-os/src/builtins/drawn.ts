/** What the framework-free built-in views and types of src/builtins share. */
import {
  type CardTypeDef,
  type CardView,
  type IconRef,
  isPlainObject,
  type Summary,
  type SummaryTone,
} from "@/core";
import { cn } from "@/lib/cn";
import { h, iconElement } from "@/shell-common/dom";
import { DEFAULT_SHELL_STRINGS, type ShellStrings } from "@/shell-common/strings";
import { registerWordedViews, type WordedViews } from "@/shell-common/wordedViews";

/** What a draw made: the element appended to the view's container and what to release with it. */
interface Drawn {
  readonly el: Element;
  readonly unmount?: () => void;
}

/**
 * A view whose content `draw` makes again (a fresh element in the container, no wrapper) only
 * when `keyOf` of the context changes, once what the last one held is released; `refresh` brings it
 * up to date otherwise. `draw` returning null shows nothing.
 */
export function drawnView<C>(
  keyOf: (ctx: C) => string,
  draw: (ctx: C) => Drawn | null,
  refresh?: (el: Element, ctx: C) => void,
): CardView<C> {
  return {
    mount(container, first) {
      let key = keyOf(first);
      let drawn = draw(first);
      if (drawn) container.append(drawn.el);
      return {
        update(next) {
          const nextKey = keyOf(next);
          if (nextKey === key) {
            if (drawn) refresh?.(drawn.el, next);
            return;
          }
          key = nextKey;
          const last = drawn;
          last?.unmount?.();
          drawn = draw(next);
          if (drawn && last) last.el.replaceWith(drawn.el);
          else if (drawn) container.append(drawn.el);
          else last?.el.remove();
        },
        unmount() {
          drawn?.unmount?.();
          drawn?.el.remove();
        },
      };
    },
  };
}

/** `build(strings)` made once per strings object, as the shells pick worded views. */
export function oncePerStrings<V extends object>(
  build: (strings: ShellStrings) => V,
): (strings: ShellStrings) => V {
  const made = new WeakMap<ShellStrings, V>();
  return (strings) => {
    let views = made.get(strings);
    if (!views) {
      views = build(strings);
      made.set(strings, views);
    }
    return views;
  };
}

const TONE: Readonly<Record<SummaryTone, string>> = {
  neutral: "bg-muted text-foreground",
  info: "bg-chlorofil-info/15 text-chlorofil-info",
  success: "bg-chlorofil-success/15 text-chlorofil-success",
  warning: "bg-chlorofil-warning/15 text-chlorofil-warning",
  danger: "bg-destructive/15 text-destructive",
};

/** A status pill in its summary tone. */
export function statusPill(label: string, tone: SummaryTone): HTMLElement {
  return h(
    "span",
    { class: cn("self-start rounded-sm px-1.5 py-0.5 text-xs font-medium", TONE[tone]) },
    label,
  );
}

/**
 * DS §3.8: `icon` in a muted circle (not with `circle` false, a short tile) above the copy (italic
 * for a text); `compact` in a tile, else padded by `padding`.
 */
export function iconEmptyState(
  icon: IconRef,
  copy: string | HTMLElement,
  compact: boolean,
  circle = true,
  padding = "py-6",
): HTMLElement {
  return h(
    "div",
    {
      class: cn(
        "flex flex-1 flex-col items-center justify-center text-center",
        compact ? "h-full gap-2 p-2" : `gap-4 px-6 ${padding}`,
      ),
    },
    circle
      ? h(
          "div",
          {
            class:
              "flex h-12 w-12 items-center justify-center rounded-full border border-muted-foreground bg-muted text-muted-foreground dark:border-transparent",
          },
          iconElement(icon, undefined, 24),
        )
      : null,
    typeof copy === "string"
      ? h("p", { class: "max-w-prose text-sm italic text-muted-foreground" }, copy)
      : copy,
  );
}

/** The data of a system card: none. */
export type NoData = Readonly<Record<string, never>>;

/**
 * A system card, its `views` registered as worded: one per workspace, without data or children, that
 * stays where it is made and is not copied.
 */
export function systemCard(
  card: Pick<CardTypeDef, "type" | "label" | "icon">,
  views: WordedViews<NoData>,
  summarize: () => Summary = () => ({}),
): CardTypeDef<NoData> {
  const def: CardTypeDef<NoData> = {
    ...card,
    defaultData: () => ({}),
    isValid: (data: unknown): data is NoData =>
      isPlainObject(data) && Object.keys(data).length === 0,
    acceptsChildren: false,
    singleton: true,
    defaultCapabilities: { canMoveOut: false, canCopy: false },
    suggestTitle: () => card.label,
    summarize,
    views: views(DEFAULT_SHELL_STRINGS),
  };
  registerWordedViews(def, views);
  return def;
}
