<script setup lang="ts">
/**
 * A role `<select>` of the Share dialog (spec 06-persistence-sync §9.3), native so keyboard and
 * screen readers behave as everywhere; `change` carries the role picked, and the select shows
 * `value` until that changes (a refused role change).
 */
import type { PropType } from "vue";
import type { Role } from "@/core";
import { fieldSelect } from "@/shell-common/classes";
import { roleLabel } from "@/shell-common/share";
import type { ShellStrings } from "@/shell-common/strings";
import { inputValue } from "@/shell-common/inputEvents";

const props = defineProps({
  value: { type: String as PropType<Role>, required: true },
  roles: { type: Array as PropType<readonly Role[]>, required: true },
  label: { type: String, required: true },
  disabled: { type: Boolean, default: false },
  strings: { type: Object as PropType<ShellStrings>, required: true },
});
const emit = defineEmits<{ change: [role: Role] }>();
const onChange = (event: Event) => {
  const next = props.roles.find((role) => role === inputValue(event));
  if (next) emit("change", next);
  if (event.target instanceof HTMLSelectElement) event.target.value = props.value;
};
</script>

<template>
  <select
    :aria-label="label"
    :value="value"
    :disabled="disabled"
    :class="fieldSelect"
    @change="onChange"
  >
    <option v-for="role in roles" :key="role" :value="role">
      {{ roleLabel(strings, role) }}
    </option>
  </select>
</template>
