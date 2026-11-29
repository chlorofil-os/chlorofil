<script setup lang="ts">
/**
 * The docked card's tile in its parent's grid (spec 05-shell §1.4, 10-shell-conformance §3.3), as
 * the React shell's `DockedTile`: a placeholder (`data-docked-tile`), never a second live view. Its
 * frame keeps the thumbnail's span and its one bar (number and title, not editable, the `⋮`); the
 * body (dimmed, a "Docked" badge) is the "Show in dock" button, `workspace.nav.focus` on the docked
 * card, which moves keyboard focus into the dock. Right-click, Shift+F10 or the ContextMenu key and
 * long-press open its card menu, which offers Undock. It is a drop target, never a drag source
 * (spec 03-views §4, plan decision 94): ringed while a drop would nest into the docked card.
 * Leaving, it holds its exit copy (motion.ts).
 */
import { computed, type PropType, ref, useId } from "vue";
import { type CardNode, DEFAULT_TILE_SPAN, type DockPosition } from "@/core";
import { cn } from "@/lib/cn";
import {
  dockedTileTitle,
  focusRing,
  nestRing,
  tile,
  tileFrame,
  tileGridItem,
  tileHeader,
  trashRing,
} from "@/shell-common/classes";
import { useTileDrag } from "./drag";
import { useExitCopy } from "./motion";
import type { VueShell } from "./shell";
import { tileSpanAttrs, useTileBar } from "./tiles";
import { contextMenuHandlers } from "./toolbar";
import CardLeading from "./CardLeading.vue";
import CardMenuButton from "./CardMenuButton.vue";
import Icon from "./Icon.vue";
import TrashDropOverlay from "./TrashDropOverlay.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  node: { type: Object as PropType<CardNode>, required: true },
  number: { type: String, required: true },
  cols: { type: Number, default: DEFAULT_TILE_SPAN.cols },
  rows: { type: Number, default: DEFAULT_TILE_SPAN.rows },
  position: { type: String as PropType<DockPosition>, default: "side" },
});
const spanAttrs = computed(() => tileSpanAttrs({ cols: props.cols, rows: props.rows }));
const { bar, selected } = useTileBar(
  props.shell,
  () => props.node,
  () => props.number,
);
const ids = { title: useId(), badge: useId() };
const { strings } = props.shell.context.config;
const menuTriggers = contextMenuHandlers(props.shell, () => props.node.id);
const { nesting, trashing, listeners } = useTileDrag(props.shell, () => props.node.id, {
  source: false,
});
const body = cn(
  "flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-muted-foreground opacity-70 hover:opacity-100",
  focusRing,
  "focus-visible:ring-inset",
);
const frame = ref<HTMLElement | null>(null);
useExitCopy(frame);
</script>

<template>
  <article
    ref="frame"
    :data-chlorofil-card="node.id"
    data-docked-tile=""
    :data-selected="selected ? 'true' : undefined"
    :aria-labelledby="`${ids.title} ${ids.badge}`"
    tabindex="-1"
    v-bind="{ ...spanAttrs, ...menuTriggers, ...listeners }"
    :class="
      cn(tile, tileFrame, tileGridItem, 'bg-muted/40', nesting && nestRing, trashing && trashRing)
    "
  >
    <header :class="tileHeader">
      <CardLeading
        :shell="shell"
        :node="node"
        :number="bar.number"
        :uid="bar.uid"
        subtle
        :danger="trashing"
      />
      <span :id="ids.title" data-tile-title="" :class="dockedTileTitle">{{ node.title }}</span>
      <div class="ml-auto flex shrink-0 items-center">
        <CardMenuButton :shell="shell" :card-id="node.id" size="xs" />
      </div>
    </header>
    <button
      type="button"
      :class="body"
      :aria-label="strings.showInDock"
      @click="shell.actions.focus(node.id)"
    >
      <Icon
        :icon="{ name: position === 'bottom' ? 'panel-bottom' : 'panel-right' }"
        :px="24"
        :resolver="shell.iconResolver"
      />
      <span
        :id="ids.badge"
        class="rounded-full border border-border px-2 py-0.5 text-xs font-medium"
        >{{ strings.docked }}</span
      >
    </button>
    <TrashDropOverlay v-if="trashing" :label="strings.dropToTrash" />
  </article>
</template>
