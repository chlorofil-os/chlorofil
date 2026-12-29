/**
 * `⋮` "Card actions": the menu button of the card menu (spec 05-shell §3.1). Down opens it on its first item, Up on
 * the last.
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
