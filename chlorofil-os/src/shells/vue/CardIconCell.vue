<script setup lang="ts">
/**
 * One card icon (spec 02-card-types §1, 05-shell §6.1), as the React shell's `CardIcon`: in a
 * thumbnail's child icons and as an item of the `icons` layout (spec 03-views §3.1, decision 209).
 * The whole cell is the one Open button, named "Open <number> <title> <badge>"; Open zooms in from
 * the cell (the stage controller); a refused Open is `aria-disabled` with its reason. Inside it the
 * type's own icon view (`IconViewHost`) or the shell's default icon is the view container
 * (`data-size="icon"`); the corner open glyph only with
 * `chrome.openGlyph` (decision 208). Right-click, Shift+F10 or the ContextMenu key and long-press
 * open its card menu, the button the opener. As a layout item (`item`) the button is
 * `data-layout-item` and the cell `data-selected` while its card is in the multi-selection
 * (decision 201). The cell is a drop target and, while the card may move or copy, a drag source
 * (spec 03-views §4, drag.ts `useTileDrag`): faded while dragged, ringed while a drop would nest
 * into it, the trash highlight while a drop would move the card to it, the trash. The docked
 * card's cell is a drop target only.
 */
import { computed, type PropType } from "vue";
import { cn } from "@/lib/cn";
import { type ChildIcon, openChild } from "@/shell-common/childIcons";
import {
  cardIconBox,
  cardIconButton,
  cardIconCell,
  cardIconClamp,
  cardIconText,
  childDangerRing,
  childNestRing,
  dangerIcon,
  dragSourceFade,
  focusRing,
  layoutIconSelected,
  summaryBadge,
  summaryBadgeTone,
} from "@/shell-common/classes";
import { ICON_VIEW_BOX } from "@/shell-common/cardViewParts";
import { typeIconRef } from "@/shell-common/icons";
import { useTileDrag } from "./drag";
import type { VueShell } from "./shell";
import { badgeOf } from "@/shell-common/typeEntries";
import { contextMenuHandlers } from "./toolbar";
import Icon from "./Icon.vue";
import IconViewHost from "./IconViewHost.vue";
import TrashDropOverlay from "./TrashDropOverlay.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  icon: { type: Object as PropType<ChildIcon>, required: true },
  item: { type: Boolean, default: false },
  selected: { type: Boolean, default: false },
});
const { strings, chrome } = props.shell.context.config;
const menuTriggers = contextMenuHandlers(props.shell, () => props.icon.node.id);
const badge = computed(() => badgeOf(props.icon.summary));
const { movable, dragging, nesting, trashing, listeners } = useTileDrag(
  props.shell,
  () => props.icon.node.id,
);
const open = (event: MouseEvent) => openChild(props.shell, props.icon, event);
</script>

<template>
  <div
    :data-selected="selected ? 'true' : undefined"
    :draggable="movable ? 'true' : 'false'"
    :class="
      cn(
        cardIconCell,
        focusRing,
        item && layoutIconSelected,
        dragging && dragSourceFade,
        nesting && childNestRing,
        trashing && cn('relative', childDangerRing),
      )
    "
    v-bind="listeners"
  >
    <TrashDropOverlay v-if="trashing" :label="strings.dropToTrash" />
    <button
      type="button"
      :data-chlorofil-card="icon.node.id"
      :data-layout-item="item ? icon.node.id : undefined"
      :aria-label="icon.label"
      :aria-disabled="icon.openWhy !== null ? 'true' : undefined"
      :title="icon.openWhy ?? undefined"
      :aria-description="icon.openWhy ?? undefined"
      :class="cardIconButton"
      v-bind="menuTriggers"
      @click="open"
    >
      <IconViewHost :shell="shell" :node="icon.node" :box-class="ICON_VIEW_BOX">
        <span :data-chlorofil-card="icon.node.id" data-size="icon" :class="ICON_VIEW_BOX">
          <span data-icon-box="" :class="cn(cardIconBox, trashing && dangerIcon)">
            <Icon :icon="typeIconRef(icon.node)" :px="20" :resolver="shell.iconResolver" />
          </span>
          <span :class="cardIconText" :title="icon.tooltip">
            <span :class="cardIconClamp">{{ icon.node.title }}</span>
          </span>
        </span>
      </IconViewHost>
      <span
        v-if="chrome.openGlyph"
        aria-hidden="true"
        data-icon-open=""
        :title="icon.openWhy ? `${strings.open}: ${icon.openWhy}` : strings.open"
        class="absolute right-0 top-0 rounded-sm p-0.5 text-muted-foreground transition-colors group-hover:text-accent-foreground"
      >
        <Icon :icon="{ name: 'maximize-2' }" :px="12" :resolver="shell.iconResolver" />
      </span>
      <span
        v-if="badge"
        data-summary-badge=""
        :title="badge.text"
        :class="cn(summaryBadge, summaryBadgeTone[badge.tone], 'absolute left-0 top-0')"
        >{{ badge.text }}</span
      >
    </button>
  </div>
</template>
