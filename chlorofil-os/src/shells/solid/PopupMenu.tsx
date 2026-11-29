/**
 * A menu (WAI-ARIA APG menu pattern, spec 05-shell §3.2, 10-shell-conformance §3.5), as the React
 * shell's `Menu`: the card, workspace, crumb, Plus and bulk menus. A `role="menu"` manual popover
 * in the top layer (decision 184), moved to the shell root (or the modal dialog holding its
 * anchor, `menuHost`), under its anchor by CSS anchor positioning or at the pointer, at most 60vh
 * tall unless `fitBelow`; it fades in and leaves an exit copy on close. An item with a submenu
 * opens it as a second `PopupMenu` beside the item. The session (keys, choosing, focus) is menu.ts
 * `useMenu`'s; the owner disposes it on `onClose`.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, type JSX, Show, untrack } from "solid-js";
import type { MenuCloseReason } from "@/shell-common/menuController";
import type { IconResolver } from "@/shell-common/dom";
import {
  MENU_POPUP_ATTR,
  type MenuAnchor,
  type MenuEntry,
  menuHost,
  SUBMENU_ATTR,
} from "@/shell-common/menuEntries";
import { Keyed, MovedInto } from "./dom";
import { useMenu } from "./menu";
import { MenuEntries } from "./MenuEntries";

/** `PopupMenu`'s props. */
export interface PopupMenuProps {
  id: string;
  label: string;
  entries: readonly MenuEntry[];
  anchor: MenuAnchor;
  align?: "start" | "end" | undefined;
  initialFocus?: "first" | "last" | undefined;
  initialKey?: string | undefined;
  describedBy?: string | undefined;
  heightClass?: string | undefined;
  fitBelow?: boolean | undefined;
  menuClass?: string | undefined;
  submenuOf?: string | undefined;
  opener?: HTMLElement | null | undefined;
  returnFocus?: (() => void) | undefined;
  resolver?: IconResolver | undefined;
  onClose: (reason: MenuCloseReason) => void;
}

export function PopupMenu(props: PopupMenuProps): JSX.Element {
  const [popup, setPopup] = createSignal<HTMLElement>();
  const host = menuHost(untrack(() => props.anchor));
  const heightClass = () => props.heightClass ?? "max-h-[60vh]";
  const menu = useMenu(
    untrack(() => ({
      id: props.id,
      entries: () => props.entries,
      anchor: props.anchor,
      align: props.align ?? "start",
      initialFocus: props.initialFocus ?? "first",
      initialKey: props.initialKey,
      heightClass: heightClass(),
      fitBelow: props.fitBelow ?? false,
      extraClass: props.menuClass,
      submenuOf: props.submenuOf,
      opener: props.opener ?? null,
      onClose: (reason) => {
        props.onClose(reason);
      },
      returnFocus: props.returnFocus,
    })),
    popup,
  );
  const submenuOf = untrack(() => props.submenuOf);
  const attrs = {
    [MENU_POPUP_ATTR]: "",
    ...(submenuOf ? { [SUBMENU_ATTR]: submenuOf } : {}),
  };
  return (
    <MovedInto target={host}>
      <div
        id={props.id}
        ref={setPopup}
        role="menu"
        aria-label={props.label}
        aria-describedby={props.describedBy}
        tabindex="-1"
        popover="manual"
        {...attrs}
        class={menu.popupClass}
        on:keydown={menu.onKeyDown}
        on:pointermove={menu.onPointerMove}
        on:click={menu.onClick}
      >
        <MenuEntries entries={props.entries} submenu={menu.submenu()} resolver={props.resolver} />
      </div>
      <Show when={menu.open()}>
        {(open) => {
          const sub = open();
          return (
            <Keyed key={sub.id}>
              {(id) => (
                <PopupMenu
                  id={id}
                  label={sub.label}
                  entries={sub.entries}
                  anchor={sub.item}
                  submenuOf={props.id}
                  heightClass={heightClass()}
                  opener={sub.item}
                  returnFocus={() => {
                    sub.item.focus({ preventScroll: true });
                  }}
                  resolver={props.resolver}
                  onClose={() => {
                    menu.controller.closeSubmenu();
                  }}
                />
              )}
            </Keyed>
          );
        }}
      </Show>
    </MovedInto>
  );
}
