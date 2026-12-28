<script setup lang="ts">
/**
 * The workspace menu's button (spec 05-shell §1.3, 10-shell-conformance §3.9 "Workspace menu"), as
 * the React shell's `WorkspaceMenu` and `WorkspaceHeaderMenu`: `[⋯]` (`Ellipsis`) in the stage
 * title bar (`cards`) or the top bar (`classic`), or with `header` the panel's workspace header,
 * the root card's title as a menu button ("Workspace menu: {title}"). Either opens the same menu
 * (workspaceMenu.ts `useWorkspaceMenu`), end-aligned under `[⋯]`, as tall as the room below allows,
 * two columns wide from `sm`.
 */
import type { PropType } from "vue";
import { useWorkspace } from "@/bindings/vue";
import { cn } from "@/lib/cn";
import { focusRing, hoverSurface, workspaceMenuWidth } from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import { WORKSPACE_MENU_BUTTON_ATTR } from "@/shell-common/workspaceMenuEntries";
import type { VueShell } from "./shell";
import { useMenuButton } from "./menu";
import { useWorkspaceMenu } from "./workspaceMenu";
import Icon from "./Icon.vue";
import IconButton from "./IconButton.vue";
import PopupMenu from "./PopupMenu.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  header: { type: Boolean, default: false },
});
const { strings } = props.shell.context.config;
const rootTitle = useWorkspace(props.shell.context.store, (state) => state.tree.title);
const menu = useWorkspaceMenu(props.shell);
const button = useMenuButton();
const { open, opener, id, aria } = button;
const chevrons = { name: "chevrons-up-down" };
const marker = { [WORKSPACE_MENU_BUTTON_ATTR]: "" };
const headerClass = cn(
  "flex min-w-0 flex-1 items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-sm font-semibold text-foreground transition-colors",
  hoverSurface,
  focusRing,
);
</script>

<template>
  <button
    v-if="header"
    type="button"
    v-bind="aria"
    :aria-label="fill(strings.workspaceMenuOf, { title: rootTitle })"
    :title="rootTitle"
    :class="headerClass"
    @click="button.onClick"
    @keydown="button.onKeydown"
  >
    <span class="min-w-0 truncate">{{ rootTitle }}</span>
    <Icon
      :icon="chevrons"
      :px="14"
      icon-class="shrink-0 text-muted-foreground"
      :resolver="shell.iconResolver"
    />
  </button>
  <IconButton
    v-else
    v-bind="{ ...aria, ...marker }"
    icon="ellipsis"
    :label="strings.workspaceMenu"
    button-class="shrink-0"
    :resolver="shell.iconResolver"
    @click="button.onClick"
    @keydown="button.onKeydown"
  />
  <PopupMenu
    v-if="open && opener"
    :id="id"
    :label="strings.workspaceMenu"
    :entries="menu.entries"
    :anchor="opener"
    :align="header ? 'start' : 'end'"
    :initial-focus="open"
    :described-by="menu.describedBy"
    fit-below
    :menu-class="workspaceMenuWidth"
    :opener="opener"
    :resolver="shell.iconResolver"
    @close="button.close()"
  />
</template>
