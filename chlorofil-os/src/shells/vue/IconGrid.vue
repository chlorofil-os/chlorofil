<script setup lang="ts">
/**
 * The icons of a thumbnail's children (spec 02-card-types §1, 05-shell §10), what
 * `ctx.mountChildIcons` renders: the cells that fit the tile (tiles.ts `useIconGrid`), each a
 * `CardIconCell`, then "+N more"; or, as the parent's type's `childPreview` says (decision 189),
 * the `list` rows or the `table` (header Title, Type, Changed) that fit, each a `PreviewRow`, as
 * the React shell's `CardPreview` (`data-child-preview`).
 */
import type { PropType } from "vue";
import type { CardNode, ThumbnailSize, TileBox } from "@/core";
import {
  cardIconGrid,
  cardIconMore,
  cardPreviewColumn,
  cardPreviewHead,
  cardPreviewList,
  cardPreviewMore,
  cardPreviewTable,
} from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import { fill } from "@/shell-common/strings";
import type { VueShell } from "./shell";
import { useIconGrid } from "./tiles";
import CardIconCell from "./CardIconCell.vue";
import PreviewRow from "./PreviewRow.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  parent: { type: Object as PropType<CardNode>, required: true },
  parentNumber: { type: String, required: true },
  size: { type: String as PropType<ThumbnailSize>, required: true },
  tile: { type: Object as PropType<TileBox>, default: undefined },
});
const { strings } = props.shell.context.config;
const more = (n: number) => fill(strings.moreCards, { n });
const grid = useIconGrid(
  props.shell,
  () => props.parent,
  () => props.parentNumber,
  () => props.size,
  () => props.tile,
);
</script>

<template>
  <div v-if="grid.preview === 'list'" data-child-preview="list" :class="cardPreviewList">
    <PreviewRow v-for="icon in grid.fold.shown" :key="icon.node.id" :shell="shell" :icon="icon" />
    <p v-if="grid.fold.more > 0" :class="cardPreviewMore">{{ more(grid.fold.more) }}</p>
  </div>
  <div
    v-else-if="grid.preview === 'table'"
    data-child-preview="table"
    class="flex min-h-0 flex-1 flex-col overflow-hidden"
  >
    <table :class="cardPreviewTable">
      <thead>
        <tr>
          <th scope="col" :class="cn(cardPreviewHead, cardPreviewColumn.title)">
            {{ strings.previewTitle }}
          </th>
          <th scope="col" :class="cn(cardPreviewHead, cardPreviewColumn.type)">
            {{ strings.previewType }}
          </th>
          <th scope="col" :class="cn(cardPreviewHead, cardPreviewColumn.changed)">
            {{ strings.previewChanged }}
          </th>
        </tr>
      </thead>
      <tbody>
        <PreviewRow
          v-for="icon in grid.fold.shown"
          :key="icon.node.id"
          :shell="shell"
          :icon="icon"
          table
        />
      </tbody>
    </table>
    <p v-if="grid.fold.more > 0" :class="cardPreviewMore">{{ more(grid.fold.more) }}</p>
  </div>
  <div v-else class="flex h-full flex-col">
    <div :class="cardIconGrid" :style="grid.style">
      <CardIconCell
        v-for="icon in grid.fold.shown"
        :key="icon.node.id"
        :shell="shell"
        :icon="icon"
      />
      <p v-if="grid.fold.more > 0" :class="cardIconMore">{{ more(grid.fold.more) }}</p>
    </div>
  </div>
</template>
