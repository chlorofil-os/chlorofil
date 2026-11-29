<script lang="ts">
  /**
   * A breadcrumb separator (spec 05-shell §2.2): `ChevronRight` (12) on a 28×28 target, a menu
   * button for "Cards in {title}", the owner's children in child order with their type icons; the
   * one on the current path is checked and `aria-current="true"` and takes focus when the menu
   * opens. Choosing one navigates there as a zoom (crumbs.svelte.ts `crumbMenuEntries`). Nothing
   * without an owner (`at`).
   */
  import { CRUMB_MENU_HEIGHT } from "@/shell-common/breadcrumb";
  import { crumbSeparator } from "@/shell-common/classes";
  import { fill } from "@/shell-common/strings";
  import type { SvelteShell } from "./shell";
  import { type CrumbOwner, crumbMenuEntries } from "./crumbs.svelte";
  import { useMenuButton } from "./menu.svelte";
  import Icon from "./Icon.svelte";
  import PopupMenu from "./PopupMenu.svelte";

  let { shell, at = null }: { shell: SvelteShell; at?: CrumbOwner | null } = $props();
  const label = $derived(
    at ? fill(shell.context.config.strings.cardsIn, { title: at.owner.title }) : "",
  );
  const entries = () => (at ? crumbMenuEntries(shell, at.owner.id, at.onPath.id) : []);
  const button = useMenuButton();
  const chevron = { name: "chevron-right" };
</script>

{#if at}
  <button
    type="button"
    {...button.aria}
    aria-label={label}
    title={label}
    class={crumbSeparator}
    onclick={button.onClick}
    onkeydown={button.onKeydown}
  >
    <Icon icon={chevron} px={12} resolver={shell.iconResolver} />
  </button>
  {#if button.open && button.opener}
    <PopupMenu
      id={button.id}
      {label}
      entries={entries()}
      anchor={button.opener}
      initialFocus={button.open}
      heightClass={CRUMB_MENU_HEIGHT}
      opener={button.opener}
      resolver={shell.iconResolver}
      onclose={() => button.close()}
    />
  {/if}
{/if}
