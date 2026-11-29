<script lang="ts">
  /**
   * A menu's entries (spec 05-shell §3.2, 10-shell-conformance §3.5) as `PopupMenu` draws them:
   * items (`data-menu-item`, `data-label`, their role, `aria-checked`, `aria-current`,
   * `aria-disabled` with the reason as `aria-description` and tooltip, `aria-keyshortcuts`, a
   * submenu's `aria-haspopup` and `aria-expanded`), separators, labelled groups, the workspace
   * menu's columns and its save status line. Items are buttons out of the tab order; the menu's
   * keys and clicks are its own (menu.svelte.ts `useMenu`).
   */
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
  import { isDisabled, type MenuEntry, type MenuItemEntry } from "@/shell-common/menuEntries";
  import Icon from "./Icon.svelte";
  import MenuEntries from "./MenuEntries.svelte";

  let {
    entries,
    submenu = null,
    resolver,
  }: {
    entries: readonly MenuEntry[];
    submenu?: string | null;
    resolver?: IconResolver | undefined;
  } = $props();
  const check = { name: "check" };
  const chevron = { name: "chevron-right" };
  const checkable = (entry: MenuItemEntry) => (entry.role ?? "menuitem") !== "menuitem";
</script>

{#each entries as entry (entry.key)}
  {#if entry.kind === "separator"}
    <div role="separator" class={menuSeparator}></div>
  {:else if entry.kind === "status"}
    <div role="presentation" class={menuNote}>
      <div id={entry.id} class={menuSyncStatus}>
        <Icon
          icon={entry.icon}
          px={14}
          iconClass={cn("shrink-0", entry.alert && "text-primary")}
          {resolver}
        />{entry.text}
      </div>
    </div>
  {:else if entry.kind === "group"}
    <div role="group" aria-label={entry.label}>
      <div role="presentation" class={menuGroupLabel}>{entry.label}</div>
      <MenuEntries entries={entry.entries} {submenu} {resolver} />
    </div>
  {:else if entry.kind === "columns"}
    <div role="none" class={workspaceMenuGrid}>
      {#each entry.columns as column, i (i)}
        <div role="none" class={cn("min-w-0", i > 0 && workspaceMenuNextColumn)}>
          <MenuEntries entries={column} {submenu} {resolver} />
        </div>
      {/each}
    </div>
  {:else}
    <button
      type="button"
      role={entry.role ?? "menuitem"}
      tabindex="-1"
      data-menu-item=""
      data-menu-key={entry.key}
      data-label={entry.label}
      aria-checked={checkable(entry) ? (entry.checked ? "true" : "false") : undefined}
      aria-current={entry.current ? "true" : undefined}
      aria-haspopup={entry.submenu ? "menu" : undefined}
      aria-expanded={entry.submenu ? (submenu === entry.key ? "true" : "false") : undefined}
      aria-disabled={isDisabled(entry) ? "true" : undefined}
      aria-description={entry.disabledReason ?? undefined}
      title={entry.disabledReason ?? undefined}
      aria-keyshortcuts={entry.shortcut?.aria}
      class={cn(menuItem, menuItemTone(isDisabled(entry)))}
    >
      {#if entry.icon}
        <Icon icon={entry.icon} px={16} iconClass={menuItemIcon} {resolver} />
      {/if}
      <span class={menuItemLabel}
        >{entry.label}{#if entry.description}<span class={menuItemDescription}
            >{entry.description}</span
          >{/if}</span
      >{#if entry.shortcut}<span aria-hidden="true" class={menuItemHint(isDisabled(entry))}
          >{entry.shortcut.label}</span
        >{/if}
      {#if entry.checked || entry.current}
        <Icon icon={check} px={14} iconClass={menuItemCheck} {resolver} />
      {/if}
      {#if entry.submenu}
        <Icon icon={chevron} px={14} iconClass={menuItemChevron} {resolver} />
      {/if}
    </button>
  {/if}
{/each}
