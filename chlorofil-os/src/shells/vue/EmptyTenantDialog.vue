<script setup lang="ts">
/**
 * The empty state (spec 05-shell §1.3, decision 319), as the React shell's `EmptyTenantDialog`:
 * while the active tenant has no workspace, a modal dialog that does not close, with its title and
 * text, the tenant picker (more than one tenant) and a title field with New workspace
 * (`workspace.directory.create`).
 */
import { computed, type PropType, ref, useId } from "vue";
import { cn } from "@/lib/cn";
import { fieldInput } from "@/shell-common/classes";
import { createWorkspace, emptyTenantView } from "@/shell-common/tenancy";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import type { VueShell } from "./shell";
import { useWorkspacesState } from "./tenancy";
import ModalDialog from "./ModalDialog.vue";
import TenantPicker from "./TenantPicker.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const { registry, config } = props.shell.context;
const { strings } = config;
const state = useWorkspacesState(props.shell);
const view = computed(() => (state.value ? emptyTenantView(state.value, strings) : null));
const titleId = useId();
const title = ref("");
const setTitle = (event: Event) => {
  title.value = inputValue(event);
};
const submit = () => {
  void createWorkspace(registry, title.value).then((done) => {
    if (done) title.value = "";
  });
};
</script>

<template>
  <ModalDialog
    v-if="view"
    :labelled-by="titleId"
    panel-class="flex w-full max-w-md flex-col gap-4 rounded-xl bg-card p-6 text-card-foreground shadow-2xl"
  >
    <div :data-empty-tenant="view.tenantId" class="flex flex-col gap-4">
      <h2 :id="titleId" class="text-lg font-semibold text-foreground">{{ view.title }}</h2>
      <p class="text-sm text-muted-foreground">{{ view.body }}</p>
      <TenantPicker :shell="shell" />
      <form class="flex gap-2" @submit.prevent="submit">
        <input
          type="text"
          :class="cn(fieldInput, 'min-w-0 flex-1')"
          :aria-label="strings.newWorkspacePlaceholder"
          :placeholder="strings.newWorkspacePlaceholder"
          :value="title"
          @input="setTitle"
        />
        <button type="submit" :class="textButton('primary')">{{ strings.newWorkspace }}</button>
      </form>
    </div>
  </ModalDialog>
</template>
