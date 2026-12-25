<script setup lang="ts">
/**
 * A grid of child tiles (decisions 211, 212, 218, DS §2.4.2), as the React shell's `TileGrid`:
 * the container's grid geometry and packing over the mount's, each tile a `CardThumbnail` at the
 * span and shape `tileSpansIn` resolves for it, fitted to the columns the grid has and read at its
 * breakpoint (measured, decision 259). The docked
 * card's tile is its placeholder, `DockedTile` (spec 05-shell §1.4). A tile keeps keyboard focus
 * when a reorder moves its node (tiles.ts `useKeptFocus`).
 */
import { type PropType, ref } from "vue";
import { type CardNode, DEFAULT_TILE_SPAN, type ResolvedTile, type TileGrid } from "@/core";
import { cn } from "@/lib/cn";
import { tileGrid, tileGridPacking } from "@/shell-common/classes";
import { useDockSlots } from "./dock";
import type { VueShell } from "./shell";
import { useKeptFocus, useTileGrid } from "./tiles";
import CardThumbnail from "./CardThumbnail.vue";
import DockedTile from "./DockedTile.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  grid: { type: Object as PropType<TileGrid>, required: true },
  numberOf: { type: Function as PropType<(node: CardNode) => string>, required: true },
  nodes: { type: Array as PropType<readonly CardNode[]>, required: true },
  gridClass: { type: String, default: tileGrid },
});
const el = ref<HTMLElement | null>(null);
const state = useTileGrid(
  props.shell,
  el,
  () => props.grid,
  () => props.nodes,
);
const { packing, fit, style, spans, grid: resolved } = state;
const spanAt = (i: number): ResolvedTile => spans.value[i] ?? DEFAULT_TILE_SPAN;
const dockSlotOf = useDockSlots(props.shell);
useKeptFocus(el);
</script>

<template>
  <div
    ref="el"
    data-tile-grid=""
    :data-packing="packing"
    :data-fit="fit"
    :class="cn(gridClass, tileGridPacking[packing])"
    :style="style"
  >
    <template v-for="(node, i) in nodes" :key="node.id">
      <DockedTile
        v-if="dockSlotOf(node.id)"
        :shell="shell"
        :node="node"
        :number="numberOf(node)"
        :cols="spanAt(i).cols"
        :rows="spanAt(i).rows"
        :position="dockSlotOf(node.id)"
      />
      <CardThumbnail
        v-else
        :shell="shell"
        :node="node"
        :number="numberOf(node)"
        :cols="spanAt(i).cols"
        :rows="spanAt(i).rows"
        :shape="spanAt(i).shape"
        :breakpoint="spanAt(i).breakpoint"
        :grid="resolved"
      />
    </template>
  </div>
</template>
