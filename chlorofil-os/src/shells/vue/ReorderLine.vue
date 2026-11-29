<script setup lang="ts">
/**
 * The reorder line of a card drag (spec 03-views §4, decision 210), as the React shell's
 * `ReorderLine`: the one overlay that shows where a drop beside a tile lands, a manual popover
 * painted from the drag controller's `line` (shell-common `paintLine`) whenever it changes,
 * without re-rendering.
 */
import { onBeforeUnmount, onMounted, type PropType, ref } from "vue";
import { useControllerWatch } from "@/bindings/vue";
import { paintLine, REORDER_LINE_ATTR, reorderLineClass } from "@/shell-common/reorderLine";
import type { VueShell } from "./shell";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const el = ref<HTMLElement | null>(null);
const attrs = { popover: "manual", [REORDER_LINE_ATTR]: "" };
onMounted(() => {
  if (el.value) paintLine(el.value, props.shell.drag.snapshot().line);
});
onBeforeUnmount(() => {
  if (el.value) paintLine(el.value, null);
});
useControllerWatch(
  props.shell.drag,
  (now) => now.line,
  (line) => {
    if (el.value) paintLine(el.value, line);
  },
);
</script>

<template>
  <div ref="el" aria-hidden="true" v-bind="attrs" :class="reorderLineClass" />
</template>
