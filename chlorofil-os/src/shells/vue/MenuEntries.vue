<script setup lang="ts">
/**
 * A menu's entries (spec 05-shell §3.2, 10-shell-conformance §3.5) as `PopupMenu` draws them:
 * items (`data-menu-item`, `data-label`, their role, `aria-checked`, `aria-current`,
 * `aria-disabled` with the reason as `aria-description` and tooltip, `aria-keyshortcuts`, a
 * submenu's `aria-haspopup` and `aria-expanded`), separators, labelled groups, the workspace menu's
 * columns and its save status line. Items are buttons out of the tab order; the menu's keys and
 * clicks are its own (menu.ts `useMenu`).
 */
import type { PropType } from "vue";
import { cn } from "@/lib/cn";
import {
  menuGroupLabel,
  menuItem,
  menuItemCheck,
  menuItemChevron,
  menuItemDescription,
  menuItemHint,
  menuItemIcon,
  menuItemLabel,
  menuItemTone,
  menuNote,
  menuSeparator,
  menuSyncStatus,
  workspaceMenuGrid,
  workspaceMenuNextColumn,
} from "@/shell-common/classes";
import type { IconResolver } from "@/shell-common/dom";
import { isDisabled, type MenuEntry, type MenuItemEntry } from "./menu";
import Icon from "./Icon.vue";

defineProps({
  entries: { type: Array as PropType<readonly MenuEntry[]>, required: true },
  submenu: { type: String as PropType<string | null>, default: null },
  resolver: { type: Function as PropType<IconResolver>, default: undefined },
});
const check = { name: "check" };
const chevron = { name: "chevron-right" };
const checkable = (entry: MenuItemEntry) => (entry.role ?? "menuitem") !== "menuitem";
</script>

<template>
  <template v-for="entry in entries" :key="entry.key">
    <div v-if="entry.kind === 'separator'" role="separator" :class="menuSeparator" />
    <div v-else-if="entry.kind === 'status'" role="presentation" :class="menuNote">
      <div :id="entry.id" :class="menuSyncStatus">
        <Icon
          :icon="entry.icon"
          :px="14"
          :icon-class="cn('shrink-0', entry.alert && 'text-primary')"
          :resolver="resolver"
        />{{ entry.text }}
      </div>
    </div>
    <div v-else-if="entry.kind === 'group'" role="group" :aria-label="entry.label">
      <div role="presentation" :class="menuGroupLabel">{{ entry.label }}</div>
      <MenuEntries :entries="entry.entries" :submenu="submenu" :resolver="resolver" />
    </div>
    <div v-else-if="entry.kind === 'columns'" role="none" :class="workspaceMenuGrid">
      <div
        v-for="(column, i) in entry.columns"
        :key="i"
        role="none"
        :class="cn('min-w-0', i > 0 && workspaceMenuNextColumn)"
      >
        <MenuEntries :entries="column" :submenu="submenu" :resolver="resolver" />
      </div>
    </div>
    <button
      v-else
      type="button"
      :role="entry.role ?? 'menuitem'"
      tabindex="-1"
      data-menu-item=""
      :data-menu-key="entry.key"
      :data-label="entry.label"
      :aria-checked="checkable(entry) ? (entry.checked ? 'true' : 'false') : undefined"
      :aria-current="entry.current ? 'true' : undefined"
      :aria-haspopup="entry.submenu ? 'menu' : undefined"
      :aria-expanded="entry.submenu ? (submenu === entry.key ? 'true' : 'false') : undefined"
      :aria-disabled="isDisabled(entry) ? 'true' : undefined"
      :aria-description="entry.disabledReason ?? undefined"
      :title="entry.disabledReason ?? undefined"
      :aria-keyshortcuts="entry.shortcut?.aria"
      :class="cn(menuItem, menuItemTone(isDisabled(entry)))"
    >
      <Icon
        v-if="entry.icon"
        :icon="entry.icon"
        :px="16"
        :icon-class="menuItemIcon"
        :resolver="resolver"
      />
      <span :class="menuItemLabel"
        >{{ entry.label
        }}<span v-if="entry.description" :class="menuItemDescription">{{
          entry.description
        }}</span></span
      >
      <span v-if="entry.shortcut" aria-hidden="true" :class="menuItemHint(isDisabled(entry))">{{
        entry.shortcut.label
      }}</span>
      <Icon
        v-if="entry.checked || entry.current"
        :icon="check"
        :px="14"
        :icon-class="menuItemCheck"
        :resolver="resolver"
      />
      <Icon
        v-if="entry.submenu"
        :icon="chevron"
        :px="14"
        :icon-class="menuItemChevron"
        :resolver="resolver"
      />
    </button>
  </template>
</template>
