/**
 * Recommended actions (DS §3.9) as buttons, the first primary unless it says otherwise, wrapping;
 * each runs its `onClick`, or makes its `tool` call with caller `ui` (shell-common/recommended.ts).
 * `empty`: centred under the view's empty-state copy. `strip`: at the top of a populated full
 * view, with a dismiss button (`ui.actions.dismiss`, kept per card in `ui`). A refused action
 * shows its reason in a polite live line under them.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, For, type JSX, Show } from "solid-js";
import { type FullContext, type RecommendedAction, TIP_ATTR } from "@/core";
import { cn } from "@/lib/cn";
import { nothingFocused } from "@/lib/dom";
import { buttonBase, buttonVariant, iconButton, iconButtonPad } from "@/shell-common/classes";
import { recommendedIntent, runRecommended } from "@/shell-common/recommended";
import { focusStageHeading } from "@/shell-common/stageHeading";
import type { SolidShell } from "./shell";
import { Icon } from "./Icon";

export function RecommendedActions(props: {
  shell: SolidShell;
  ctx: FullContext;
  actions: readonly RecommendedAction[];
  placement: "empty" | "strip";
}): JSX.Element {
  const { registry, config } = props.shell.context;
  const { strings } = config;
  const [refusal, setRefusal] = createSignal("");
  const strip = () => props.placement === "strip";
  const run = (action: RecommendedAction) => {
    setRefusal("");
    void runRecommended(registry, strings, props.ctx, action).then((text) => {
      setRefusal(text);
    });
  };
  const dismiss = () => {
    void registry.callTool("ui.actions.dismiss", { cardId: props.ctx.id }, "ui");
    requestAnimationFrame(() => {
      if (nothingFocused()) focusStageHeading();
    });
  };
  const dismissAttrs = { [TIP_ATTR]: strings.dismissSuggestions };
  return (
    <div
      data-recommended-actions={props.placement}
      class={cn("flex shrink-0 flex-col gap-2", strip() ? "mb-4" : "items-center px-6 pb-6")}
    >
      <div class="flex items-start gap-2">
        <div
          role="group"
          aria-label={strings.suggestedActions}
          class={cn("flex flex-wrap gap-2", !strip() && "justify-center")}
        >
          <For each={props.actions}>
            {(action, i) => (
              <button
                type="button"
                class={cn(
                  buttonBase,
                  buttonVariant[recommendedIntent(action, i())],
                  "inline-flex items-center gap-1.5",
                )}
                on:click={() => {
                  run(action);
                }}
              >
                <Icon icon={action.icon} px={16} resolver={props.shell.iconResolver} />
                {action.label}
              </button>
            )}
          </For>
        </div>
        <Show when={strip()}>
          <button
            type="button"
            {...dismissAttrs}
            aria-label={strings.dismissSuggestions}
            class={cn(iconButton, iconButtonPad.sm, "ml-auto shrink-0")}
            on:click={dismiss}
          >
            <Icon icon={{ name: "x" }} px={16} resolver={props.shell.iconResolver} />
          </button>
        </Show>
      </div>
      <p aria-live="polite" class="text-sm text-destructive empty:hidden">
        {refusal()}
      </p>
    </div>
  );
}
