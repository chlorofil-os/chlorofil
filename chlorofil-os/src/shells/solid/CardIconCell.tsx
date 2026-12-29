/**
 * One card icon, in a thumbnail and as an `item` of the `icons` layout. The whole cell is the Open
 * button, a drop target, and a drag source while the card may move or copy.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { cn } from "@/lib/cn";
import { type ChildIcon, openChild } from "@/shell-common/childIcons";
import {
  cardIconBox,
  cardIconButton,
  cardIconCell,
  cardIconClamp,
  cardIconText,
  childDangerRing,
  childNestRing,
  dangerIcon,
  dragSourceFade,
  focusRing,
  layoutIconSelected,
} from "@/shell-common/classes";
import { ICON_VIEW_BOX } from "@/shell-common/cardViewParts";
import { typeIconRef } from "@/shell-common/icons";
import { useTileDrag } from "./drag";
import type { SolidShell } from "./shell";
import { contextMenuHandlers } from "./toolbar";
import { Icon } from "./Icon";
import { IconViewHost } from "./IconViewHost";
import { SummaryBadge } from "./SummaryBadge";
import { TrashDropOverlay } from "./TrashDropOverlay";

export function CardIconCell(props: {
  shell: SolidShell;
  icon: ChildIcon;
  item?: boolean | undefined;
  selected?: boolean | undefined;
}): JSX.Element {
  const { shell } = props;
  const { strings, chrome } = shell.context.config;
  const menuTriggers = contextMenuHandlers(shell, () => props.icon.node.id);
  const drag = useTileDrag(shell, () => props.icon.node.id);
  const open = (event: MouseEvent) => {
    openChild(shell, props.icon, event);
  };
  return (
    <div
      data-selected={props.selected ? "true" : undefined}
      draggable={drag.movable ? "true" : "false"}
      class={cn(
        cardIconCell,
        focusRing,
        props.item && layoutIconSelected,
        drag.dragging && dragSourceFade,
        drag.nesting && childNestRing,
        drag.trashing && cn("relative", childDangerRing),
      )}
      {...drag.listeners}
    >
      <Show when={drag.trashing}>
        <TrashDropOverlay label={strings.dropToTrash} />
      </Show>
      <button
        type="button"
        data-chlorofil-card={props.icon.node.id}
        data-layout-item={props.item ? props.icon.node.id : undefined}
        aria-label={props.icon.label}
        aria-disabled={props.icon.openWhy !== null ? "true" : undefined}
        title={props.icon.openWhy ?? undefined}
        aria-description={props.icon.openWhy ?? undefined}
        class={cardIconButton}
        {...menuTriggers}
        on:click={open}
      >
        <IconViewHost shell={shell} node={props.icon.node} boxClass={ICON_VIEW_BOX}>
          <span data-chlorofil-card={props.icon.node.id} data-size="icon" class={ICON_VIEW_BOX}>
            <span data-icon-box="" class={cn(cardIconBox, drag.trashing && dangerIcon)}>
              <Icon icon={typeIconRef(props.icon.node)} px={20} resolver={shell.iconResolver} />
            </span>
            <span class={cardIconText} title={props.icon.tooltip}>
              <span class={cardIconClamp}>{props.icon.node.title}</span>
            </span>
          </span>
        </IconViewHost>
        <Show when={chrome.openGlyph}>
          <span
            aria-hidden="true"
            data-icon-open=""
            title={props.icon.openWhy ? `${strings.open}: ${props.icon.openWhy}` : strings.open}
            class="absolute right-0 top-0 rounded-sm p-0.5 text-muted-foreground transition-colors group-hover:text-accent-foreground"
          >
            <Icon icon={{ name: "maximize-2" }} px={12} resolver={shell.iconResolver} />
          </span>
        </Show>
        <SummaryBadge summary={props.icon.summary} class="absolute left-0 top-0" />
      </button>
    </div>
  );
}
