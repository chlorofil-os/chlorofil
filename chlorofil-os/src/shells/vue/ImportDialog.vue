<script setup lang="ts">
/**
 * The import's confirmation (spec 06-persistence-sync §3), as the React shell's `ImportDialog`:
 * with one workspace a confirmation replacing it; with more than one (decision 108) Cancel,
 * "Replace current workspace" and "Import as new workspace". `confirm` carries where it goes.
 */
import { computed, type PropType, useId } from "vue";
import { importConfirm, type PendingImport } from "@/shell-common/dialogs";
import type { ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import ConfirmDialog from "./ConfirmDialog.vue";
import ModalDialog from "./ModalDialog.vue";

const props = defineProps({
  pending: { type: Object as PropType<PendingImport>, required: true },
  strings: { type: Object as PropType<ShellStrings>, required: true },
  hasDirectory: { type: Boolean, default: false },
});
const emit = defineEmits<{ cancel: []; confirm: [into: "new" | "current"] }>();
const wording = computed(() => importConfirm(props.strings, props.pending));
const titleId = useId();
const messageId = useId();
</script>

<template>
  <ConfirmDialog
    v-if="!hasDirectory"
    :title="wording.title"
    :message="wording.message"
    :confirm-label="wording.confirmLabel"
    :cancel-label="strings.cancel"
    @cancel="emit('cancel')"
    @confirm="emit('confirm', 'current')"
  />
  <ModalDialog v-else :labelled-by="titleId" :described-by="messageId" @dismiss="emit('cancel')">
    <h2 :id="titleId" class="text-lg font-semibold text-foreground">{{ wording.title }}</h2>
    <p :id="messageId" class="mt-2 text-sm text-muted-foreground">{{ wording.message }}</p>
    <div class="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
      <button type="button" :class="textButton()" @click="emit('cancel')">
        {{ strings.cancel }}
      </button>
      <button type="button" :class="textButton()" @click="emit('confirm', 'current')">
        {{ strings.importIntoCurrent }}
      </button>
      <button type="button" :class="textButton('primary')" @click="emit('confirm', 'new')">
        {{ strings.importIntoNew }}
      </button>
    </div>
  </ModalDialog>
</template>
