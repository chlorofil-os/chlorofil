<script setup lang="ts">
/**
 * A child's row in a thumbnail's child preview (decision 189), as the React shell's `ListRow` and
 * `TableRow` of `CardPreview`: `list`, the type icon, title, summary badge and, with
 * `chrome.openGlyph` (decision 208), the Open mark, all one Open button; `table`, a `<tr>` whose
 * title cell's Open button covers the row, then the type's name and the last change. The Open
 * button behaves as the child's icon cell: named "Open <number> <title> <badge>", `aria-disabled`
 * with Open's refusal, the card menu's entry points. The row is a drop target whose top and bottom
 * edges reorder and whose middle nests, and while the card may move or copy a drag source (spec
 * 03-views §4, drag.ts `useTileDrag` on the `y` axis); the docked card's row is a target only.
 */
import { computed, type PropType } from "vue";
import { cn } from "@/lib/cn";
import { type ChildIcon, openChild } from "@/shell-common/childIcons";
import {
  cardPreviewButton,
  cardPreviewCell,
  cardPreviewIcon,
  cardPreviewOpen,
  cardPreviewRow,
  cardPreviewRowButton,
  cardPreviewTableRow,
  cardPreviewTitle,
  cardPreviewTitleCell,
  childDangerRing,
  childNestRing,
  dangerIcon,
  dragSourceFade,
} from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import { localDateTime, shortWhen, typeNameOf } from "@/shell-common/strings";
import { useTileDrag } from "./drag";
import type { VueShell } from "./shell";
import { contextMenuHandlers } from "./toolbar";
import Icon from "./Icon.vue";
import SummaryBadge from "./SummaryBadge.vue";
import TrashDropOverlay from "./TrashDropOverlay.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  icon: { type: Object as PropType<ChildIcon>, required: true },
  table: { type: Boolean, default: false },
});
const { strings, chrome } = props.shell.context.config;
const menuTriggers = contextMenuHandlers(props.shell, () => props.icon.node.id);
const { movable, dragging, nesting, trashing, listeners } = useTileDrag(
  props.shell,
  () => props.icon.node.id,
  { axis: "y" },
);
const frameState = computed(() =>
  cn(
    dragging.value && dragSourceFade,
    nesting.value && childNestRing,
    trashing.value && cn("relative", childDangerRing),
  ),
);
const title = computed(() => props.icon.openWhy ?? props.icon.tooltip);
const open = (event: MouseEvent) => openChild(props.shell, props.icon, event);
</script>

<template>
  <tr
    v-if="table"
    :draggable="movable ? 'true' : 'false'"
    :class="cn(cardPreviewTableRow, frameState)"
    v-bind="listeners"
  >
    <td :class="cardPreviewTitleCell">
      <TrashDropOverlay v-if="trashing" :label="strings.dropToTrash" />
      <button
        type="button"
        :data-chlorofil-card="icon.node.id"
        :aria-label="icon.label"
        :aria-disabled="icon.openWhy !== null ? 'true' : undefined"
        :title="title"
        :aria-description="icon.openWhy ?? undefined"
        :class="cardPreviewRowButton"
        v-bind="menuTriggers"
        @click="open"
      >
        {{ icon.node.title }}
      </button>
    </td>
    <td :class="cardPreviewCell">{{ typeNameOf(strings, icon.node.type) }}</td>
    <td :class="cardPreviewCell" :title="localDateTime(icon.node.updatedAt)">
      {{ shortWhen(icon.node.updatedAt) || "—" }}
    </td>
  </tr>
  <div
    v-else
    :draggable="movable ? 'true' : 'false'"
    :class="cn(cardPreviewRow, frameState)"
    v-bind="listeners"
  >
    <TrashDropOverlay v-if="trashing" :label="strings.dropToTrash" />
    <button
      type="button"
      :data-chlorofil-card="icon.node.id"
      :aria-label="icon.label"
      :aria-disabled="icon.openWhy !== null ? 'true' : undefined"
      :title="title"
      :aria-description="icon.openWhy ?? undefined"
      :class="cardPreviewButton"
      v-bind="menuTriggers"
      @click="open"
    >
      <span :class="cn(cardPreviewIcon, trashing && dangerIcon)">
        <Icon :icon="typeIconRef(icon.node)" :px="16" :resolver="shell.iconResolver" />
      </span>
      <span :class="cardPreviewTitle">{{ icon.node.title }}</span>
      <SummaryBadge :summary="icon.summary" />
      <span
        v-if="chrome.openGlyph"
        aria-hidden="true"
        data-icon-open=""
        :title="strings.open"
        :class="cardPreviewOpen"
      >
        <Icon :icon="{ name: 'maximize-2' }" :px="12" :resolver="shell.iconResolver" />
      </span>
    </button>
  </div>
</template>
