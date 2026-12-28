<script setup lang="ts">
/**
 * The items of a `grid`, `icons`, `list` or `table` layout, or of one of its groups (spec 03-views
 * §3.1), for `CardLayout.vue`. `grid`: the non-leaf items as a grid of thumbnails, numbered as the
 * tree numbers them (a bin's items as `data-bin-tile` thumbnails captioned with their facts,
 * decision 198), the leaf cards as rows under it (decision 156); `hostGrid` is the card's own grid
 * of its children (on the stage, or the dock's one column with `docked`); on the stage it mounts
 * the first `tileLimit` tiles (a zoom's first render, spec 05-shell §10). `icons`: every item a
 * `CardIconCell` (decision 209). `list`: `LayoutRows`. `table`: `LayoutTable`. `canvas`:
 * `CanvasLayout` (decision 254), the leaf rows under it.
 */
import { computed, type PropType } from "vue";
import {
  type CardNode,
  childNumber,
  type LayoutSpec,
  liveIndexOf,
  selectDisplayNumber,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { childIconOf } from "@/shell-common/childIcons";
import { binDetails } from "@/shell-common/binFacts";
import { canvasOptions } from "@/shell-common/canvas";
import { binTileGrid, dockGrid, layoutIconGrid, tileGrid } from "@/shell-common/classes";
import type { LayoutItem, TableColumn } from "@/shell-common/layouts";
import { inSelection } from "@/shell-common/selection";
import { tileGridFor } from "@/shell-common/tiles";
import type { LayoutSelection } from "./layouts";
import type { VueShell } from "./shell";
import CanvasLayout from "./CanvasLayout.vue";
import CardIconCell from "./CardIconCell.vue";
import CardThumbnail from "./CardThumbnail.vue";
import LayoutRows from "./LayoutRows.vue";
import LayoutTable from "./LayoutTable.vue";
import TileGrid from "./TileGrid.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  state: { type: Object as PropType<WorkspaceState>, required: true },
  ownerId: { type: String, required: true },
  spec: { type: Object as PropType<LayoutSpec>, required: true },
  items: { type: Array as PropType<readonly LayoutItem[]>, required: true },
  label: { type: String, required: true },
  query: { type: Boolean, default: false },
  selection: { type: Object as PropType<LayoutSelection>, required: true },
  columns: { type: Array as PropType<readonly TableColumn[]>, default: () => [] },
  hostGrid: { type: Boolean, default: false },
  docked: { type: Boolean, default: false },
  tileLimit: { type: Number, default: Number.POSITIVE_INFINITY },
});
const { strings } = props.shell.context.config;
const tileItems = computed(() => props.items.filter((item) => !item.leaf));
const tiles = computed(() => {
  const nodes = tileItems.value.map((item) => item.node);
  return props.hostGrid && !props.docked ? nodes.slice(0, props.tileLimit) : nodes;
});
const leaves = computed(() => props.items.filter((item) => item.leaf));
const binned = computed(() => tileItems.value.some((item) => item.bin));
const inDock = computed(() => props.hostGrid && props.docked);
const grid = computed(() => tileGridFor(props.spec.layout, props.spec.options, inDock.value));
const gridClass = computed(() => (inDock.value ? dockGrid : tileGrid));
const numberOf = (node: CardNode) => {
  const { tree } = props.state;
  const owner = selectNode(tree, props.ownerId);
  const index = owner ? liveIndexOf(owner, node) : -1;
  return index < 0
    ? selectDisplayNumber(tree, node.id)
    : childNumber(selectDisplayNumber(tree, props.ownerId), index);
};
const factsOf = (item: LayoutItem) =>
  item.bin ? binDetails(strings, item.bin.item, item.bin.archive) : "";
const iconOf = (item: LayoutItem) =>
  childIconOf(
    props.shell,
    props.state.tree,
    item.node,
    selectDisplayNumber(props.state.tree, item.id),
  );
</script>

<template>
  <template v-if="spec.layout === 'grid'">
    <template v-if="tiles.length > 0">
      <div v-if="binned" :class="binTileGrid">
        <div
          v-for="item in tileItems"
          :key="item.id"
          :data-bin-tile="item.id"
          class="flex min-w-0 flex-col gap-1"
        >
          <CardThumbnail
            :shell="shell"
            :node="item.node"
            :number="selectDisplayNumber(state.tree, item.id)"
          />
          <p
            v-if="factsOf(item)"
            data-bin-facts=""
            class="truncate px-1 text-xs text-muted-foreground"
            :title="factsOf(item)"
          >
            {{ factsOf(item) }}
          </p>
        </div>
      </div>
      <TileGrid
        v-else
        :shell="shell"
        :grid="grid"
        :nodes="tiles"
        :number-of="numberOf"
        :grid-class="gridClass"
      />
    </template>
    <LayoutRows
      v-if="leaves.length > 0"
      :shell="shell"
      :items="leaves"
      :label="label"
      :selection="selection"
      :query="query"
    />
  </template>
  <template v-else-if="spec.layout === 'canvas'">
    <CanvasLayout
      :shell="shell"
      :state="state"
      :nodes="tileItems.map((item) => item.node)"
      :options="canvasOptions(state, ownerId, spec)"
    />
    <LayoutRows
      v-if="leaves.length > 0"
      :shell="shell"
      :items="leaves"
      :label="label"
      :selection="selection"
      :query="query"
    />
  </template>
  <div v-else-if="spec.layout === 'icons'" data-layout-icons="" :class="layoutIconGrid">
    <CardIconCell
      v-for="item in items"
      :key="item.id"
      :shell="shell"
      :icon="iconOf(item)"
      item
      :selected="inSelection(state, item.id)"
    />
  </div>
  <LayoutRows
    v-else-if="spec.layout === 'list'"
    :shell="shell"
    :items="items"
    :label="label"
    :selection="selection"
    :query="query"
  />
  <LayoutTable
    v-else-if="spec.layout === 'table'"
    :shell="shell"
    :state="state"
    :items="items"
    :columns="columns"
    :selection="selection"
    :label="label"
  />
</template>
