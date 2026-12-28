<script setup lang="ts">
/**
 * The Settings dialog (spec 05-shell §4.4), opened by `ui.settings.open` (card menu "Settings"),
 * as the React shell's `CardSettings`: the fixed rows of shell-common/settings.ts (the UUID with a
 * Copy card ID button), the runtime fields form while a schema applies (spec 03-views §3.4), then
 * the type's `views.settings` if it has one. Closes on Escape, the backdrop or Close (focused
 * first); focus returns to where it was. A card that is gone draws nothing.
 */
import { type PropType, ref, useId } from "vue";
import type { CardId } from "@/core";
import { textButton } from "@/shell-common/dialogParts";
import { useCardSettings } from "./dialogs";
import type { VueShell } from "./shell";
import FieldsForm from "./FieldsForm.vue";
import IconButton from "./IconButton.vue";
import ModalDialog from "./ModalDialog.vue";
import SettingsView from "./SettingsView.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  cardId: { type: String as PropType<CardId>, required: true },
});
const emit = defineEmits<{ close: [] }>();
const { strings } = props.shell.context.config;
const settings = useCardSettings(props.shell, props.cardId);
const { node, title, rows, view, copied, copyId } = settings;
const titleId = useId();
const closeButton = ref<HTMLButtonElement | null>(null);
const focusClose = () => closeButton.value;
</script>

<template>
  <ModalDialog
    v-if="node"
    :labelled-by="titleId"
    :initial-focus="focusClose"
    @dismiss="emit('close')"
  >
    <h2 :id="titleId" class="text-lg font-semibold text-foreground">{{ title }}</h2>
    <dl
      v-if="rows.length > 0"
      class="mt-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm"
    >
      <div v-for="row in rows" :key="row.row" class="contents">
        <dt class="text-muted-foreground">{{ row.label }}</dt>
        <dd v-if="row.row !== 'uuid'" class="min-w-0 break-words text-foreground">
          {{ row.value }}
        </dd>
        <dd v-else class="flex min-w-0 items-center gap-1">
          <span
            data-settings-uuid=""
            class="min-w-0 truncate font-mono text-xs text-foreground"
            :title="node.id"
          >
            {{ node.id }}
          </span>
          <IconButton
            size="xs"
            :icon="copied ? 'check' : 'copy'"
            :label="copied ? strings.idCopied : strings.copyId"
            :resolver="shell.iconResolver"
            button-class="shrink-0"
            @click="copyId"
          />
        </dd>
      </div>
    </dl>
    <div class="mt-4 empty:hidden">
      <FieldsForm :shell="shell" :card-id="node.id" />
    </div>
    <SettingsView v-if="view" :shell="shell" :card-id="node.id" :view="view" />
    <div class="mt-6 flex justify-end">
      <button ref="closeButton" type="button" :class="textButton()" @click="emit('close')">
        {{ strings.close }}
      </button>
    </div>
  </ModalDialog>
</template>
