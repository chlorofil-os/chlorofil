<script setup lang="ts">
/**
 * A modal dialog (spec 05-shell §2.4 rule 3): a native `<dialog>` opened with `showModal()` while
 * mounted. Escape and a press on the backdrop ask to dismiss it. Focus goes to `initialFocus` (a
 * getter), else the first focusable element, and returns on unmount to the element that had it.
 * `placement` `top` is the quick switcher's.
 */
import { onBeforeUnmount, onMounted, type PropType, ref } from "vue";
import { cn } from "@/lib/cn";
import { activeFocusTarget, type FocusTarget } from "@/lib/dom";
import { dialogPanel, dialogPlacement } from "@/shell-common/classes";
import { focusInitial, modalKeydown, onBackdrop } from "@/shell-common/modalKeys";
import { captureExit, finishExits } from "@/shell-common/overlays";

const props = defineProps({
  label: { type: String, default: undefined },
  labelledBy: { type: String, default: undefined },
  describedBy: { type: String, default: undefined },
  placement: { type: String as PropType<keyof typeof dialogPlacement>, default: "center" },
  initialFocus: { type: Function as PropType<() => HTMLElement | null>, default: undefined },
  panelClass: { type: String, default: undefined },
});
const emit = defineEmits<{ dismiss: [] }>();
const dialog = ref<HTMLDialogElement | null>(null);
let restoreTo: FocusTarget | null = null;
const cancel = (event: Event) => event.preventDefault();
const closed = () => {
  if (dialog.value && !dialog.value.open) emit("dismiss");
};

onMounted(() => {
  const el = dialog.value;
  if (!el) return;
  restoreTo = activeFocusTarget();
  el.addEventListener("cancel", cancel);
  finishExits();
  if (!el.open) el.showModal();
  el.addEventListener("close", closed);
  focusInitial(el, props.initialFocus?.());
});
onBeforeUnmount(() => {
  const el = dialog.value;
  if (!el) return;
  el.removeEventListener("cancel", cancel);
  el.removeEventListener("close", closed);
  const play = captureExit(el, true);
  if (el.open) el.close();
  queueMicrotask(() => {
    if (!el.isConnected) play?.();
  });
  if (restoreTo?.isConnected) restoreTo.focus();
});

const dismiss = () => emit("dismiss");
const onKeydown = (event: KeyboardEvent) => modalKeydown(dialog.value, event, dismiss);
const onClick = (event: MouseEvent) => {
  if (onBackdrop(dialog.value, event)) dismiss();
};
</script>

<template>
  <dialog
    ref="dialog"
    role="dialog"
    aria-modal="true"
    :aria-labelledby="labelledBy"
    :aria-label="label"
    :aria-describedby="describedBy"
    :class="cn(dialogPanel, dialogPlacement[placement], panelClass)"
    @keydown="onKeydown"
    @click="onClick"
  >
    <slot />
  </dialog>
</template>
