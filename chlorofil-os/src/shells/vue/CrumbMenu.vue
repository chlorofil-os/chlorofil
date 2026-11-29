<script setup lang="ts">
/**
 * A breadcrumb separator (spec 05-shell §2.2): `ChevronRight` (12) on a 28×28 target, a menu button
 * for "Cards in {title}", the owner's children in child order with their type icons; the one on the
 * current path is checked and `aria-current="true"` and takes focus when the menu opens. Choosing
 * one navigates there as a zoom (crumbs.ts `crumbMenuEntries`). Nothing without an owner (`at`).
 */
import { computed, type PropType } from "vue";
import { CRUMB_MENU_HEIGHT } from "@/shell-common/breadcrumb";
import { crumbSeparator } from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import type { VueShell } from "./shell";
import { type CrumbOwner, crumbMenuEntries } from "./crumbs";
import { useMenuButton } from "./menu";
import Icon from "./Icon.vue";
import PopupMenu from "./PopupMenu.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  at: { type: Object as PropType<CrumbOwner | null>, default: null },
});
const label = computed(() =>
  props.at ? fill(props.shell.context.config.strings.cardsIn, { title: props.at.owner.title }) : "",
);
const entries = () =>
  props.at ? crumbMenuEntries(props.shell, props.at.owner.id, props.at.onPath.id) : [];
const button = useMenuButton();
const { open, opener, id, aria } = button;
const chevron = { name: "chevron-right" };
</script>

<template>
  <template v-if="at">
    <button
      type="button"
      v-bind="aria"
      :aria-label="label"
      :title="label"
      :class="crumbSeparator"
      @click="button.onClick"
      @keydown="button.onKeydown"
    >
      <Icon :icon="chevron" :px="12" :resolver="shell.iconResolver" />
    </button>
    <PopupMenu
      v-if="open && opener"
      :id="id"
      :label="label"
      :entries="entries()"
      :anchor="opener"
      :initial-focus="open"
      :height-class="CRUMB_MENU_HEIGHT"
      :opener="opener"
      :resolver="shell.iconResolver"
      @close="button.close()"
    />
  </template>
</template>
