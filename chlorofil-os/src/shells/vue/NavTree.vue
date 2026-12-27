<script setup lang="ts">
/**
 * One navigation panel tree (spec 05-shell §2.3, 10-shell-conformance §3.4; WAI-ARIA APG tree
 * view): Pinned, Recent (flat) or Cards (the hierarchy, multi-selectable). 32px rows (44px on
 * coarse pointers) with the chevron (pointer-only, hidden from the accessibility tree), the type
 * icon, the title (the home path as tooltip, never a number), the summary badge and the hover `⋮`
 * (pointer-only too). The tab stop, the keys, the clicks, the card menu's entry points and the
 * selection are panel.ts `useNavTree`'s.
 */
import { type PropType, ref } from "vue";
import type { CardId, PanelSection, TreeRow } from "@/core";
import { cn } from "@/lib/cn";
import {
  summaryBadge,
  summaryBadgeTone,
  TREE_CONTROL_ICON,
  treeChevron,
  treeChevronSpace,
  treeList,
  treeRowMenu,
} from "@/shell-common/classes";
import { NAV_TREE_IDS } from "@/shell-common/tree";
import { useNavTree } from "./panel";
import type { VueShell } from "./shell";
import Icon from "./Icon.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  section: { type: String as PropType<PanelSection>, required: true },
  label: { type: String, required: true },
  rows: { type: Array as PropType<readonly TreeRow[]>, required: true },
  activate: { type: Function as PropType<(id: CardId) => void>, required: true },
});
const list = ref<HTMLElement | null>(null);
const tree = useNavTree(
  props.shell,
  props.section,
  list,
  () => props.rows,
  (id) => props.activate(id),
);
const { rows, multiselect, onClick, onKeydown, onContextmenu, onFocusRow, onChevron, onDots } =
  tree;
const chevron = { name: "chevron-right" };
const dots = { name: "ellipsis-vertical" };
</script>

<template>
  <div
    :id="NAV_TREE_IDS[section]"
    ref="list"
    role="tree"
    :aria-label="label"
    :aria-multiselectable="multiselect ? 'true' : undefined"
    :class="treeList"
  >
    <div
      v-for="r in rows"
      :key="r.id"
      role="treeitem"
      :data-tree-id="r.id"
      :aria-level="r.row.level"
      :aria-setsize="r.row.setSize"
      :aria-posinset="r.row.posInSet"
      :aria-expanded="r.expanded"
      :aria-current="r.current"
      :aria-selected="r.selected"
      :title="r.homePath"
      :tabindex="r.tabindex"
      :style="{ paddingLeft: r.indent }"
      :class="r.className"
      @click="onClick($event, r.id)"
      @keydown="onKeydown($event, r.id)"
      @contextmenu="onContextmenu($event, r.id)"
      @focus="onFocusRow(r.id)"
    >
      <span
        v-if="r.toggles"
        aria-hidden="true"
        data-tree-chevron=""
        :class="treeChevron"
        @click.stop="onChevron(r.id)"
      >
        <Icon
          :icon="chevron"
          :px="TREE_CONTROL_ICON"
          :icon-class="cn('transition-transform', r.open && 'rotate-90')"
          :resolver="shell.iconResolver"
        />
      </span>
      <span v-else aria-hidden="true" :class="treeChevronSpace" />
      <Icon
        :icon="r.icon"
        :px="16"
        icon-class="shrink-0 text-muted-foreground"
        :resolver="shell.iconResolver"
      />
      <span :class="cn('min-w-0 flex-1 truncate', r.inBin && 'text-muted-foreground')"
        >{{ r.title
        }}<span v-if="r.inBin" class="ml-1.5 text-xs leading-4">· {{ r.inBin }}</span></span
      >
      <span
        v-if="r.badge"
        data-summary-badge=""
        :title="r.badge.text"
        :class="cn(summaryBadge, summaryBadgeTone[r.badge.tone])"
        >{{ r.badge.text }}</span
      >
      <span
        aria-hidden="true"
        tabindex="-1"
        data-row-menu=""
        :class="treeRowMenu"
        @click="onDots($event, r.id)"
      >
        <Icon :icon="dots" :px="TREE_CONTROL_ICON" :resolver="shell.iconResolver" />
      </span>
    </div>
  </div>
</template>
