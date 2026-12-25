<script setup lang="ts">
/**
 * A child of the focused card as a tile (spec 02-card-types §1: thumbnail size, from depth), as the
 * React shell's `CardThumbnail`: one bar (decision 181: type icon, subtle number, summary badge,
 * the title, editable in place, the rollup count, the card toolbar on demand), the type's thumbnail
 * view as its body with `ctx.tile` its span and view box (decision 215) and the shell's child icons
 * when the view asks, and the corner resize handle in a grid that allows it (spec 05-shell §1.6).
 * Its box follows its span (`data-tile-span`, `data-tile-size`, decision 211); a card in the
 * multi-selection is `data-selected`. It is the focus target when zooming out of this card (spec
 * 05-shell §2.1). Right-click, Shift+F10 or the ContextMenu key and long-press open its card menu
 * (spec 05-shell §3). It is a drag source while the card may move or copy and a drop target (spec
 * 03-views §4, drag.ts `useTileDrag`): faded while dragged (`data-dragging`), ringed while a drop
 * would nest into it, the trash highlight while a drop would move the card to it, the trash.
 * Leaving, it holds its exit copy (motion.ts).
 */
import { computed, type PropType, ref } from "vue";
import {
  type CardNode,
  DEFAULT_TILE_SPAN,
  liveChildren,
  type TileGrid,
  type TileShape,
  tileSizeClass,
} from "@/core";
import { cn } from "@/lib/cn";
import {
  nestRing,
  tile,
  tileBody,
  tileCount,
  tileFrame,
  tileGridItem,
  tileHeader,
  tileShapeFrame,
  tileTitle,
  trashRing,
} from "@/shell-common/classes";
import { useTileDrag } from "./drag";
import { useExitCopy } from "./motion";
import type { VueShell } from "./shell";
import { tileSpanAttrs, useTileBar } from "./tiles";
import { contextMenuHandlers, type TitleRef, useCapabilities, useTitleBinding } from "./toolbar";
import CardLeading from "./CardLeading.vue";
import CardToolbar from "./CardToolbar.vue";
import EditableText from "./EditableText.vue";
import CardView from "./CardView.vue";
import IconGrid from "./IconGrid.vue";
import TileResizeHandle from "./TileResizeHandle.vue";
import TrashDropOverlay from "./TrashDropOverlay.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  node: { type: Object as PropType<CardNode>, required: true },
  number: { type: String, required: true },
  cols: { type: Number, default: DEFAULT_TILE_SPAN.cols },
  rows: { type: Number, default: DEFAULT_TILE_SPAN.rows },
  shape: { type: String as PropType<TileShape>, default: "rect" },
  breakpoint: { type: String, default: undefined },
  grid: { type: Object as PropType<TileGrid>, default: undefined },
  frameClass: { type: String, default: undefined },
});
const span = computed(() => ({
  cols: props.cols,
  rows: props.rows,
  shape: props.shape,
  ...(props.breakpoint ? { breakpoint: props.breakpoint } : {}),
}));
const size = computed(() => tileSizeClass(span.value));
const spanAttrs = computed(() => tileSpanAttrs(span.value));
const { bar, selected, countText } = useTileBar(
  props.shell,
  () => props.node,
  () => props.number,
);
const count = computed(() => liveChildren(props.node).length);
const ids = { number: `${props.node.id}-tile-number`, title: `${props.node.id}-tile-title` };
const title = ref<TitleRef | null>(null);
useTitleBinding(props.shell, () => props.node.id, title);
const caps = useCapabilities(props.shell, () => props.node);
const { strings } = props.shell.context.config;
const menuTriggers = contextMenuHandlers(props.shell, () => props.node.id);
const rename = (value: string) => props.shell.actions.rename(props.node.id, value);
const { movable, dragging, nesting, trashing, listeners } = useTileDrag(
  props.shell,
  () => props.node.id,
);
const frame = ref<HTMLElement | null>(null);
useExitCopy(frame);
</script>

<template>
  <article
    ref="frame"
    :data-chlorofil-card="node.id"
    :aria-labelledby="bar.number ? `${ids.number} ${ids.title}` : ids.title"
    tabindex="-1"
    :data-selected="selected ? 'true' : undefined"
    :data-dragging="dragging ? 'true' : undefined"
    :draggable="movable ? 'true' : 'false'"
    :class="
      cn(
        tile,
        tileFrame,
        tileGridItem,
        tileShapeFrame[shape],
        nesting && nestRing,
        trashing && trashRing,
        frameClass,
      )
    "
    v-bind="{ ...spanAttrs, ...menuTriggers, ...listeners }"
  >
    <header :class="tileHeader">
      <CardLeading
        :shell="shell"
        :node="node"
        :number="bar.number"
        :number-id="ids.number"
        :uid="bar.uid"
        subtle
        :danger="trashing"
      />
      <div data-no-drag="" data-tile-title="" :class="tileTitle">
        <EditableText
          ref="title"
          :text-id="ids.title"
          :value="node.title"
          :editable="caps.canRename"
          :label="strings.titleLabel"
          :hint="strings.clickToRename"
          @change="rename"
        />
      </div>
      <span v-if="count > 0" data-tile-count="" :title="countText(count)" :class="tileCount">
        <span aria-hidden="true">{{ count }}</span>
        <span class="sr-only">{{ countText(count) }}</span>
      </span>
      <CardToolbar :shell="shell" :node="node" size="thumbnail" />
    </header>
    <div :class="tileBody[size]">
      <CardView :shell="shell" :node="node" size="thumbnail" :tile="span">
        <template #icons="{ tile: box }">
          <IconGrid
            :shell="shell"
            :parent="node"
            :parent-number="number"
            :size="size"
            :tile="box"
          />
        </template>
      </CardView>
    </div>
    <TileResizeHandle :shell="shell" :node="node" :span="span" :grid="grid" />
    <TrashDropOverlay v-if="trashing" :label="strings.dropToTrash" />
  </article>
</template>
