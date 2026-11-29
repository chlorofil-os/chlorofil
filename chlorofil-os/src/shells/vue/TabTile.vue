<script setup lang="ts">
/**
 * One tab tile in `TabsLayout.vue` (spec 03-views §3.1, 10-shell-conformance §3.6, DS §3.12):
 * type icon, subtle number, title, close button; right-click / Shift+F10 / long-press open the
 * shown card's menu, and drag reorders the strip.
 */
import { computed, type PropType } from "vue";
import { cn } from "@/lib/cn";
import {
  badge,
  badgeTone,
  nestRing,
  tabCloseButton,
  tabItem,
  tabItemActive,
} from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import type { TabItem } from "@/shell-common/tabsLayout";
import { useTileDrag } from "./drag";
import type { VueShell } from "./shell";
import { contextMenuHandlers } from "./toolbar";
import Icon from "./Icon.vue";
import IconButton from "./IconButton.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  tab: { type: Object as PropType<TabItem>, required: true },
  id: { type: String, required: true },
  panelId: { type: String, required: true },
  number: { type: String, required: true },
});
const emit = defineEmits<{
  activate: [tab: TabItem];
  close: [tab: TabItem];
}>();
const { strings } = props.shell.context.config;
const menu = contextMenuHandlers(props.shell, () => props.tab.targetId);
const { movable, dragging, nesting, listeners } = useTileDrag(props.shell, () => props.tab.id);
const iconRef = computed(() => typeIconRef(props.tab.targetNode));
</script>

<template>
  <div
    :id="id"
    role="tab"
    :data-card-id="tab.targetId"
    :data-layout-item="tab.id"
    :aria-selected="tab.active ? 'true' : 'false'"
    :aria-controls="panelId"
    :tabindex="tab.active ? 0 : -1"
    :draggable="movable"
    :data-dragging="dragging ? 'true' : undefined"
    v-bind="{ ...menu, ...listeners }"
    :class="cn(tabItem, tab.active && tabItemActive, nesting && nestRing)"
    @click="emit('activate', tab)"
  >
    <Icon :icon="iconRef" :px="16" icon-class="shrink-0" :resolver="shell.iconResolver" />
    <span v-if="number" data-card-number="" :class="cn(badge, badgeTone.subtle)">{{ number }}</span>
    <span class="min-w-0 truncate">{{ tab.title }}</span>
    <IconButton
      icon="x"
      size="xs"
      :label="strings.closeTab"
      tabindex="-1"
      data-tab-close=""
      :button-class="tabCloseButton"
      :resolver="shell.iconResolver"
      @click.stop="emit('close', tab)"
    />
  </div>
</template>
