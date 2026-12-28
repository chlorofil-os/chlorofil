<script lang="ts">
  /**
   * `⋮` "Card actions" (spec 05-shell §4.1, §3.1), as the React shell's `CardMenuButton`: a menu
   * button for the card menu (vertical, unlike the workspace menu's `[⋯]`),
   * `data-card-menu-button` its card's id. A click opens the card menu under it, Enter, Space or
   * Down on its first item, Up on the last; pressed again it closes. `aria-expanded` follows the
   * card menu's controller.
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
