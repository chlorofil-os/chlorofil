/**
 * What `ctx.mountLayout` renders: the items of a layout spec (spec 03-views §3), with the bulk bar
 * above them while some are selected. A modified click selects in the capture phase, before the
 * item sees it. `docked`: the layout of the docked card. `tileLimit`: how many child tiles the
 * stage's grid mounts now (a zoom's first render, spec 05-shell §10).
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, Match, Show, Switch } from "solid-js";
import { type LayoutSpec, selectNode } from "@/core";
import { useWorkspace } from "@/bindings/solid";
import { cn } from "@/lib/cn";
import {
  allDockedNote,
  layoutFrame,
  layoutGroupHeading,
  tabsLayoutFrame,
} from "@/shell-common/classes";
import { layoutOrder, layoutSource, tableColumns, valueText } from "@/shell-common/layouts";
import { layoutItemAt } from "@/shell-common/selection";
import { BulkBar } from "./BulkBar";
import { KeyedFor } from "./dom";
import { LayoutBoard } from "./LayoutBoard";
import { LayoutCalendar } from "./LayoutCalendar";
import { LayoutItems } from "./LayoutItems";
import { useLayoutSelection, useTableSort } from "./layouts";
import { LayoutTimeline } from "./LayoutTimeline";
import type { SolidShell } from "./shell";
import { TabsLayout } from "./TabsLayout";

export function CardLayout(props: {
  shell: SolidShell;
  ownerId: string;
  spec: LayoutSpec;
  docked?: boolean | undefined;
  tileLimit?: number | undefined;
}): JSX.Element {
  const { shell } = props;
  const { strings, dock } = shell.context.config;
  const state = useWorkspace(shell.context.store, (now) => now);
  const source = createMemo(() => layoutSource(state(), props.ownerId, props.spec, dock));
  const table = useTableSort();
  const ordered = createMemo(() => layoutOrder(state(), source(), props.spec, strings, table.sort));
  const selection = useLayoutSelection(shell, ordered, table);
  const label = createMemo(() => selectNode(state().tree, props.ownerId)?.title ?? "");
  const query = createMemo(() => props.spec.source !== "children");
  const grouped = createMemo(() => props.spec.layout !== "canvas" && !!props.spec.options?.group);
  const columns = createMemo(() =>
    props.spec.layout === "table"
      ? tableColumns(state(), source().items, props.spec.options, strings, !query())
      : [],
  );
  const onClickCapture = (event: MouseEvent) => {
    const root = event.currentTarget;
    if (!(root instanceof Element)) return;
    const id = layoutItemAt(event.composedPath(), root, ordered());
    if (id !== undefined) selection.onItemClick(event, id);
  };
  const tabs = () => props.spec.layout === "tabs";
  return (
    <div
      data-layout={props.spec.layout}
      data-layout-owner={props.ownerId}
      data-layout-count={source().items.length}
      data-layout-tabs={tabs() ? "" : undefined}
      class={cn(layoutFrame, tabs() && tabsLayoutFrame)}
      on:click={{ handleEvent: onClickCapture, capture: true }}
    >
      <Show when={selection.selected.length > 0}>
        <BulkBar shell={shell} state={state()} ids={selection.selected} />
      </Show>
      <Switch>
        <Match when={source().allDocked}>
          <p class={allDockedNote}>{strings.allDocked}</p>
        </Match>
        <Match when={tabs()}>
          <TabsLayout
            shell={shell}
            ownerId={props.ownerId}
            spec={props.spec}
            docked={props.docked}
          />
        </Match>
        <Match when={props.spec.layout === "board"}>
          <LayoutBoard
            shell={shell}
            state={state()}
            items={source().items}
            options={props.spec.options}
          />
        </Match>
        <Match when={props.spec.layout === "calendar"}>
          <LayoutCalendar
            shell={shell}
            state={state()}
            items={source().items}
            selected={selection.selected}
            options={props.spec.options}
          />
        </Match>
        <Match when={props.spec.layout === "timeline"}>
          <LayoutTimeline
            shell={shell}
            state={state()}
            items={source().items}
            selected={selection.selected}
            options={props.spec.options}
          />
        </Match>
        <Match when={grouped()}>
          <KeyedFor each={source().groups} by={(group) => group.key}>
            {(group) => (
              <section data-layout-group={group().key} class="flex flex-col gap-2">
                <h3 class={layoutGroupHeading}>{valueText(state(), group().value) || "—"}</h3>
                <LayoutItems
                  shell={shell}
                  state={state()}
                  ownerId={props.ownerId}
                  spec={props.spec}
                  items={group().items}
                  label={label()}
                  query={query()}
                  selection={selection}
                  columns={columns()}
                />
              </section>
            )}
          </KeyedFor>
        </Match>
        <Match when={!grouped()}>
          <LayoutItems
            shell={shell}
            state={state()}
            ownerId={props.ownerId}
            spec={props.spec}
            items={source().items}
            label={label()}
            query={query()}
            selection={selection}
            columns={columns()}
            hostGrid={!query()}
            docked={props.docked}
            tileLimit={props.tileLimit}
          />
        </Match>
      </Switch>
    </div>
  );
}
