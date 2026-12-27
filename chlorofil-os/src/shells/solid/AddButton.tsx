/**
 * Plus (spec 05-shell §4.2), as the React shell's `AddButton`: named `label` (the default child
 * type's "Add …", else "Add card"). With at most one entry the card accepts now it adds it (or
 * does nothing) without a menu; with more it is a menu button (APG) listing them, by label, then
 * "New from template ▸ <title>" (toolbar.ts `useAddButton`); the button carries the menu button's
 * ARIA only then. Disabled with `reason` (a full `maxChildren`, no type that fits).
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import type { CardId, CardNode, CardTypeDef } from "@/core";
import type { SolidShell } from "./shell";
import { useAddButton } from "./toolbar";
import { IconButton } from "./IconButton";
import { PopupMenu } from "./PopupMenu";

export function AddButton(props: {
  shell: SolidShell;
  node: CardNode;
  label: string;
  types: readonly CardTypeDef[];
  size?: "xs" | "sm" | undefined;
  reason?: string | null | undefined;
  onAdd?: ((id: CardId) => void) | undefined;
}): JSX.Element {
  const { shell } = props;
  const { button, many, entries } = useAddButton(
    shell,
    () => props.node,
    () => props.types,
    (id) => props.onAdd?.(id),
  );
  const onClick = (event: MouseEvent) => {
    if (!props.reason) button.onClick(event);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (many() && !props.reason) button.onKeyDown(event);
  };
  const opened = () => {
    const focus = button.open();
    const opener = button.opener();
    return focus && opener ? { focus, opener } : null;
  };
  return (
    <>
      <IconButton
        {...(many() ? button.aria() : {})}
        icon="plus"
        label={props.label}
        size={props.size ?? "sm"}
        reason={props.reason}
        resolver={shell.iconResolver}
        onPress={onClick}
        on:keydown={onKeyDown}
      />
      <Show when={opened()} keyed>
        {(menu) => (
          <PopupMenu
            id={button.id}
            label={props.label}
            entries={entries()}
            anchor={menu.opener}
            initialFocus={menu.focus}
            opener={menu.opener}
            resolver={shell.iconResolver}
            onClose={() => {
              button.close();
            }}
          />
        )}
      </Show>
    </>
  );
}
