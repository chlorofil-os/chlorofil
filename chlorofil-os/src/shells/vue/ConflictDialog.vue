<script setup lang="ts">
/**
 * The conflict dialog (spec 06-persistence-sync §7), as the React shell's `ConflictDialog`, what
 * the dialog queue's `conflicts` slot opens ("N conflicts" in the workspace menu and the top bar):
 * per card its title, the fields changed on both sides, "Keep mine" (the local values replace
 * the server's) and "Keep theirs" (the server's stay). Closing keeps theirs for every card still
 * listed; it emits `close` itself once the list is empty (banners.ts `useConflicts`).
 */
import { type PropType, useId } from "vue";
import { fill } from "@/shell-common/strings";
import { useConflicts } from "./banners";
import { textButton } from "@/shell-common/dialogParts";
import type { VueShell } from "./shell";
import ModalDialog from "./ModalDialog.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const emit = defineEmits<{ close: [] }>();
const { strings } = props.shell.context.config;
const { conflicts, keep, dismiss } = useConflicts(props.shell, () => emit("close"));
const titleId = useId();
const bodyId = useId();
</script>

<template>
  <ModalDialog
    v-if="conflicts.length > 0"
    :labelled-by="titleId"
    :described-by="bodyId"
    @dismiss="dismiss"
  >
    <h2 :id="titleId" class="text-lg font-semibold text-foreground">
      {{ strings.conflictTitle }}
    </h2>
    <p :id="bodyId" class="mt-2 text-sm text-muted-foreground">{{ strings.conflictBody }}</p>
    <ul class="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
      <li
        v-for="conflict in conflicts"
        :key="conflict.id"
        :aria-label="conflict.title"
        class="flex items-center gap-3 rounded-md border border-border p-3"
      >
        <div class="min-w-0 flex-1">
          <div class="truncate text-sm font-medium text-foreground">{{ conflict.title }}</div>
          <div class="truncate text-xs text-muted-foreground">
            {{ fill(strings.conflictFields, { fields: conflict.fields.join(", ") }) }}
          </div>
        </div>
        <button type="button" :class="textButton()" @click="keep(conflict.id, 'mine')">
          {{ strings.keepMine }}
        </button>
        <button type="button" :class="textButton('primary')" @click="keep(conflict.id, 'theirs')">
          {{ strings.keepTheirs }}
        </button>
      </li>
    </ul>
    <div class="mt-6 flex justify-end">
      <button type="button" :class="textButton()" @click="dismiss">{{ strings.close }}</button>
    </div>
  </ModalDialog>
</template>
