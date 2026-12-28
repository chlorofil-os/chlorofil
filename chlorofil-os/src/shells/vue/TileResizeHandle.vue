<script setup lang="ts">
/**
 * A tile's resize handle (spec 05-shell §1.6, DS §2.4.2): the corner grip shell-common
 * `attachTileResize` drives, drawn where the tile resize controller gives it attributes, with the
 * controller's session (each resize one `workspace.card.setTile`). Focusable with Shift+arrow
 * steps only with `tiles.resize.keys`.
 */
import { computed, type PropType, ref } from "vue";
import type { CardNode, TileGrid, TileSpan } from "@/core";
import { tileResizeHandle } from "@/shell-common/classes";
import type { VueShell } from "./shell";
import { TILE_RESIZE_ATTR } from "@/shell-common/tileResize";
import { useTileResizeHandle } from "./tiles";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  node: { type: Object as PropType<CardNode>, required: true },
  span: { type: Object as PropType<TileSpan>, required: true },
  grid: { type: Object as PropType<TileGrid>, default: undefined },
});
const el = ref<HTMLElement | null>(null);
const handle = useTileResizeHandle(
  props.shell,
  el,
  props.node.id,
  () => props.span,
  () => props.grid,
);
const attrs = computed(() => {
  const given = handle.value;
  if (!given) return null;
  const { tabindex, ...rest } = given;
  return { ...rest, [TILE_RESIZE_ATTR]: "", tabindex: Number(tabindex) };
});
</script>

<template>
  <span v-if="attrs" ref="el" v-bind="attrs" data-no-drag="" :class="tileResizeHandle" />
</template>
