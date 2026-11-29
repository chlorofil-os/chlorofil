/**
 * One tab tile in `TabsLayout.tsx` (spec 03-views §3.1, 10-shell-conformance §3.6, DS §3.12):
 * type icon, subtle number, title, close button; right-click / Shift+F10 / long-press open the
 * shown card's menu, and drag reorders the strip.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { cn } from "@/lib/cn";
import {
  badge,
  badgeTone,
  nestRing,
  tabCloseButton,
  tabItem,
  tabItemActive,
} from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import type { TabItem } from "@/shell-common/tabsLayout";
import { useTileDrag } from "./drag";
import type { SolidShell } from "./shell";
import { contextMenuHandlers } from "./toolbar";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";

export function TabTile(props: {
  shell: SolidShell;
  tab: TabItem;
  id: string;
  panelId: string;
  number: string;
  onActivate: (tab: TabItem) => void;
  onClose: (tab: TabItem) => void;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const menu = contextMenuHandlers(shell, () => props.tab.targetId);
  const drag = useTileDrag(shell, () => props.tab.id);

  return (
    <div
      id={props.id}
      role="tab"
      data-card-id={props.tab.targetId}
      data-layout-item={props.tab.id}
      aria-selected={props.tab.active ? "true" : "false"}
      aria-controls={props.panelId}
      tabindex={props.tab.active ? 0 : -1}
      draggable={drag.movable}
      data-dragging={drag.dragging ? "true" : undefined}
      {...menu}
      {...drag.listeners}
      class={cn(tabItem, props.tab.active && tabItemActive, drag.nesting && nestRing)}
      on:click={() => {
        props.onActivate(props.tab);
      }}
    >
      <Icon
        icon={typeIconRef(props.tab.targetNode)}
        px={16}
        iconClass="shrink-0"
        resolver={shell.iconResolver}
      />
      <Show when={props.number}>
        <span data-card-number="" class={cn(badge, badgeTone.subtle)}>
          {props.number}
        </span>
      </Show>
      <span class="min-w-0 truncate">{props.tab.title}</span>
      <IconButton
        icon="x"
        size="xs"
        label={strings.closeTab}
        tabindex={-1}
        data-tab-close=""
        buttonClass={tabCloseButton}
        resolver={shell.iconResolver}
        onPress={(event) => {
          event.stopPropagation();
          props.onClose(props.tab);
        }}
      />
    </div>
  );
}
