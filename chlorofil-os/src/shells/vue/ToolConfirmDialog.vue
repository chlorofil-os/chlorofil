<script setup lang="ts">
/**
 * The command registry's confirmation (spec 07-commands §4), as the React shell's
 * `ToolConfirmDialog`, what the dialog queue's `confirm` slot opens: tool title, caller, target
 * card number (where the shell shows it) and title, and behind a "Details" disclosure the
 * arguments as formatted JSON, strings cut at 200 characters with a "Show all" toggle. Cancel is
 * the default button; closing in any other way declines. Mounted once per request (keyed), so
 * the disclosure starts closed for each. Every word is the shell's `strings`
 * (shell-common/confirm.ts through dialogs.ts `toolConfirmText`).
 */
import { computed, type PropType, ref } from "vue";
import type { ConfirmAnswer, ConfirmRequest } from "@/core";
import { cn } from "@/lib/cn";
import { focusRing, scrollArea } from "@/shell-common/classes";
import { textButton, toolConfirmText } from "@/shell-common/dialogParts";
import type { VueShell } from "./shell";
import ConfirmDialog from "./ConfirmDialog.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  request: { type: Object as PropType<ConfirmRequest>, required: true },
});
const emit = defineEmits<{ answer: [confirmed: ConfirmAnswer] }>();
const { strings } = props.shell.context.config;
const text = computed(() => toolConfirmText(props.shell.context, props.request));
const showAll = ref(false);
const detailsOpen = ref(false);
const onToggle = (event: Event) => {
  detailsOpen.value = event.currentTarget instanceof HTMLDetailsElement && event.currentTarget.open;
};
</script>

<template>
  <ConfirmDialog
    :title="text.title"
    :message="text.message"
    :confirm-label="strings.allow"
    :cancel-label="strings.cancel"
    confirm-answer="once"
    @cancel="emit('answer', false)"
    @confirm="emit('answer', true)"
  >
    <template v-if="request.remember" #actions>
      <button
        type="button"
        data-confirm-answer="session"
        :class="textButton()"
        @click="emit('answer', 'session')"
      >
        {{ strings.allowSession }}
      </button>
      <button
        type="button"
        data-confirm-answer="always"
        :class="textButton()"
        @click="emit('answer', 'always')"
      >
        {{ strings.allowAlways }}
      </button>
    </template>
    <details :open="detailsOpen" class="mt-3" @toggle="onToggle">
      <summary
        :class="
          cn(
            'w-fit cursor-pointer rounded-sm text-xs text-muted-foreground hover:text-foreground',
            focusRing,
          )
        "
      >
        {{ strings.confirmDetails }}
      </summary>
      <pre
        :class="
          cn(
            'mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-background p-3 font-mono text-xs text-foreground',
            scrollArea,
          )
        "
        >{{ showAll ? text.full : text.short }}</pre
      >
      <button
        v-if="text.full !== text.short"
        type="button"
        :class="cn('mt-1 rounded-sm text-xs text-primary hover:underline', focusRing)"
        @click="showAll = !showAll"
      >
        {{ showAll ? strings.showLess : strings.showAll }}
      </button>
    </details>
  </ConfirmDialog>
</template>
