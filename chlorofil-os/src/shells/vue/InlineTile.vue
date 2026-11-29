<script setup lang="ts">
/**
 * A reference token's inline tile (spec 03-views §1.6, decision 168), what `ctx.renderTile`
 * renders in the Vue shell, as the React shell's `InlineTile`: the target's type icon and live
 * title in a shell frame (`data-chlorofil-card`), a button that focuses it; a target in a bin,
 * gone or without a grant shows that state instead, not a button (inlineTile.ts).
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
