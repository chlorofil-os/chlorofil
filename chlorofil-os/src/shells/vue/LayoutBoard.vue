<script setup lang="ts">
/**
 * The `board` layout (spec 03-views §3.1, §3.2), as the React shell's `LayoutBoard`: a lane
 * (`data-lane`) per value of `by` (the `lanes` order, else the values found), the cards without one
 * in "None", each heading with its count; each item a thumbnail tile one column wide (decision
 * 211), as many rows as the board gives it. Dropping a tile on another lane calls its type's
 * `dropAction` with `{ value }` (no-drop while `checkCall` refuses, layouts.ts `useLayoutDrop`); a
 * refusal at the call leaves the card where it was and posts a notice. Reordering within a lane is
 * not offered.
 */
import { computed, type PropType } from "vue";
import {
  type CardLayoutOptions,
  type CardNode,
  selectDisplayNumber,
  type WorkspaceState,
} from "@/core";
import { boardLane, boardLaneCount, boardLanes } from "@/shell-common/classes";
import { boardLanes as lanesOf, type LayoutItem } from "@/shell-common/layouts";
import { tileGridFor, tileSpanIn } from "@/shell-common/tiles";
import { useLayoutDrop } from "./layouts";
import type { VueShell } from "./shell";
import CardThumbnail from "./CardThumbnail.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  state: { type: Object as PropType<WorkspaceState>, required: true },
  items: { type: Array as PropType<readonly LayoutItem[]>, required: true },
  options: { type: Object as PropType<CardLayoutOptions>, default: undefined },
});
const { config } = props.shell.context;
const drop = useLayoutDrop(
  props.shell,
  () => props.state,
  () => props.options,
);
const lanes = computed(() => lanesOf(props.state, props.items, props.options, config.strings));
const grid = computed(() => tileGridFor("board", props.options));
const rowsOf = (node: CardNode) => tileSpanIn(node, config.tiles, grid.value, 1).rows;
</script>

<template>
  <div
    data-layout-board=""
    :class="boardLanes"
    @dragstart.capture="drop.capture"
    @dragend.capture="drop.end"
  >
    <section
      v-for="lane in lanes"
      :key="lane.key"
      :data-lane="lane.key"
      :aria-label="lane.label"
      :class="boardLane"
      v-bind="drop.target(lane.key, lane.value)"
    >
      <h3 class="flex items-center gap-2 text-sm font-semibold text-foreground">
        <span class="min-w-0 truncate">{{ lane.label }}</span>
        <span data-lane-count="" :class="boardLaneCount">{{ lane.items.length }}</span>
      </h3>
      <div v-for="item in lane.items" :key="item.id" :data-layout-item="item.id">
        <CardThumbnail
          :shell="shell"
          :node="item.node"
          :number="selectDisplayNumber(state.tree, item.id)"
          :cols="1"
          :rows="rowsOf(item.node)"
        />
      </div>
    </section>
  </div>
</template>
