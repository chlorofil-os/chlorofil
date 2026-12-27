<script setup lang="ts">
/**
 * The `canvas` layout (decisions 254–256, spec 05-shell §1.7), as the React shell's
 * `CanvasLayout`: each child's thumbnail in a `data-canvas-item` frame at its cell, with a move
 * handle where it can be moved; the docked card's is its placeholder, `DockedTile` (§1.4). Model
 * and behaviour are shell-common's (`canvas.ts`).
 */
import { computed, onBeforeUnmount, onMounted, type PropType, ref } from "vue";
import {
  type CardLayoutOptions,
  type CardNode,
  selectDisplayNumber,
  type WorkspaceState,
} from "@/core";
import { canvasFrame, canvasItem, canvasMoveHandle } from "@/shell-common/classes";
import {
  attachCanvas,
  canvasHandleAttrs,
  canvasItemAttrs,
  canvasItemStyle,
  canvasModel,
  canvasMovable,
} from "@/shell-common/canvas";
import { useDockSlots } from "./dock";
import type { VueShell } from "./shell";
import CardThumbnail from "./CardThumbnail.vue";
import DockedTile from "./DockedTile.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  state: { type: Object as PropType<WorkspaceState>, required: true },
  nodes: { type: Array as PropType<readonly CardNode[]>, required: true },
  options: { type: Object as PropType<CardLayoutOptions>, default: undefined },
});
const { registry, config } = props.shell.context;
const el = ref<HTMLElement | null>(null);
const model = computed(() => canvasModel(props.nodes, config.tiles, props.options));
const dockSlotOf = useDockSlots(props.shell);
let off: (() => void) | undefined;
onMounted(() => {
  if (el.value) off = attachCanvas(el.value, { registry, strings: config.strings });
});
onBeforeUnmount(() => off?.());
</script>

<template>
  <div ref="el" data-canvas="" data-tile-grid="" :class="canvasFrame" :style="model.style">
    <div
      v-for="{ node, placement } in model.tiles"
      :key="node.id"
      v-bind="canvasItemAttrs(placement)"
      :class="canvasItem"
      :style="canvasItemStyle(placement)"
    >
      <DockedTile
        v-if="dockSlotOf(node.id)"
        :shell="shell"
        :node="node"
        :number="selectDisplayNumber(state.tree, node.id)"
        :cols="placement.span.cols"
        :rows="placement.span.rows"
        :position="dockSlotOf(node.id)"
      />
      <CardThumbnail
        v-else
        :shell="shell"
        :node="node"
        :number="selectDisplayNumber(state.tree, node.id)"
        :cols="placement.span.cols"
        :rows="placement.span.rows"
        :grid="model.grid"
      />
      <button
        v-if="canvasMovable(registry, node.id)"
        v-bind="canvasHandleAttrs(config.strings, node.title, placement)"
        :class="canvasMoveHandle"
      />
    </div>
  </div>
</template>
