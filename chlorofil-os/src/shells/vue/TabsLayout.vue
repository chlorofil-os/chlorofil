<script setup lang="ts">
/**
 * The `tabs` layout (spec 03-views §3.1, 10-shell-conformance §3.6, plan decisions 245–247):
 * a tablist strip with roving tabindex, close buttons, Plus new-tab button and "+N" overflow,
 * and the active child's full view (or thumbnail if leaf) in the tabpanel.
 */
import { computed, onBeforeUnmount, type PropType, ref, useId, watch } from "vue";
import {
  DOCK_TYPE,
  isLeafType,
  type LayoutSpec,
  selectDisplayNumber,
  selectNode,
} from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/vue";
import { cn } from "@/lib/cn";
import {
  badge,
  badgeTone,
  TABS_LAYOUT_HOST,
  tabItem,
  tabListStrip,
  tabMeasureRow,
  tabMoreButton,
  tabPanel,
  tabsCard,
} from "@/shell-common/classes";
import { toolbarModel } from "@/shell-common/controls";
import { typeIconRef } from "@/shell-common/icons";
import { runLayoutCall } from "@/shell-common/layouts";
import { fill } from "@/shell-common/strings";
import {
  activateTabCall,
  closeTabCalls,
  nextTabId,
  partitionTabs,
  type TabItem,
  tabsModelOf,
  tabsThatFit,
} from "@/shell-common/tabsLayout";
import { useMenuButton, type MenuEntry } from "./menu";
import type { VueShell } from "./shell";
import { useCardTypesRevision } from "./tiles";
import { useToolRevision } from "./toolbar";
import AddButton from "./AddButton.vue";
import CardLayout from "./CardLayout.vue";
import CardView from "./CardView.vue";
import Icon from "./Icon.vue";
import PopupMenu from "./PopupMenu.vue";
import TabTile from "./TabTile.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  ownerId: { type: String, required: true },
  spec: { type: Object as PropType<LayoutSpec>, required: true },
  docked: { type: Boolean, default: false },
});
const { store, registry, config } = props.shell.context;
const { strings } = config;
const tree = useWorkspace(store, (state) => state.tree);
const tools = useToolRevision(props.shell);
const revision = useCardTypesRevision();
const shareOpens = useControllerSelect(props.shell.actions, (now) => now.shareOpens);
const owner = computed(() => selectNode(tree.value, props.ownerId));
const model = computed(() => (owner.value ? tabsModelOf(tree.value, owner.value) : null));
const items = computed(() => model.value?.items ?? []);
const addModel = computed(() => {
  void tools.value;
  void revision.value;
  void shareOpens.value;
  const current = owner.value;
  if (!current || current.type === DOCK_TYPE || props.spec.options?.newTab === false) return null;
  const add = toolbarModel(registry, strings, current, "full", props.shell.actions.shareTool()).add;
  return add.shown ? add : null;
});
const baseId = useId();
const panelId = `${baseId}-panel`;
const stripRef = ref<HTMLElement | null>(null);
const measureRef = ref<HTMLElement | null>(null);
const addRef = ref<HTMLElement | null>(null);
const maxVisible = ref(Number.POSITIVE_INFINITY);
const pendingAdd = ref<ReadonlySet<string> | null>(null);
const partitioned = computed(() => partitionTabs(items.value, maxVisible.value));
const visible = computed(() => partitioned.value.visible);
const overflow = computed(() => partitioned.value.overflow);
const bare = computed(() => owner.value?.type === DOCK_TYPE && items.value.length === 1);
const activeTabElId = computed(() =>
  model.value?.activeItem ? `${baseId}-tab-${model.value.activeItem.id}` : undefined,
);

const measure = () => {
  const strip = stripRef.value;
  const row = measureRef.value;
  if (!strip || !row) return;
  const cells = Array.from(row.children) as HTMLElement[];
  const more = cells.pop();
  const style = getComputedStyle(strip);
  const gap = parseFloat(style.columnGap) || 0;
  const plus = addRef.value ? addRef.value.offsetWidth + gap : 0;
  const available =
    strip.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - plus;
  maxVisible.value = tabsThatFit(
    cells.map((c) => c.offsetWidth),
    available,
    (more?.offsetWidth ?? 0) + gap,
    gap,
  );
};

let observer: ResizeObserver | undefined;
watch(
  [stripRef, measureRef, items, addModel],
  ([strip, row]) => {
    observer?.disconnect();
    observer = undefined;
    if (!strip || !row) return;
    measure();
    observer = new ResizeObserver(measure);
    observer.observe(strip);
  },
  { flush: "post", immediate: true },
);
onBeforeUnmount(() => observer?.disconnect());

watch(
  [items, owner],
  ([list, current]) => {
    const before = pendingAdd.value;
    const fresh = before && current ? list.find((it) => !before.has(it.id)) : undefined;
    if (!fresh || !current) return;
    pendingAdd.value = null;
    void runLayoutCall(registry, strings, activateTabCall(current, fresh));
  },
  { flush: "post" },
);

const onActivate = (tab: TabItem) => {
  if (owner.value) void runLayoutCall(registry, strings, activateTabCall(owner.value, tab));
};
const onClose = (tab: TabItem) => {
  const current = owner.value;
  if (!current) return;
  void (async () => {
    for (const call of closeTabCalls(current, tab)) {
      if (!(await runLayoutCall(registry, strings, call))) return;
    }
  })();
};
const onAdd = () => {
  pendingAdd.value = new Set(items.value.map((it) => it.id));
};
const onKeydown = (e: KeyboardEvent) => {
  const target =
    e.target instanceof HTMLElement ? e.target.closest<HTMLElement>('[role="tab"]') : null;
  if (!target) return;
  const currentId = target.getAttribute("data-layout-item");
  if (!currentId) return;
  if (e.key === "ArrowLeft") {
    e.preventDefault();
    const prevId = nextTabId(visible.value, currentId, "prev");
    if (prevId) stripRef.value?.querySelector<HTMLElement>(`[data-layout-item="${prevId}"]`)?.focus();
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    const nextId = nextTabId(visible.value, currentId, "next");
    if (nextId) stripRef.value?.querySelector<HTMLElement>(`[data-layout-item="${nextId}"]`)?.focus();
  } else if (e.key === "Home") {
    e.preventDefault();
    const homeId = nextTabId(visible.value, currentId, "home");
    if (homeId) stripRef.value?.querySelector<HTMLElement>(`[data-layout-item="${homeId}"]`)?.focus();
  } else if (e.key === "End") {
    e.preventDefault();
    const endId = nextTabId(visible.value, currentId, "end");
    if (endId) stripRef.value?.querySelector<HTMLElement>(`[data-layout-item="${endId}"]`)?.focus();
  } else if (e.key === "Enter" || e.key === " ") {
    if (e.target instanceof HTMLElement && e.target.closest("[data-tab-close]")) return;
    e.preventDefault();
    const tab = visible.value.find((t) => t.id === currentId);
    if (tab) onActivate(tab);
  } else if (e.key === "Delete" || e.key === "Backspace") {
    e.preventDefault();
    const tab = visible.value.find((t) => t.id === currentId);
    if (tab) onClose(tab);
  }
};

const moreButton = useMenuButton();
const moreEntries = (): MenuEntry[] =>
  overflow.value.map((tab) => ({
    kind: "item",
    key: tab.id,
    label: tab.title,
    onSelect: () => onActivate(tab),
  }));
</script>

<template>
  <div :class="owner?.type === DOCK_TYPE ? TABS_LAYOUT_HOST : tabsCard">
    <div
      v-if="!bare"
      ref="stripRef"
      role="tablist"
      data-tab-strip=""
      aria-orientation="horizontal"
      :class="tabListStrip"
      @keydown="onKeydown"
    >
      <TabTile
        v-for="tab in visible"
        :id="`${baseId}-tab-${tab.id}`"
        :key="tab.id"
        :shell="shell"
        :tab="tab"
        :panel-id="panelId"
        :number="selectDisplayNumber(tree, tab.targetId)"
        @activate="onActivate"
        @close="onClose"
      />
      <span v-if="addModel && owner" ref="addRef" class="mb-1 shrink-0">
        <AddButton
          size="xs"
          :shell="shell"
          :node="owner"
          :label="addModel.label"
          :types="addModel.types"
          :reason="addModel.reason"
          :on-add="onAdd"
        />
      </span>
      <template v-if="overflow.length > 0">
        <button
          type="button"
          v-bind="moreButton.aria.value"
          :aria-label="fill(strings.tabsMore, { n: overflow.length })"
          :data-tab-more="overflow.length"
          :class="tabMoreButton"
          @click="moreButton.onClick"
          @keydown="moreButton.onKeydown"
        >
          +{{ overflow.length }}
        </button>
        <PopupMenu
          v-if="moreButton.open.value && moreButton.opener.value"
          :id="moreButton.id"
          :label="fill(strings.tabsMore, { n: overflow.length })"
          :entries="moreEntries()"
          :anchor="moreButton.opener.value"
          :initial-focus="moreButton.open.value"
          :opener="moreButton.opener.value"
          :resolver="shell.iconResolver"
          @close="moreButton.close()"
        />
      </template>
      <div ref="measureRef" aria-hidden="true" :class="tabMeasureRow">
        <span v-for="tab in items" :key="tab.id" :class="tabItem">
          <Icon
            :icon="typeIconRef(tab.targetNode)"
            :px="16"
            icon-class="shrink-0"
            :resolver="shell.iconResolver"
          />
          <span
            v-if="selectDisplayNumber(tree, tab.targetId)"
            :class="cn(badge, badgeTone.subtle)"
            >{{ selectDisplayNumber(tree, tab.targetId) }}</span
          >
          <span class="min-w-0 truncate">{{ tab.title }}</span>
          <span class="-mr-1 h-6 w-6 shrink-0" />
        </span>
        <span :class="tabMoreButton">+{{ items.length }}</span>
      </div>
    </div>

    <div
      :id="panelId"
      :role="bare ? undefined : 'tabpanel'"
      :aria-labelledby="bare ? undefined : activeTabElId"
      :tabindex="bare ? undefined : 0"
      :data-tab-panel="model?.activeTargetId ?? ''"
      :class="tabPanel"
    >
      <CardView
        v-if="model?.activeTargetNode"
        :key="model.activeTargetNode.id"
        :shell="shell"
        :node="model.activeTargetNode"
        :size="isLeafType(model.activeTargetNode.type) ? 'thumbnail' : 'full'"
      >
        <template #layout="{ spec: innerSpec }">
          <CardLayout
            :shell="shell"
            :owner-id="model.activeTargetNode.id"
            :spec="innerSpec"
            :docked="docked"
          />
        </template>
      </CardView>
      <div v-else class="py-8 text-center text-sm text-muted-foreground">
        {{ strings.containerEmpty }}
      </div>
    </div>
  </div>
</template>
