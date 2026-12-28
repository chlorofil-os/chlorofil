<script setup lang="ts">
/**
 * The History dialog of a card (spec 07-commands §7.3, decision 162; historyController.ts): who
 * changed it, when and what, newest first, the subtree switch and Restore on an entry.
 */
import { type PropType, useId } from "vue";
import type { CardId } from "@/core";
import { useControllerSnapshot, useControllerStart } from "@/bindings/vue";
import { createHistoryController } from "@/shell-common/historyController";
import { cn } from "@/lib/cn";
import { fieldCheckbox, sheetScroll, toastAction } from "@/shell-common/classes";
import { localDateTime } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked } from "@/shell-common/inputEvents";
import type { VueShell } from "./shell";
import ModalDialog from "./ModalDialog.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  cardId: { type: String as PropType<CardId>, required: true },
});
const emit = defineEmits<{ close: [] }>();
const { strings } = props.shell.context.config;
const history = createHistoryController(props.shell.context, props.cardId);
useControllerStart(history);
const view = useControllerSnapshot(history);
const titleId = useId();
</script>

<template>
  <ModalDialog
    :labelled-by="titleId"
    panel-class="flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"
    @dismiss="emit('close')"
  >
    <h2 :id="titleId" class="text-lg font-semibold text-foreground">{{ view.title }}</h2>
    <label class="flex items-center gap-2 text-sm text-foreground">
      <input
        type="checkbox"
        data-history-subtree=""
        :checked="view.subtree"
        :class="fieldCheckbox"
        @change="history.setSubtree(inputChecked($event))"
      />
      {{ strings.historySubtree }}
    </label>
    <p aria-live="polite" class="text-sm text-destructive empty:hidden" v-text="view.error" />
    <ol data-sheet="history" tabindex="0" :class="cn('flex flex-col gap-2', sheetScroll)">
      <li v-if="view.empty" class="text-sm italic text-muted-foreground">
        {{ strings.historyEmpty }}
      </li>
      <li
        v-for="row in view.rows"
        :key="row.id"
        :data-history-entry="row.id"
        class="flex items-start gap-3 rounded-md border border-border px-3 py-2 text-sm"
      >
        <div class="min-w-0 flex-1">
          <p class="text-xs text-muted-foreground">{{ localDateTime(row.at) }} · {{ row.who }}</p>
          <p class="font-medium">{{ row.what }}</p>
          <p v-if="row.fields" class="text-xs text-muted-foreground">{{ row.fields }}</p>
        </div>
        <button
          v-if="row.restorable"
          type="button"
          data-history-restore=""
          :class="toastAction"
          @click="history.restore(row.id)"
        >
          {{ strings.historyRestore }}
        </button>
      </li>
    </ol>
    <div class="flex justify-end">
      <button type="button" :class="textButton()" @click="emit('close')">
        {{ strings.close }}
      </button>
    </div>
  </ModalDialog>
</template>
