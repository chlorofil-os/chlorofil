/**
 * A child's row in a thumbnail's child preview (decision 189), as the React shell's `ListRow` and
 * `TableRow` of `CardPreview`: `list`, the type icon, title, summary badge and, with
 * `chrome.openGlyph` (decision 208), the Open mark, all one Open button; `table`, a `<tr>` whose
 * title cell's Open button covers the row, then the type's name and the last change. The Open
 * button behaves as the child's icon cell: named "Open <number> <title> <badge>", `aria-disabled`
 * with Open's refusal, the card menu's entry points. The row is a drop target whose top and bottom
 * edges reorder and whose middle nests, and while the card may move or copy a drag source (spec
 * 03-views §4, drag.ts `useTileDrag` on the `y` axis); the docked card's row is a target only.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { cn } from "@/lib/cn";
import { type ChildIcon, openChild } from "@/shell-common/childIcons";
import {
  cardPreviewButton,
  cardPreviewCell,
  cardPreviewIcon,
  cardPreviewOpen,
  cardPreviewRow,
  cardPreviewRowButton,
  cardPreviewTableRow,
  cardPreviewTitle,
  cardPreviewTitleCell,
  childDangerRing,
  childNestRing,
  dangerIcon,
  dragSourceFade,
} from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import { localDateTime, shortWhen, typeNameOf } from "@/shell-common/strings";
import { useTileDrag } from "./drag";
import type { SolidShell } from "./shell";
import { contextMenuHandlers } from "./toolbar";
import { Icon } from "./Icon";
import { SummaryBadge } from "./SummaryBadge";
import { TrashDropOverlay } from "./TrashDropOverlay";

export function PreviewRow(props: {
  shell: SolidShell;
  icon: ChildIcon;
  table?: boolean | undefined;
}): JSX.Element {
  const { shell } = props;
  const { strings, chrome } = shell.context.config;
  const title = () => props.icon.openWhy ?? props.icon.tooltip;
  const menuTriggers = contextMenuHandlers(shell, () => props.icon.node.id);
  const drag = useTileDrag(shell, () => props.icon.node.id, { axis: "y" });
  const frameState = () =>
    cn(
      drag.dragging && dragSourceFade,
      drag.nesting && childNestRing,
      drag.trashing && cn("relative", childDangerRing),
    );
  const open = (event: MouseEvent) => {
    openChild(shell, props.icon, event);
  };
  const button = (classes: string, children: JSX.Element) => (
    <button
      type="button"
      data-chlorofil-card={props.icon.node.id}
      aria-label={props.icon.label}
      aria-disabled={props.icon.openWhy !== null ? "true" : undefined}
      title={title()}
      aria-description={props.icon.openWhy ?? undefined}
      class={classes}
      {...menuTriggers}
      on:click={open}
    >
      {children}
    </button>
  );
  return (
    <Show
      when={!props.table}
      fallback={
        <tr
          draggable={drag.movable ? "true" : "false"}
          class={cn(cardPreviewTableRow, frameState())}
          {...drag.listeners}
        >
          <td class={cardPreviewTitleCell}>
            <Show when={drag.trashing}>
              <TrashDropOverlay label={strings.dropToTrash} />
            </Show>
            {button(cardPreviewRowButton, <>{props.icon.node.title}</>)}
          </td>
          <td class={cardPreviewCell}>{typeNameOf(strings, props.icon.node.type)}</td>
          <td class={cardPreviewCell} title={localDateTime(props.icon.node.updatedAt)}>
            {shortWhen(props.icon.node.updatedAt) || "—"}
          </td>
        </tr>
      }
    >
      <div
        draggable={drag.movable ? "true" : "false"}
        class={cn(cardPreviewRow, frameState())}
        {...drag.listeners}
      >
        <Show when={drag.trashing}>
          <TrashDropOverlay label={strings.dropToTrash} />
        </Show>
        {button(
          cardPreviewButton,
          <>
            <span class={cn(cardPreviewIcon, drag.trashing && dangerIcon)}>
              <Icon icon={typeIconRef(props.icon.node)} px={16} resolver={shell.iconResolver} />
            </span>
            <span class={cardPreviewTitle}>{props.icon.node.title}</span>
            <SummaryBadge summary={props.icon.summary} />
            <Show when={chrome.openGlyph}>
              <span
                aria-hidden="true"
                data-icon-open=""
                title={strings.open}
                class={cardPreviewOpen}
              >
                <Icon icon={{ name: "maximize-2" }} px={12} resolver={shell.iconResolver} />
              </span>
            </Show>
          </>,
        )}
      </div>
    </Show>
  );
}
