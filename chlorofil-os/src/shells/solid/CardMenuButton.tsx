/**
 * `⋮` "Card actions" (spec 05-shell §4.1, §3.1), as the React shell's `CardMenuButton`: a menu
 * button for the card menu (vertical, unlike the workspace menu's `[⋯]`), `data-card-menu-button`
 * its card's id. A click opens the card menu under it, Enter, Space or Down on its first item, Up
 * on the last; pressed again it closes. `aria-expanded` follows the card menu's controller.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX } from "solid-js";
import { useControllerSelect } from "@/bindings/solid";
import { toolsAccessor } from "./reactive";
import type { SolidShell } from "./shell";
import { CARD_MENU_ID } from "@/shell-common/menuEntries";
import { IconButton } from "./IconButton";

export function CardMenuButton(props: {
  shell: SolidShell;
  cardId: string;
  size?: "xs" | "sm" | undefined;
}): JSX.Element {
  const { shell } = props;
  const { actions, cardMenu } = shell;
  const revision = toolsAccessor(shell.context.registry);
  const expanded = useControllerSelect(cardMenu, (now) => {
    const menu = now.request;
    return menu?.cardId === props.cardId && menu.trigger === "button";
  });
  const reason = createMemo(() => {
    revision();
    return actions.reason("ui.cardMenu.open", { cardId: props.cardId });
  });
  const open = (event: Event, focusLast = false) => {
    if (!(event.currentTarget instanceof HTMLElement)) return;
    actions.openMenu({
      cardId: props.cardId,
      opener: event.currentTarget,
      trigger: "button",
      ...(focusLast ? { focusLast } : {}),
    });
  };
  const onClick = (event: MouseEvent) => {
    event.stopPropagation();
    open(event);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    event.stopPropagation();
    if (!reason()) open(event, event.key === "ArrowUp");
  };
  return (
    <IconButton
      aria-haspopup="menu"
      aria-expanded={expanded() ? "true" : "false"}
      aria-controls={expanded() ? CARD_MENU_ID : undefined}
      data-card-menu-button={props.cardId}
      icon="ellipsis-vertical"
      label={shell.context.config.strings.cardActions}
      size={props.size ?? "sm"}
      reason={reason()}
      resolver={shell.iconResolver}
      onPress={onClick}
      on:keydown={onKeyDown}
    />
  );
}
