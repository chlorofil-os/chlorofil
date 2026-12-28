<script setup lang="ts">
/**
 * A confirmation (spec 05-shell §4.6), as the React shell's `ConfirmDialog`: title, message, the
 * default slot's details, Cancel (the default, focused button) and the confirm button, in the
 * `destructive` token for a permanent delete. Escape, the backdrop and Cancel emit `cancel`.
 */
import { ref, useId } from "vue";
import { textButton } from "@/shell-common/dialogParts";
import ModalDialog from "./ModalDialog.vue";

defineProps({
  title: { type: String, required: true },
  message: { type: String, required: true },
  confirmLabel: { type: String, required: true },
  cancelLabel: { type: String, default: "Cancel" },
  destructive: { type: Boolean, default: false },
  confirmAnswer: { type: String, default: undefined },
});
const emit = defineEmits<{ cancel: []; confirm: [] }>();
const titleId = useId();
const messageId = useId();
const cancelButton = ref<HTMLButtonElement | null>(null);
const focusCancel = () => cancelButton.value;
</script>

<template>
  <ModalDialog
    :labelled-by="titleId"
    :described-by="messageId"
    :initial-focus="focusCancel"
    @dismiss="emit('cancel')"
  >
    <h2 :id="titleId" class="text-lg font-semibold text-foreground">{{ title }}</h2>
    <p :id="messageId" class="mt-2 text-sm text-muted-foreground">{{ message }}</p>
    <slot />
    <div class="mt-6 flex flex-wrap justify-end gap-2">
      <button ref="cancelButton" type="button" :class="textButton()" @click="emit('cancel')">
        {{ cancelLabel }}
      </button>
      <button
        type="button"
        :data-confirm-answer="confirmAnswer"
        :class="textButton(destructive ? 'destructive' : 'primary')"
        @click="emit('confirm')"
      >
        {{ confirmLabel }}
      </button>
      <slot name="actions" />
    </div>
  </ModalDialog>
</template>
