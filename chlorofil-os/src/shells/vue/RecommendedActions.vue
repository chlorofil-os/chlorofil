<script setup lang="ts">
/**
 * Recommended actions (DS §3.9) as buttons, the first primary unless it says otherwise, wrapping;
 * each runs its `onClick`, or makes its `tool` call with caller `ui` (shell-common/recommended.ts).
 * `empty`: centred under the view's empty-state copy. `strip`: at the top of a populated full
 * view, with a dismiss button (`ui.actions.dismiss`, kept per card in `ui`). A refused action
 * shows its reason in a polite live line under them.
 */
import { type PropType, ref } from "vue";
import { type FullContext, type RecommendedAction, TIP_ATTR } from "@/core";
import { cn } from "@/lib/cn";
import { nothingFocused } from "@/lib/dom";
import { buttonBase, buttonVariant, iconButton, iconButtonPad } from "@/shell-common/classes";
import { recommendedIntent, runRecommended } from "@/shell-common/recommended";
import { focusStageHeading } from "@/shell-common/stageHeading";
import type { VueShell } from "./shell";
import Icon from "./Icon.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  ctx: { type: Object as PropType<FullContext>, required: true },
  actions: { type: Array as PropType<readonly RecommendedAction[]>, required: true },
  placement: { type: String as PropType<"empty" | "strip">, required: true },
});
const { registry, config } = props.shell.context;
const { strings } = config;
const refusal = ref("");
const strip = props.placement === "strip";
const run = (action: RecommendedAction) => {
  refusal.value = "";
  void runRecommended(registry, strings, props.ctx, action).then((text) => {
    refusal.value = text;
  });
};
const dismiss = () => {
  void registry.callTool("ui.actions.dismiss", { cardId: props.ctx.id }, "ui");
  requestAnimationFrame(() => {
    if (nothingFocused()) focusStageHeading();
  });
};
const dismissAttrs = { [TIP_ATTR]: strings.dismissSuggestions };
</script>

<template>
  <div
    :data-recommended-actions="placement"
    :class="cn('flex shrink-0 flex-col gap-2', strip ? 'mb-4' : 'items-center px-6 pb-6')"
  >
    <div class="flex items-start gap-2">
      <div
        role="group"
        :aria-label="strings.suggestedActions"
        :class="cn('flex flex-wrap gap-2', !strip && 'justify-center')"
      >
        <button
          v-for="(action, i) in actions"
          :key="action.label"
          type="button"
          :class="
            cn(
              buttonBase,
              buttonVariant[recommendedIntent(action, i)],
              'inline-flex items-center gap-1.5',
            )
          "
          @click="run(action)"
        >
          <Icon :icon="action.icon" :px="16" :resolver="shell.iconResolver" />
          {{ action.label }}
        </button>
      </div>
      <button
        v-if="strip"
        type="button"
        v-bind="dismissAttrs"
        :aria-label="strings.dismissSuggestions"
        :class="cn(iconButton, iconButtonPad.sm, 'ml-auto shrink-0')"
        @click="dismiss"
      >
        <Icon :icon="{ name: 'x' }" :px="16" :resolver="shell.iconResolver" />
      </button>
    </div>
    <p aria-live="polite" class="text-sm text-destructive empty:hidden">{{ refusal }}</p>
  </div>
</template>
