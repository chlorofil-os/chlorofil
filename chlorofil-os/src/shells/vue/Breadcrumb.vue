<script setup lang="ts">
/**
 * The card path (spec 05-shell §2.2, 10-shell-conformance §3.4 "Card path"), as the React shell's
 * `WorkspaceBreadcrumb`: root .. current, ancestors as buttons (`data-crumb`), the current card as
 * text (`aria-current="page"`), with `chrome.crumbTrail` the forward trail after it dimmed. Every
 * separator is a crumb menu of the preceding card's children (`CrumbMenu`); folded ancestors sit in
 * a `…` menu of the hidden path. Never wraps; what is shown and folded is crumbs.ts
 * `useBreadcrumb`'s. A crumb navigates as a zoom. The browser keeps its own context menu here.
 * Each crumb is a drop target that appends the dropped card to its card (spec 03-views §4), ringed
 * while it would; every crumb but the current one is spring-loaded: a card drag resting on it
 * zooms there (decision 192).
 */
import { type PropType, ref } from "vue";
import { cn } from "@/lib/cn";
import { NATIVE_MENU_ATTR } from "@/lib/dom";
import { useControllerSelect, useWorkspace } from "@/bindings/vue";
import { CRUMB_MENU_HEIGHT } from "@/shell-common/breadcrumb";
import {
  crumb,
  crumbCurrent,
  crumbForward,
  crumbList,
  crumbMore,
  crumbNav,
  nestRing,
} from "@/shell-common/classes";
import type { VueShell } from "./shell";
import { useBreadcrumb } from "./crumbs";
import { crumbListeners } from "./drag";
import { useMenuButton } from "./menu";
import CrumbMenu from "./CrumbMenu.vue";
import PopupMenu from "./PopupMenu.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  navClass: { type: String, default: undefined },
});
const { strings } = props.shell.context.config;
const nav = ref<HTMLElement | null>(null);
const list = ref<HTMLElement | null>(null);
const { crumbs, current, forward, items, owners, moreEntries } = useBreadcrumb(
  props.shell,
  nav,
  list,
);
const more = useMenuButton();
const { open, opener, id, aria } = more;
const navAttrs = { [NATIVE_MENU_ATTR]: "" };
const navigate = (to: string) => props.shell.actions.navigate(to);
const focusId = useWorkspace(props.shell.context.store, (state) => state.ui.focusId);
const highlightId = useControllerSelect(props.shell.drag, (now) => now.nest?.id ?? null);
const drop = (id: string) => crumbListeners(props.shell, id, focusId.value);
const ringed = (id: string) => (id === highlightId.value ? nestRing : undefined);
</script>

<template>
  <nav
    v-if="current"
    ref="nav"
    :aria-label="strings.cardPath"
    v-bind="navAttrs"
    :class="cn(crumbNav, navClass)"
  >
    <ol ref="list" :class="crumbList">
      <li
        v-for="item in items"
        :key="item.kind === 'crumb' ? item.crumb.id : 'more'"
        :class="cn('flex min-w-0 items-center', item.kind === 'more' ? 'shrink-0' : 'shrink-[4]')"
      >
        <CrumbMenu :shell="shell" :at="owners(item.at)" />
        <template v-if="item.kind === 'more'">
          <button
            type="button"
            v-bind="aria"
            :aria-label="strings.showHiddenPath"
            :title="strings.showHiddenPath"
            :class="crumbMore"
            @click="more.onClick"
            @keydown="more.onKeydown"
          >
            …
          </button>
          <PopupMenu
            v-if="open && opener"
            :id="id"
            :label="strings.hiddenPath"
            :entries="moreEntries()"
            :anchor="opener"
            :initial-focus="open"
            :height-class="CRUMB_MENU_HEIGHT"
            :opener="opener"
            :resolver="shell.iconResolver"
            @close="more.close()"
          />
        </template>
        <button
          v-else
          type="button"
          data-crumb=""
          :title="item.crumb.title"
          v-bind="drop(item.crumb.id)"
          :class="cn(crumb, ringed(item.crumb.id))"
          @click="navigate(item.crumb.id)"
        >
          {{ item.crumb.title }}
        </button>
      </li>
      <li class="flex min-w-0 shrink items-center">
        <CrumbMenu :shell="shell" :at="owners(crumbs.length - 1)" />
        <span
          aria-current="page"
          :title="current.title"
          v-bind="drop(current.id)"
          :class="cn(crumbCurrent, ringed(current.id))"
          >{{ current.title }}</span
        >
      </li>
      <li v-for="(next, i) in forward" :key="next.id" class="flex min-w-0 shrink-[8] items-center">
        <CrumbMenu :shell="shell" :at="owners(crumbs.length + i)" />
        <button
          type="button"
          :title="next.title"
          v-bind="drop(next.id)"
          :class="cn(crumbForward, ringed(next.id))"
          @click="navigate(next.id)"
        >
          {{ next.title }}
        </button>
      </li>
    </ol>
  </nav>
</template>
