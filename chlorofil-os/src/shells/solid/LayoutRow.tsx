/**
 * One `list` row or leaf row (spec 03-views §3.1, decision 156), as the React shell's
 * `LayoutRow`: an `option` of the rows' listbox (`data-layout-item`, a shell frame
 * `data-chlorofil-card`) with the type icon, the title (its Open button, `workspace.nav.focus`),
 * the summary badge, then the summary line, or for a leaf its thumbnail view embedded in the
 * row; a query's match shows its location, a bin item its facts (`binDetails`, decision 198). It
 * holds the roving tab stop while active; the card menu opens from `⋮`, right-click, Shift+F10
 * and long-press.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, Show } from "solid-js";
import { selectReadOnly } from "@/core";
import { useWorkspace } from "@/bindings/solid";
import { binDetails } from "@/shell-common/binFacts";
import { layoutRow, layoutRowTitle } from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import type { LayoutItem } from "@/shell-common/layouts";
import { CardMenuButton } from "./CardMenuButton";
import { CardView } from "./CardView";
import { Icon } from "./Icon";
import { type LayoutSelection, rowEvents } from "./layouts";
import type { SolidShell } from "./shell";
import { SummaryBadge } from "./SummaryBadge";

export function LayoutRow(props: {
  shell: SolidShell;
  item: LayoutItem;
  selection: LayoutSelection;
  query?: boolean | undefined;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const id = () => props.item.id;
  const readOnly = useWorkspace(shell.context.store, (state) => selectReadOnly(state, id()));
  const open = () => shell.actions.focus(id());
  const events = rowEvents(shell, props.selection, id, open);
  const selected = createMemo(() => props.selection.selected.includes(id()));
  const tabbable = createMemo(() => props.selection.active === id());
  const line = createMemo(
    () => props.item.read.summary.text ?? props.item.read.summary.status?.label ?? "",
  );
  const facts = createMemo(() =>
    props.item.bin ? binDetails(strings, props.item.bin.item, props.item.bin.archive) : "",
  );
  const onTitle = (event: MouseEvent) => {
    event.stopPropagation();
    open();
  };
  return (
    <div
      role="option"
      aria-selected={selected() ? "true" : "false"}
      aria-label={props.item.read.meta.title}
      data-layout-item={props.item.id}
      data-query-item={props.query ? props.item.id : undefined}
      data-chlorofil-card={props.item.id}
      data-leaf={props.item.leaf ? "" : undefined}
      data-readonly={readOnly() ? "" : undefined}
      tabindex={tabbable() ? 0 : -1}
      class={layoutRow(selected())}
      {...events}
    >
      <Icon
        icon={typeIconRef(props.item.node)}
        px={16}
        iconClass="mt-0.5 shrink-0 text-muted-foreground"
        resolver={shell.iconResolver}
      />
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <div class="flex min-w-0 items-center gap-2">
          <button type="button" tabindex={-1} class={layoutRowTitle} on:click={onTitle}>
            {props.item.read.meta.title}
          </button>
          <SummaryBadge summary={props.item.read.summary} />
        </div>
        <Show when={props.query && props.item.read.location}>
          <p class="truncate text-xs text-muted-foreground" title={props.item.read.location}>
            {props.item.read.location}
          </p>
        </Show>
        <Show when={facts()}>
          <p data-bin-facts="" class="truncate text-xs text-muted-foreground" title={facts()}>
            {facts()}
          </p>
        </Show>
        <Show
          when={props.item.leaf}
          fallback={
            <Show when={line()}>
              <p class="line-clamp-2 break-words text-xs text-muted-foreground">{line()}</p>
            </Show>
          }
        >
          <div class="flex min-h-0 flex-col text-sm">
            <CardView shell={shell} node={props.item.node} size="thumbnail" />
          </div>
        </Show>
      </div>
      <CardMenuButton shell={shell} cardId={props.item.id} size="xs" />
    </div>
  );
}
