<script setup lang="ts">
/**
 * A message with a Close button (an import refused, spec 06-persistence-sync §3), as the React
 * shell's `NoticeDialog`; Escape, the backdrop and Close emit `close`.
 */
import { useId } from "vue";
import { textButton } from "@/shell-common/dialogParts";
import ModalDialog from "./ModalDialog.vue";

defineProps({
  title: { type: String, required: true },
  message: { type: String, required: true },
  closeLabel: { type: String, required: true },
});
const emit = defineEmits<{ close: [] }>();
const titleId = useId();
const messageId = useId();
</script>

<template>
  <ModalDialog :labelled-by="titleId" :described-by="messageId" @dismiss="emit('close')">
    <h2 :id="titleId" class="text-lg font-semibold text-foreground">{{ title }}</h2>
    <p :id="messageId" class="mt-2 break-words text-sm text-muted-foreground">{{ message }}</p>
    <div class="mt-6 flex justify-end">
      <button type="button" :class="textButton()" @click="emit('close')">{{ closeLabel }}</button>
    </div>
  </ModalDialog>
</template>
