<script lang="ts">
  /**
   * Plus (spec 05-shell §4.2), as the React shell's `AddButton`: named `label` (the default child
   * type's "Add …", else "Add card"). With at most one entry the card accepts now it adds it (or
   * does nothing) without a menu; with more it is a menu button (APG) listing them, by label, then
   * "New from template ▸ <title>" (toolbar.svelte.ts `useAddButton`); the button carries the menu
   * button's ARIA only then. Disabled with `reason` (a full `maxChildren`, no type that fits).
   */
  import type { CardId, CardNode, CardTypeDef } from "@/core";
  import type { SvelteShell } from "./shell";
  import { useAddButton } from "./toolbar.svelte";
  import IconButton from "./IconButton.svelte";
  import PopupMenu from "./PopupMenu.svelte";

  let {
    shell,
    node,
    label,
    types,
    size = "sm",
    reason = null,
    onAdd,
  }: {
    shell: SvelteShell;
    node: CardNode;
    label: string;
    types: readonly CardTypeDef[];
    size?: "xs" | "sm";
    reason?: string | null | undefined;
    onAdd?: (id: CardId) => void;
  } = $props();
  const add = useAddButton(
    shell,
    () => node,
    () => types,
    onAdd,
  );
  const button = add.button;
  const menuAria = $derived(add.many ? button.aria : {});
  const onClick = (event: MouseEvent) => {
    if (!reason) button.onClick(event);
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (add.many && !reason) button.onKeydown(event);
  };
</script>

<IconButton
  {...menuAria}
  icon="plus"
  {label}
  {size}
  {reason}
  resolver={shell.iconResolver}
  onclick={onClick}
  onkeydown={onKeydown}
/>
{#if button.open && button.opener}
  <PopupMenu
    id={button.id}
    {label}
    entries={add.entries()}
    anchor={button.opener}
    initialFocus={button.open}
    opener={button.opener}
    resolver={shell.iconResolver}
    onclose={() => button.close()}
  />
{/if}
