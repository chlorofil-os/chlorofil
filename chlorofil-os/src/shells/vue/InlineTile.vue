<script setup lang="ts">
/**
 * What `ctx.renderTile` renders for a reference token (spec 03-views §1.6): a button with the
 * target's icon and live title that focuses it; a target in a bin, gone or without a grant shows
 * that state instead, not a button.
 */
import type { PropType } from "vue";
import { inlineTile, inlineTileState } from "@/shell-common/classes";
import { useInlineTile } from "./inlineTile";
import type { VueShell } from "./shell";
import Icon from "./Icon.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  id: { type: String, required: true },
});
const { state, text, icon, open } = useInlineTile(props.shell, () => props.id);
</script>

<template>
  <button
    v-if="icon"
    type="button"
    :data-chlorofil-card="id"
    :data-inline-tile="id"
    data-ref-state="ok"
    :class="inlineTile"
    @click="open"
  >
    <Icon
      :icon="icon"
      :px="12"
      icon-class="shrink-0 text-muted-foreground"
      :resolver="shell.iconResolver"
    />
    <span class="min-w-0 truncate">{{ text }}</span>
  </button>
  <span v-else :data-inline-tile="id" :data-ref-state="state" :class="inlineTileState">{{
    text
  }}</span>
</template>
