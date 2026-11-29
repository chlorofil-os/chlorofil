<script setup lang="ts">
/**
 * The save and sync status in the `classic` top bar (spec 05-shell §1.2, 06-persistence-sync
 * §1.1), as the React shell's `SyncIndicator`: "Saved", "Syncing…", "Offline — N changes pending",
 * "N conflicts" or "Not saved", text with its icon; "N conflicts" is a button that opens the
 * conflict dialog.
 */
import type { PropType } from "vue";
import { cn } from "@/lib/cn";
import { focusRing, hoverSurface, syncStatusLine } from "@/shell-common/classes";
import type { VueShell } from "./shell";
import { useSyncStatus } from "./workspaceMenu";
import Icon from "./Icon.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const sync = useSyncStatus(props.shell);
const line = cn(syncStatusLine, "shrink-0 gap-1.5");
</script>

<template>
  <button
    v-if="sync.status.state === 'conflict'"
    type="button"
    :class="cn(line, 'rounded-sm px-1.5 py-1', hoverSurface, focusRing)"
    @click="shell.dialogs.showConflicts()"
  >
    <Icon
      :icon="sync.icon"
      :px="14"
      icon-class="shrink-0 text-primary"
      :resolver="shell.iconResolver"
    />{{ sync.text }}
  </button>
  <div v-else :class="line">
    <Icon
      :icon="sync.icon"
      :px="14"
      :icon-class="cn('shrink-0', sync.alert && 'text-primary')"
      :resolver="shell.iconResolver"
    />{{ sync.text }}
  </div>
</template>
