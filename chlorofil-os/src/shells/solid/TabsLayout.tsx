/**
 * The `tabs` layout (spec 03-views §3.1, 10-shell-conformance §3.6, plan decisions 245–247):
 * a tablist strip with roving tabindex, close buttons, Plus new-tab button and "+N" overflow,
 * and the active child's full view (or thumbnail if leaf) in the tabpanel.
 *
 * @jsxImportSource solid-js
 */
import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  For,
  type JSX,
  onCleanup,
  Show,
} from "solid-js";
import { DOCK_TYPE, isLeafType, type LayoutSpec, selectDisplayNumber, selectNode } from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/solid";
import { cn } from "@/lib/cn";
import {
  badge,
  badgeTone,
  TABS_LAYOUT_HOST,
  tabItem,
  tabListStrip,
  tabMeasureRow,
  tabMoreButton,
  tabPanel,
  tabsCard,
} from "@/shell-common/classes";
import { toolbarModel } from "@/shell-common/controls";
import { typeIconRef } from "@/shell-common/icons";
import { runLayoutCall } from "@/shell-common/layouts";
import type { MenuEntry } from "@/shell-common/menuEntries";
import { fill } from "@/shell-common/strings";
import {
  activateTabCall,
  closeTabCalls,
  nextTabId,
  partitionTabs,
  type TabItem,
  tabsModelOf,
  tabsThatFit,
} from "@/shell-common/tabsLayout";
import { Keyed, KeyedFor } from "./dom";
import { useMenuButton } from "./menu";
import { cardTypesAccessor, toolsAccessor } from "./reactive";
import type { SolidShell } from "./shell";
import { AddButton } from "./AddButton";
import { CardLayout } from "./CardLayout";
import { CardView } from "./CardView";
import { Icon } from "./Icon";
import { PopupMenu } from "./PopupMenu";
import { TabTile } from "./TabTile";

export function TabsLayout(props: {
  shell: SolidShell;
  ownerId: string;
  spec: LayoutSpec;
  docked?: boolean | undefined;
}): JSX.Element {
  const { shell } = props;
  const { store, registry, config } = shell.context;
  const { strings } = config;
  const tree = useWorkspace(store, (state) => state.tree);
  const tools = toolsAccessor(registry);
  const revision = cardTypesAccessor();
  const shareOpens = useControllerSelect(shell.actions, (now) => now.shareOpens);
  const owner = createMemo(() => selectNode(tree(), props.ownerId));
  const model = createMemo(() => {
    const current = owner();
    return current ? tabsModelOf(tree(), current) : null;
  });
  const items = createMemo(() => model()?.items ?? []);
  const addModel = createMemo(() => {
    tools();
    revision();
    shareOpens();
    const current = owner();
    if (!current || current.type === DOCK_TYPE || props.spec.options?.newTab === false) return null;
    const add = toolbarModel(registry, strings, current, "full", shell.actions.shareTool()).add;
    return add.shown ? add : null;
  });
  const baseId = createUniqueId();
  const panelId = `${baseId}-panel`;
  const [stripEl, setStripEl] = createSignal<HTMLElement>();
  const [measureEl, setMeasureEl] = createSignal<HTMLElement>();
  const [addEl, setAddEl] = createSignal<HTMLElement>();
  const [maxVisible, setMaxVisible] = createSignal(Number.POSITIVE_INFINITY);
  const [pendingAdd, setPendingAdd] = createSignal<ReadonlySet<string> | null>(null);
  const partitioned = createMemo(() => partitionTabs(items(), maxVisible()));
  const visible = createMemo(() => partitioned().visible);
  const overflow = createMemo(() => partitioned().overflow);
  const bare = createMemo(() => owner()?.type === DOCK_TYPE && items().length === 1);
  const activeTabElId = createMemo(() => {
    const active = model()?.activeItem;
    return active ? `${baseId}-tab-${active.id}` : undefined;
  });

  const measure = () => {
    const strip = stripEl();
    const row = measureEl();
    if (!strip || !row) return;
    const cells = Array.from(row.children) as HTMLElement[];
    const more = cells.pop();
    const style = getComputedStyle(strip);
    const gap = parseFloat(style.columnGap) || 0;
    const add = addEl();
    const plus = add ? add.offsetWidth + gap : 0;
    const available =
      strip.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - plus;
    setMaxVisible(
      tabsThatFit(
        cells.map((cell) => cell.offsetWidth),
        available,
        (more?.offsetWidth ?? 0) + gap,
        gap,
      ),
    );
  };

  createEffect(() => {
    items();
    addModel();
    const strip = stripEl();
    const row = measureEl();
    if (!strip || !row) return;
    queueMicrotask(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    onCleanup(() => observer.disconnect());
  });

  createEffect(() => {
    const list = items();
    const current = owner();
    const before = pendingAdd();
    const fresh = before && current ? list.find((item) => !before.has(item.id)) : undefined;
    if (!fresh || !current) return;
    setPendingAdd(null);
    queueMicrotask(() => void runLayoutCall(registry, strings, activateTabCall(current, fresh)));
  });

  const onActivate = (tab: TabItem) => {
    const current = owner();
    if (current) void runLayoutCall(registry, strings, activateTabCall(current, tab));
  };
  const onClose = (tab: TabItem) => {
    const current = owner();
    if (!current) return;
    void (async () => {
      for (const call of closeTabCalls(current, tab)) {
        if (!(await runLayoutCall(registry, strings, call))) return;
      }
    })();
  };
  const onAdd = () => {
    setPendingAdd(new Set(items().map((item) => item.id)));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const target =
      event.target instanceof HTMLElement
        ? event.target.closest<HTMLElement>('[role="tab"]')
        : null;
    if (!target) return;
    const currentId = target.getAttribute("data-layout-item");
    if (!currentId) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      const prevId = nextTabId(visible(), currentId, "prev");
      if (prevId) stripEl()?.querySelector<HTMLElement>(`[data-layout-item="${prevId}"]`)?.focus();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      const nextId = nextTabId(visible(), currentId, "next");
      if (nextId) stripEl()?.querySelector<HTMLElement>(`[data-layout-item="${nextId}"]`)?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      const homeId = nextTabId(visible(), currentId, "home");
      if (homeId) stripEl()?.querySelector<HTMLElement>(`[data-layout-item="${homeId}"]`)?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      const endId = nextTabId(visible(), currentId, "end");
      if (endId) stripEl()?.querySelector<HTMLElement>(`[data-layout-item="${endId}"]`)?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      if (event.target instanceof HTMLElement && event.target.closest("[data-tab-close]")) return;
      event.preventDefault();
      const tab = visible().find((item) => item.id === currentId);
      if (tab) onActivate(tab);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      const tab = visible().find((item) => item.id === currentId);
      if (tab) onClose(tab);
    }
  };

  const moreButton = useMenuButton();
  const moreEntries = (): MenuEntry[] =>
    overflow().map((tab) => ({
      kind: "item",
      key: tab.id,
      label: tab.title,
      onSelect: () => onActivate(tab),
    }));
  const openedMore = () => {
    const focus = moreButton.open();
    const opener = moreButton.opener();
    return focus && opener ? { focus, opener } : null;
  };

  return (
    <div class={owner()?.type === DOCK_TYPE ? TABS_LAYOUT_HOST : tabsCard}>
      <Show when={!bare()}>
        <div
          ref={setStripEl}
          role="tablist"
          data-tab-strip=""
          aria-orientation="horizontal"
          class={tabListStrip}
          on:keydown={onKeyDown}
        >
          <KeyedFor each={visible()} by={(tab) => tab.id}>
            {(tab) => (
              <TabTile
                shell={shell}
                tab={tab()}
                id={`${baseId}-tab-${tab().id}`}
                panelId={panelId}
                number={selectDisplayNumber(tree(), tab().targetId)}
                onActivate={onActivate}
                onClose={onClose}
              />
            )}
          </KeyedFor>
          <Show when={addModel()}>
            {(add) => (
              <Show when={owner()}>
                {(current) => (
                  <span ref={setAddEl} class="mb-1 shrink-0">
                    <AddButton
                      size="xs"
                      shell={shell}
                      node={current()}
                      label={add().label}
                      types={add().types}
                      reason={add().reason}
                      onAdd={onAdd}
                    />
                  </span>
                )}
              </Show>
            )}
          </Show>
          <Show when={overflow().length > 0}>
            <button
              type="button"
              {...moreButton.aria()}
              aria-label={fill(strings.tabsMore, { n: overflow().length })}
              data-tab-more={overflow().length}
              class={tabMoreButton}
              on:click={moreButton.onClick}
              on:keydown={moreButton.onKeyDown}
            >
              +{overflow().length}
            </button>
            <Show when={openedMore()} keyed>
              {(menu) => (
                <PopupMenu
                  id={moreButton.id}
                  label={fill(strings.tabsMore, { n: overflow().length })}
                  entries={moreEntries()}
                  anchor={menu.opener}
                  initialFocus={menu.focus}
                  opener={menu.opener}
                  resolver={shell.iconResolver}
                  onClose={() => moreButton.close()}
                />
              )}
            </Show>
          </Show>
          <div ref={setMeasureEl} aria-hidden="true" class={tabMeasureRow}>
            <For each={items()}>
              {(tab) => {
                const num = () => selectDisplayNumber(tree(), tab.targetId);
                return (
                  <span class={tabItem}>
                    <Icon
                      icon={typeIconRef(tab.targetNode)}
                      px={16}
                      iconClass="shrink-0"
                      resolver={shell.iconResolver}
                    />
                    <Show when={num()}>
                      <span class={cn(badge, badgeTone.subtle)}>{num()}</span>
                    </Show>
                    <span class="min-w-0 truncate">{tab.title}</span>
                    <span class="-mr-1 h-6 w-6 shrink-0" />
                  </span>
                );
              }}
            </For>
            <span class={tabMoreButton}>+{items().length}</span>
          </div>
        </div>
      </Show>

      <div
        id={panelId}
        role={bare() ? undefined : "tabpanel"}
        aria-labelledby={bare() ? undefined : activeTabElId()}
        tabindex={bare() ? undefined : 0}
        data-tab-panel={model()?.activeTargetId ?? ""}
        class={tabPanel}
      >
        <Show
          when={model()?.activeTargetNode}
          fallback={
            <div class="py-8 text-center text-sm text-muted-foreground">
              {strings.containerEmpty}
            </div>
          }
        >
          {(target) => (
            <Keyed key={target().id}>
              {() => (
                <CardView
                  shell={shell}
                  node={target()}
                  size={isLeafType(target().type) ? "thumbnail" : "full"}
                  layout={(innerSpec) => (
                    <CardLayout
                      shell={shell}
                      ownerId={target().id}
                      spec={innerSpec}
                      docked={props.docked}
                    />
                  )}
                />
              )}
            </Keyed>
          )}
        </Show>
      </div>
    </div>
  );
}
