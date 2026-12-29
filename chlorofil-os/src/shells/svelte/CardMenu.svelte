<script lang="ts">
  /**
   * The card menu (spec 05-shell §3), or the bulk menu of a selection the card heads. Closing
   * without a choice returns focus to the opener, else the stage heading. The request is taken once
   * (Workspace.svelte keys the menu per request): closing clears it before focus returns and the
   * chosen item runs.
   */
  import { untrack } from "svelte";
  import type { CardMenuRequest } from "@/shell-common/menuController";
  import type { SvelteShell } from "./shell";
  import { CARD_MENU_ID } from "@/shell-common/menuEntries";
  import { useCardMenu } from "./toolbar.svelte";
  import PopupMenu from "./PopupMenu.svelte";

  let { shell, request: live }: { shell: SvelteShell; request: CardMenuRequest<HTMLElement> } =
    $props();
  const request = untrack(() => live);
  const menu = useCardMenu(shell, () => request);
</script>

{#if menu.model}
  <PopupMenu
    id={CARD_MENU_ID}
    label={menu.model.label}
    entries={menu.entries}
    anchor={request.at ?? request.opener}
    align="end"
    initialFocus={request.focusLast ? "last" : "first"}
    opener={request.opener}
    returnFocus={menu.returnFocus}
    resolver={shell.iconResolver}
    onclose={() => shell.cardMenu.close()}
  />
{/if}
