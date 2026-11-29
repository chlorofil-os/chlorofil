/**
 * Small helpers the framework-free built-in views of src/builtins share (decision 220): a view
 * drawn again whenever a key of its context changes, the worded-views memo per strings object,
 * a summary-tone pill, and the DS §3.8 empty state.
 */
import type { CardView, IconRef, SummaryTone } from "@/core";
import { cn } from "@/lib/cn";
import { h, iconElement } from "@/shell-common/dom";
import type { ShellStrings } from "@/shell-common/strings";

/** What a draw made: the element appended to the view's container and what to release with it. */
export interface Drawn {
  readonly el: Element;
  readonly unmount?: () => void;
}

/**
 * A view whose content `draw` makes again (a fresh element in the container, no wrapper) only
 * when `keyOf` of the context changes; `draw` returning null shows nothing.
 */
export function drawnView<C>(
  keyOf: (ctx: C) => string,
  draw: (ctx: C) => Drawn | null,
): CardView<C> {
  return {
    mount(container, first) {
      let key = keyOf(first);
      let drawn = draw(first);
      if (drawn) container.append(drawn.el);
      const clear = () => {
        drawn?.unmount?.();
        drawn?.el.remove();
        drawn = null;
      };
      return {
        update(next) {
          const nextKey = keyOf(next);
          if (nextKey === key) return;
          key = nextKey;
          const fresh = draw(next);
          if (fresh && drawn) drawn.el.replaceWith(fresh.el);
          else if (fresh) container.append(fresh.el);
          drawn?.unmount?.();
          if (!fresh) drawn?.el.remove();
          drawn = fresh;
        },
        unmount: clear,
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
 * DS §3.8: `icon` in a muted circle (not with `circle` false, a short tile) above the italic copy;
 * `compact` in a tile.
 */
export function iconEmptyState(
  icon: IconRef,
  text: string,
  compact: boolean,
  circle = true,
): HTMLElement {
  return h(
    "div",
    {
      class: cn(
        "flex flex-1 flex-col items-center justify-center text-center",
        compact ? "h-full gap-2 p-2" : "gap-4 px-6 py-6",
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
    h("p", { class: "max-w-prose text-sm italic text-muted-foreground" }, text),
  );
}
