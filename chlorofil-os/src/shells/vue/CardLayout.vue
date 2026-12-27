<script setup lang="ts">
/**
 * A shell-owned layout of a set of cards (spec 03-views §3, decision 154, 10-shell-conformance
 * §3.6), what `ctx.mountLayout` renders in the Vue shell, as the React shell's `CardLayout`: the
 * items of the spec (shell-common `layoutSource`; the card's children or its query's matches) as a
 * grid of thumbnails (leaf cards as rows under it, decision 156; a bin's items captioned with their
 * facts, decision 198), every item as an icon cell (decision 209), list rows, a table, a board, a
 * calendar or a timeline; with `group`, a `data-layout-group` section per group under its heading.
 * Above them, while some of its items are selected, the bulk bar (spec 03-views §3.3).
 * Ctrl/Cmd- and Shift-clicks on any item select before the item sees them (decision 201), in the
 * layout's drawn order (`layoutOrder`). `docked`: the layout of the docked card, its grid the
 * dock's one column. `tileLimit`: how many child tiles the stage's grid mounts now (a zoom's first
 * render, spec 05-shell §10). Rules and models are shell-common's (`layouts.ts`, `selection.ts`).
 */
import { computed, type PropType } from "vue";
import { type LayoutSpec, selectNode } from "@/core";
import { useWorkspace } from "@/bindings/vue";
import { cn } from "@/lib/cn";
import { layoutFrame, layoutGroupHeading, tabsLayoutFrame } from "@/shell-common/classes";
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
const { strings } = props.shell.context.config;
const state = useWorkspace(props.shell.context.store, (now) => now);
const source = computed(() => layoutSource(state.value, props.ownerId, props.spec));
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
    <TabsLayout
      v-if="spec.layout === 'tabs'"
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
