/**
 * A menu's entries (spec 05-shell §3.2, 10-shell-conformance §3.5) as `PopupMenu` draws them:
 * items (`data-menu-item`, `data-label`, their role, `aria-checked`, `aria-current`,
 * `aria-disabled` with the reason as `aria-description` and tooltip, `aria-keyshortcuts`, a
 * submenu's `aria-haspopup` and `aria-expanded`), separators, labelled groups, the workspace
 * menu's columns and its save status line, each kept by its key while the entries are read anew.
 * Items are buttons out of the tab order; the menu's keys and clicks are its own (menu.ts
 * `useMenu`).
 *
 * @jsxImportSource solid-js
 */
import { For, type JSX, Match, Show, Switch } from "solid-js";
import { cn } from "@/lib/cn";
import {
  menuGroupLabel,
  menuItem,
  menuItemCheck,
  menuItemChevron,
  menuItemDescription,
  menuItemHint,
  menuItemIcon,
  menuItemLabel,
  menuItemTone,
  menuNote,
  menuSeparator,
  menuSyncStatus,
  workspaceMenuGrid,
  workspaceMenuNextColumn,
} from "@/shell-common/classes";
import type { IconResolver } from "@/shell-common/dom";
import { isDisabled, type MenuEntry, type MenuItemEntry } from "@/shell-common/menuEntries";
import { KeyedFor } from "./dom";
import { Icon } from "./Icon";

/** One kind of menu entry. */
type EntryOf<K extends MenuEntry["kind"]> = Extract<MenuEntry, { kind: K }>;

const checkable = (entry: MenuItemEntry) => (entry.role ?? "menuitem") !== "menuitem";

/** The narrowing `Match` of an entry of kind `kind`. */
const ofKind =
  <K extends MenuEntry["kind"]>(kind: K) =>
  (entry: MenuEntry): EntryOf<K> | false =>
    entry.kind === kind ? (entry as EntryOf<K>) : false;

const isSeparator = ofKind("separator");
const isStatus = ofKind("status");
const isGroup = ofKind("group");
const isColumns = ofKind("columns");
const isItem = ofKind("item");

export function MenuEntries(props: {
  entries: readonly MenuEntry[];
  submenu: string | null;
  resolver?: IconResolver | undefined;
}): JSX.Element {
  return (
    <KeyedFor each={props.entries} by={(entry) => entry.key}>
      {(entry) => (
        <Switch>
          <Match when={isSeparator(entry())}>
            <div role="separator" class={menuSeparator} />
          </Match>
          <Match when={isStatus(entry())}>
            {(status) => (
              <div role="presentation" class={menuNote}>
                <div id={status().id} class={menuSyncStatus}>
                  <Icon
                    icon={status().icon}
                    px={14}
                    iconClass={cn("shrink-0", status().alert && "text-primary")}
                    resolver={props.resolver}
                  />
                  {status().text}
                </div>
              </div>
            )}
          </Match>
          <Match when={isGroup(entry())}>
            {(group) => (
              <div role="group" aria-label={group().label}>
                <div role="presentation" class={menuGroupLabel}>
                  {group().label}
                </div>
                <MenuEntries
                  entries={group().entries}
                  submenu={props.submenu}
                  resolver={props.resolver}
                />
              </div>
            )}
          </Match>
          <Match when={isColumns(entry())}>
            {(columns) => (
              <div role="none" class={workspaceMenuGrid}>
                <For each={columns().columns}>
                  {(column, i) => (
                    <div role="none" class={cn("min-w-0", i() > 0 && workspaceMenuNextColumn)}>
                      <MenuEntries
                        entries={column}
                        submenu={props.submenu}
                        resolver={props.resolver}
                      />
                    </div>
                  )}
                </For>
              </div>
            )}
          </Match>
          <Match when={isItem(entry())}>
            {(item) => (
              <button
                type="button"
                role={item().role ?? "menuitem"}
                tabindex="-1"
                data-menu-item=""
                data-menu-key={item().key}
                data-label={item().label}
                aria-checked={checkable(item()) ? (item().checked ? "true" : "false") : undefined}
                aria-current={item().current ? "true" : undefined}
                aria-haspopup={item().submenu ? "menu" : undefined}
                aria-expanded={
                  item().submenu ? (props.submenu === item().key ? "true" : "false") : undefined
                }
                aria-disabled={isDisabled(item()) ? "true" : undefined}
                aria-description={item().disabledReason ?? undefined}
                title={item().disabledReason ?? undefined}
                aria-keyshortcuts={item().shortcut?.aria}
                class={cn(menuItem, menuItemTone(isDisabled(item())))}
              >
                <Show when={item().icon}>
                  {(icon) => (
                    <Icon
                      icon={icon()}
                      px={16}
                      iconClass={menuItemIcon}
                      resolver={props.resolver}
                    />
                  )}
                </Show>
                <span class={menuItemLabel}>
                  {item().label}
                  <Show when={item().description}>
                    <span class={menuItemDescription}>{item().description}</span>
                  </Show>
                </span>
                <Show when={item().shortcut}>
                  {(shortcut) => (
                    <span aria-hidden="true" class={menuItemHint(isDisabled(item()))}>
                      {shortcut().label}
                    </span>
                  )}
                </Show>
                <Show when={item().checked === true || item().current === true}>
                  <Icon
                    icon={{ name: "check" }}
                    px={14}
                    iconClass={menuItemCheck}
                    resolver={props.resolver}
                  />
                </Show>
                <Show when={item().submenu}>
                  <Icon
                    icon={{ name: "chevron-right" }}
                    px={14}
                    iconClass={menuItemChevron}
                    resolver={props.resolver}
                  />
                </Show>
              </button>
            )}
          </Match>
        </Switch>
      )}
    </KeyedFor>
  );
}
