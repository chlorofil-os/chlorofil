<script setup lang="ts">
/**
 * The tenant picker (spec 05-shell §1.3, decision 317), as the React shell's `TenantPicker`: a
 * `select` of the tenants, the active one chosen, a choice a `workspace.tenant.open` call; nothing
 * with one tenant.
 */
import { computed, type PropType } from "vue";
import { tenantPickerSelect } from "@/shell-common/classes";
import { openTenant, tenantChoices } from "@/shell-common/tenancy";
import { inputValue } from "./dialogs";
import type { VueShell } from "./shell";
import { useWorkspacesState } from "./tenancy";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const { registry, config } = props.shell.context;
const { strings } = config;
const state = useWorkspacesState(props.shell);
const tenants = computed(() => (state.value ? tenantChoices(state.value) : null));
const chosen = computed(() => tenants.value?.find((tenant) => tenant.checked)?.id ?? "");
const pick = (event: Event) => {
  const next = tenants.value?.find((tenant) => tenant.id === inputValue(event));
  if (next) void openTenant(registry, next.id);
};
</script>

<template>
  <label v-if="tenants" class="flex items-center gap-2 text-sm text-muted-foreground">
    {{ strings.tenantPicker }}
    <select data-tenant-picker="" :class="tenantPickerSelect" :value="chosen" @change="pick">
      <option v-for="tenant in tenants" :key="tenant.id" :value="tenant.id">
        {{ tenant.label }}
      </option>
    </select>
  </label>
</template>
