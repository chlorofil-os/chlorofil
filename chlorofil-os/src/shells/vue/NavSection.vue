<script setup lang="ts">
/**
 * A collapsible panel section (spec 05-shell §2.3, APG disclosure): an `<h2>` button
 * (`<tree id>-heading`, `aria-expanded`, `aria-controls` its tree) that sets
 * `ui.panel.setSection`, then its tree (the slot); collapsed, an empty hidden tree keeps the id.
 * The button's text is the title alone, no whitespace around it, as React renders it.
 */
import { computed, type PropType } from "vue";
import type { PanelSection } from "@/core";
import { cn } from "@/lib/cn";
import { focusRing, navSectionHeading } from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import { NAV_TREE_IDS } from "@/shell-common/tree";
import type { VueShell } from "./shell";
import Icon from "./Icon.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  section: { type: String as PropType<PanelSection>, required: true },
  title: { type: String, required: true },
  collapsed: { type: Boolean, required: true },
});
const treeId = computed(() => NAV_TREE_IDS[props.section]);
const chevron = { name: "chevron-down" };
const toggle = () =>
  void callUi(props.shell.context, "ui.panel.setSection", {
    section: props.section,
    collapsed: !props.collapsed,
  });
</script>

<template>
  <section :aria-labelledby="`${treeId}-label`" class="mt-2 first:mt-0">
    <h2 :id="`${treeId}-label`">
      <button
        :id="`${treeId}-heading`"
        type="button"
        :aria-expanded="collapsed ? 'false' : 'true'"
        :aria-controls="treeId"
        :class="cn(navSectionHeading, focusRing)"
        @click="toggle"
      >
        <Icon
          :icon="chevron"
          :px="12"
          :icon-class="cn('shrink-0 transition-transform', collapsed && '-rotate-90')"
          :resolver="shell.iconResolver"
        />{{ title }}</button
      >
    </h2>
    <div v-if="collapsed" :id="treeId" role="tree" :aria-label="title" hidden />
    <slot v-else />
  </section>
</template>
