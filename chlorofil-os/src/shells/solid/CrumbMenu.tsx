/**
 * A breadcrumb separator (spec 05-shell §2.2): `ChevronRight` (12) on a 28×28 target, a menu
 * button for "Cards in {title}", the owner's children in child order with their type icons; the
 * one on the current path is checked and `aria-current="true"` and takes focus when the menu
 * opens. Choosing one navigates there as a zoom (crumbs.ts `crumbMenuEntries`). Nothing without
 * an owner (`at`).
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { CRUMB_MENU_HEIGHT } from "@/shell-common/breadcrumb";
import { crumbSeparator } from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import type { SolidShell } from "./shell";
import { type CrumbOwner, crumbMenuEntries } from "./crumbs";
import { useMenuButton } from "./menu";
import { Icon } from "./Icon";
import { PopupMenu } from "./PopupMenu";

export function CrumbMenu(props: { shell: SolidShell; at: CrumbOwner | null }): JSX.Element {
  const { shell } = props;
  const button = useMenuButton();
  return (
    <Show when={props.at}>
      {(at) => {
        const label = () => fill(shell.context.config.strings.cardsIn, { title: at().owner.title });
        const opened = () => {
          const focus = button.open();
          const opener = button.opener();
          return focus && opener ? { focus, opener } : null;
        };
        return (
          <>
            <button
              type="button"
              {...button.aria()}
              aria-label={label()}
              title={label()}
              class={crumbSeparator}
              on:click={button.onClick}
              on:keydown={button.onKeyDown}
            >
              <Icon icon={{ name: "chevron-right" }} px={12} resolver={shell.iconResolver} />
            </button>
            <Show when={opened()} keyed>
              {(menu) => (
                <PopupMenu
                  id={button.id}
                  label={label()}
                  entries={crumbMenuEntries(shell, at().owner.id, at().onPath.id)}
                  anchor={menu.opener}
                  initialFocus={menu.focus}
                  heightClass={CRUMB_MENU_HEIGHT}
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
      }}
    </Show>
  );
}
