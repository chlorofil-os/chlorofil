<script setup lang="ts">
/**
 * What `ctx.mountLayout` renders: the items of a layout spec (spec 03-views §3), with the bulk bar
 * above them while some are selected. A modified click selects in the capture phase, before the
 * item sees it. `docked`: the layout of the docked card. `tileLimit`: how many child tiles the
 * stage's grid mounts now (a zoom's first render, spec 05-shell §10).
 */
import { computed, type PropType } from "vue";
import { type LayoutSpec, selectNode } from "@/core";
import { useWorkspace } from "@/bindings/vue";
import { cn } from "@/lib/cn";
import {
  allDockedNote,
  layoutFrame,
  layoutGroupHeading,
  tabsLayoutFrame,
} from "@/shell-common/classes";
import { layoutOrder, layoutSource, tableColumns, valueText } from "@/shell-common/layouts";
import { layoutItemAt } from "@/shell-common/selection";
import { useLayoutSelection, useTableSort } from "./layouts";
import type { VueShell } from "./shell";
import BulkBar from "./BulkBar.vue";
import LayoutBoard from "./LayoutBoard.vue";
import LayoutCalendar from "./LayoutCalendar.vue";
import LayoutItems from "./LayoutItems.vue";
import LayoutTimeline from "./LayoutTimeline.vue";
import TabsLayout from "./TabsLayout.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  ownerId: { type: String, required: true },
  spec: { type: Object as PropType<LayoutSpec>, required: true },
  docked: { type: Boolean, default: false },
  tileLimit: { type: Number, default: Number.POSITIVE_INFINITY },
});
const { strings, dock } = props.shell.context.config;
const state = useWorkspace(props.shell.context.store, (now) => now);
const source = computed(() => layoutSource(state.value, props.ownerId, props.spec, dock));
const table = useTableSort();
const ordered = computed(() =>
  layoutOrder(state.value, source.value, props.spec, strings, table.sort.value),
);
const selection = useLayoutSelection(props.shell, () => ordered.value, table);
const selected = selection.selected;
const label = computed(() => selectNode(state.value.tree, props.ownerId)?.title ?? "");
const query = computed(() => props.spec.source !== "children");
const grouped = computed(() => props.spec.layout !== "canvas" && !!props.spec.options?.group);
const columns = computed(() =>
  props.spec.layout === "table"
    ? tableColumns(state.value, source.value.items, props.spec.options, strings, !query.value)
    : [],
);
const onClickCapture = (event: MouseEvent) => {
  const root = event.currentTarget;
  if (!(root instanceof Element)) return;
  const id = layoutItemAt(event.composedPath(), root, ordered.value);
  if (id !== undefined) selection.onItemClick(event, id);
};
</script>

<template>
  <div
    :data-layout="spec.layout"
    :data-layout-tabs="spec.layout === 'tabs' ? '' : undefined"
    :data-layout-owner="ownerId"
    :data-layout-count="source.items.length"
    :class="cn(layoutFrame, spec.layout === 'tabs' && tabsLayoutFrame)"
    @click.capture="onClickCapture"
  >
    <BulkBar v-if="selected.length > 0" :shell="shell" :state="state" :ids="selected" />
    <p v-if="source.allDocked" :class="allDockedNote">{{ strings.allDocked }}</p>
    <TabsLayout
      v-else-if="spec.layout === 'tabs'"
      :shell="shell"
      :owner-id="ownerId"
      :spec="spec"
      :docked="docked"
    />
    <LayoutBoard
      v-else-if="spec.layout === 'board'"
      :shell="shell"
      :state="state"
      :items="source.items"
      :options="spec.options"
    />
    <LayoutCalendar
      v-else-if="spec.layout === 'calendar'"
      :shell="shell"
      :state="state"
      :items="source.items"
      :selected="selected"
      :options="spec.options"
    />
    <LayoutTimeline
      v-else-if="spec.layout === 'timeline'"
      :shell="shell"
      :state="state"
      :items="source.items"
      :selected="selected"
      :options="spec.options"
    />
    <template v-else-if="grouped">
      <section
        v-for="group in source.groups"
        :key="group.key"
        :data-layout-group="group.key"
        class="flex flex-col gap-2"
      >
        <h3 :class="layoutGroupHeading">{{ valueText(state, group.value) || "—" }}</h3>
        <LayoutItems
          :shell="shell"
          :state="state"
          :owner-id="ownerId"
          :spec="spec"
          :items="group.items"
          :label="label"
          :query="query"
          :selection="selection"
          :columns="columns"
        />
      </section>
    </template>
    <LayoutItems
      v-else
      :shell="shell"
      :state="state"
      :owner-id="ownerId"
      :spec="spec"
      :items="source.items"
      :label="label"
      :query="query"
      :selection="selection"
      :columns="columns"
      :host-grid="!query"
      :docked="docked"
      :tile-limit="tileLimit"
    />
  </div>
</template>
