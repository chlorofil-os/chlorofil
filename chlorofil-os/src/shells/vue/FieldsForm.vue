<script setup lang="ts">
/**
 * The generic form of a card's runtime fields (spec 03-views §3.4, decision 166) in the Settings
 * dialog, as the React shell's `FieldsForm`: a section headed "Fields" with one row per field of
 * the parent's `fieldsFor` schema (`data-fields-form`); nothing while no schema applies.
 */
import { type PropType, useId } from "vue";
import type { CardId } from "@/core";
import { useFieldsForm } from "./fields";
import type { VueShell } from "./shell";
import FieldRow from "./FieldRow.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  cardId: { type: String as PropType<CardId>, required: true },
  readOnly: { type: Boolean, default: false },
});
const form = useFieldsForm(props.shell, props.cardId);
const headingId = useId();
const { strings } = props.shell.context.config;
</script>

<template>
  <section
    v-if="form.length > 0"
    :aria-labelledby="headingId"
    :data-fields-form="cardId"
    class="flex flex-col gap-3"
  >
    <h3 :id="headingId" class="text-sm font-semibold text-foreground">
      {{ strings.fieldsHeading }}
    </h3>
    <FieldRow
      v-for="control in form"
      :key="control.field.name"
      :shell="shell"
      :card-id="cardId"
      :control="control"
      :read-only="readOnly"
    />
  </section>
</template>
