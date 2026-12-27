/**
 * Recommended actions (DS §3.9, spec 04-facts-query §6, 05-shell §4.2) on the Web Components
 * shell's stage, in vanilla DOM on shell-common/recommended.ts, as the React shell's: the card
 * type's actions for the full view's context, centred under the view while the card is empty (no
 * children, but it may hold some), else a strip above it with a dismiss button
 * (`ui.actions.dismiss`, kept per card). Each runs its `onClick` with the context, or makes its
 * `tool` call with caller `ui`; a refusal shows in a polite live line under them. Redrawn only when
 * the actions, their place or the dismissal change, so a focused button survives the change it
 * causes.
 */
import {
  type CardId,
  type CommandRegistry,
  type FullContext,
  type RecommendedAction,
  type WorkspaceStore,
} from "@/core";
import { cn } from "@/lib/cn";
import { nothingFocused } from "@/lib/dom";
import {
  recommendedIntent,
  recommendedOf,
  recommendedPlacement,
  runRecommended,
} from "@/shell-common/recommended";
import type { ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialog";
import { h, iconButton, iconElement, type IconResolver } from "@/shell-common/dom";

/** What the actions work with. */
export interface RecommendedSources {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  readonly strings: ShellStrings;
  readonly iconResolver: IconResolver | undefined;
  /** Keyboard focus to the stage H1 (after a dismiss took the focused button away). */
  readonly focusHeading: () => void;
}

/** The two places of one full view's actions, and the function that redraws them. */
export interface RecommendedSlots {
  /** Above the view (the strip). */
  readonly before: HTMLElement;
  /** Under the view (the empty state's actions). */
  readonly after: HTMLElement;
  /** A new context from the view's mount (`onContext`). */
  readonly setContext: (ctx: FullContext) => void;
  /** Re-reads the dismissal (every store change). */
  readonly sync: () => void;
  /** Whether the empty placement shows: the view box then sizes to its content. */
  readonly empty: () => boolean;
}

/** The slots of card `id`'s actions; `onLayout` runs when the placement changes. */
export function recommendedSlots(
  sources: RecommendedSources,
  id: CardId,
  onLayout: (empty: boolean) => void,
): RecommendedSlots {
  const { store, registry, strings, iconResolver } = sources;
  const before = h("div", { class: "contents" });
  const after = h("div", { class: "contents" });
  let ctx: FullContext | null = null;
  let actions: readonly RecommendedAction[] = [];
  let drawn = "";
  let empty = false;

  const block = (placement: "empty" | "strip") => {
    const strip = placement === "strip";
    const refusal = h("p", {
      "aria-live": "polite",
      class: "text-sm text-destructive empty:hidden",
    });
    const buttons = actions.map((action, i) => {
      const button = textButton("", recommendedIntent(action, i), {
        "data-recommended-action": action.label,
      });
      button.className = cn(button.className, "inline-flex items-center gap-1.5");
      button.replaceChildren(iconElement(action.icon, iconResolver, 16), action.label);
      button.addEventListener("click", () => {
        const now = actions[i];
        if (!ctx || !now) return;
        refusal.textContent = "";
        void runRecommended(registry, strings, ctx, now).then((text) => {
          refusal.textContent = text;
        });
      });
      return button;
    });
    const dismiss = strip
      ? iconButton(
          {
            icon: "x",
            label: strings.dismissSuggestions,
            className: "ml-auto shrink-0",
            onClick: () => {
              void registry.callTool("ui.actions.dismiss", { cardId: id }, "ui");
              requestAnimationFrame(() => {
                if (nothingFocused()) sources.focusHeading();
              });
            },
          },
          iconResolver,
        ).element
      : null;
    return h(
      "div",
      {
        "data-recommended-actions": placement,
        class: cn("flex shrink-0 flex-col gap-2", strip ? "mb-4" : "items-center px-6 pb-6"),
      },
      h(
        "div",
        { class: "flex items-start gap-2" },
        h(
          "div",
          {
            role: "group",
            "aria-label": strings.suggestedActions,
            class: cn("flex flex-wrap gap-2", !strip && "justify-center"),
          },
          ...buttons,
        ),
        dismiss,
      ),
      refusal,
    );
  };

  const sync = () => {
    if (!ctx) return;
    const placement = recommendedPlacement(ctx, actions);
    const dismissed = store.getState().ui.dismissedActions?.includes(id) === true;
    const shown = placement === "strip" && dismissed ? null : placement;
    const key = JSON.stringify([
      shown,
      actions.map((a, i) => [a.label, recommendedIntent(a, i), a.icon]),
    ]);
    const nowEmpty = shown === "empty";
    if (nowEmpty !== empty) {
      empty = nowEmpty;
      onLayout(empty);
    }
    if (key === drawn) return;
    drawn = key;
    before.replaceChildren(...(shown === "strip" ? [block("strip")] : []));
    after.replaceChildren(...(shown === "empty" ? [block("empty")] : []));
  };

  return {
    before,
    after,
    setContext: (next) => {
      ctx = next;
      actions = recommendedOf(next, strings);
      sync();
    },
    sync,
    empty: () => empty,
  };
}
