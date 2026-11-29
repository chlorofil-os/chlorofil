<script lang="ts">
  /**
   * A menu (WAI-ARIA APG menu pattern, spec 05-shell §3.2, 10-shell-conformance §3.5), as the
   * React shell's `Menu`: the card, workspace, crumb, Plus and bulk menus. A `role="menu"` manual
   * popover in the top layer (decision 184), moved to the shell root (or the modal dialog holding
   * its anchor) out of a wrapper that stays in place (no Svelte block ends on a moved node), under
   * its anchor by CSS anchor positioning or at the pointer, at most 60vh tall unless `fitBelow`;
   * it fades in and leaves an exit copy on close. An item with a submenu opens it as a second
   * `PopupMenu` beside the item. The session (keys, choosing, focus) is menu.svelte.ts
   * `useMenu`'s; the owner unmounts it on `onclose`.
   */
  import { untrack } from "svelte";
  import type { MenuCloseReason } from "@/shell-common/menuController";
  import type { IconResolver } from "@/shell-common/dom";
  import {
    MENU_POPUP_ATTR,
    type MenuAnchor,
    type MenuEntry,
    menuHost,
    SUBMENU_ATTR,
  } from "@/shell-common/menuEntries";
  import { portal } from "./dom";
  import { overlayExit, useMenu } from "./menu.svelte";
  import MenuEntries from "./MenuEntries.svelte";
  import PopupMenu from "./PopupMenu.svelte";

  let {
    id,
    label,
    entries,
    anchor,
    align = "start",
    initialFocus = "first",
    initialKey,
    describedBy,
    heightClass = "max-h-[60vh]",
    fitBelow = false,
    menuClass,
    submenuOf,
    opener = null,
    returnFocus,
    resolver,
    onclose,
  }: {
    id: string;
    label: string;
    entries: readonly MenuEntry[];
    anchor: MenuAnchor;
    align?: "start" | "end";
    initialFocus?: "first" | "last";
    initialKey?: string | undefined;
    describedBy?: string | undefined;
    heightClass?: string;
    fitBelow?: boolean;
    menuClass?: string | undefined;
    submenuOf?: string | undefined;
    opener?: HTMLElement | null;
    returnFocus?: (() => void) | undefined;
    resolver?: IconResolver | undefined;
    onclose?: (reason: MenuCloseReason) => void;
  } = $props();
  let popup: HTMLElement | undefined = $state();
  const host = menuHost(anchor);
  const menu = useMenu(
    untrack(() => ({
      id,
      entries: () => entries,
      anchor,
      align,
      initialFocus,
      initialKey,
      heightClass,
      fitBelow,
      extraClass: menuClass,
      submenuOf,
      opener,
      onClose: (reason: MenuCloseReason) => onclose?.(reason),
      returnFocus,
    })),
    () => popup,
  );
  const attrs = {
    [MENU_POPUP_ATTR]: "",
    ...(submenuOf ? { [SUBMENU_ATTR]: submenuOf } : {}),
  };
  const backToItem = (item: HTMLElement) => () => item.focus({ preventScroll: true });
</script>

<div class="contents">
  <div
    {id}
    bind:this={popup}
    role="menu"
    aria-label={label}
    aria-describedby={describedBy}
    tabindex="-1"
    popover="manual"
    {...attrs}
    class={menu.popupClass}
    onkeydown={menu.onKeydown}
    onpointermove={menu.onPointermove}
    onclick={menu.onClick}
    {@attach portal(host)}
    out:overlayExit|global
  >
    <MenuEntries {entries} submenu={menu.submenu} {resolver} />
  </div>
  {#if menu.open}
    {#key menu.open.id}
      <PopupMenu
        id={menu.open.id}
        label={menu.open.label}
        entries={menu.open.entries}
        anchor={menu.open.item}
        submenuOf={id}
        {heightClass}
        opener={menu.open.item}
        returnFocus={backToItem(menu.open.item)}
        {resolver}
        onclose={() => menu.controller.closeSubmenu()}
      />
    {/key}
  {/if}
</div>
