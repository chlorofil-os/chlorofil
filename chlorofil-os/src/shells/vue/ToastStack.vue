<script setup lang="ts">
/**
 * The toast stack (spec 05-shell §5.1), drawn from the toasts' controller
 * (shell-common/toastController.ts) as the React shell's `ToastStack`: the store's notices, newest
 * last, in a polite live region (an `error` toast is `role="alert"`), each with its text, its
 * action (`aria-disabled` while its tool refuses, so an Undo whose change is no longer the newest
 * is off) and Dismiss; hover and focus pause its clear timer. A manual popover that joins the open
 * modal dialog (decision 196), so a toast stays usable over it; its own wrapper keeps the moved
 * stack out of Vue's sibling bookkeeping.
 */
import { type PropType, ref } from "vue";
import { useControllerSnapshot } from "@/bindings/vue";
import { cn } from "@/lib/cn";
import { toast as toastClass, toastAction, toastLevel, toastStack } from "@/shell-common/classes";
import { toastRole } from "@/shell-common/toasts";
import { toastHolds, useJoinModals } from "./notices";
import type { VueShell } from "./shell";
import IconButton from "./IconButton.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const controller = props.shell.toasts;
const { strings } = props.shell.context.config;
const snapshot = useControllerSnapshot(controller);
const stack = ref<HTMLElement | null>(null);
useJoinModals(stack);
</script>

<template>
  <div class="contents">
    <section
      ref="stack"
      popover="manual"
      aria-live="polite"
      :aria-label="strings.notifications"
      data-toast-stack=""
      :class="toastStack"
    >
      <div
        v-for="item in snapshot.toasts"
        :key="item.notice.id"
        :data-chlorofil-toast="item.notice.id"
        :data-level="item.notice.level"
        :role="toastRole(item.notice.level)"
        :class="cn(toastClass, toastLevel[item.notice.level])"
        v-on="toastHolds(controller, item.notice.id)"
      >
        <p class="min-w-0 flex-1 break-words py-0.5">{{ item.notice.text }}</p>
        <button
          v-if="item.notice.action"
          type="button"
          data-toast-action=""
          :aria-disabled="item.blocked || undefined"
          :class="toastAction"
          @click="controller.run(item.notice.id)"
        >
          {{ item.notice.action.label }}
        </button>
        <IconButton
          icon="x"
          size="xs"
          :label="strings.dismissNotice"
          :resolver="shell.iconResolver"
          @click="controller.dismiss(item.notice.id)"
        />
      </div>
    </section>
  </div>
</template>
