<script lang="ts">
  /**
   * `⋮` "Card actions": the menu button of the card menu (spec 05-shell §3.1). Down opens it on its
   * first item, Up on the last.
   */
  import { controllerState } from "@/bindings/svelte";
  import { toolsCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import { CARD_MENU_ID } from "@/shell-common/menuEntries";
  import IconButton from "./IconButton.svelte";

  let {
    shell,
    cardId,
    size = "sm",
  }: { shell: SvelteShell; cardId: string; size?: "xs" | "sm" } = $props();
  const { actions, cardMenu } = shell;
  const revision = toolsCurrent(shell.context.registry);
  const request = controllerState(cardMenu, (now) => now.request);
  const expanded = $derived(
    request.current?.cardId === cardId && request.current.trigger === "button",
  );
  const reason = $derived.by(() => {
    void revision.current;
    return actions.reason("ui.cardMenu.open", { cardId });
  });
  const attrs = $derived({
    "aria-haspopup": "menu",
    "aria-expanded": expanded ? "true" : "false",
    "aria-controls": expanded ? CARD_MENU_ID : undefined,
    "data-card-menu-button": cardId,
  });
  const open = (event: Event, focusLast = false) => {
    if (!(event.currentTarget instanceof HTMLElement)) return;
    actions.openMenu({
      cardId,
      opener: event.currentTarget,
      trigger: "button",
      ...(focusLast ? { focusLast } : {}),
    });
  };
  const onClick = (event: MouseEvent) => {
    event.stopPropagation();
    open(event);
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    event.stopPropagation();
    if (!reason) open(event, event.key === "ArrowUp");
  };
</script>

<IconButton
  {...attrs}
  icon="ellipsis-vertical"
  label={shell.context.config.strings.cardActions}
  {size}
  {reason}
  resolver={shell.iconResolver}
  onclick={onClick}
  onkeydown={onKeydown}
/>
