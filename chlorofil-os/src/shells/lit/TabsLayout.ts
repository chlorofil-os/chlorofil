/**
 * The `tabs` layout (spec 03-views §3.1, 10-shell-conformance §3.6, plan decisions 245–247),
 * `<chlorofil-lit-tabs-layout>`: a tablist strip with roving tabindex, close buttons, Plus
 * new-tab button and "+N" overflow, and the active child's full view (or thumbnail if leaf) in
 * the tabpanel.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import {
  DOCK_TYPE,
  isLeafType,
  type LayoutSpec,
  selectDisplayNumber,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { ControllerState, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import {
  badge,
  badgeTone,
  nestRing,
  tabCloseButton,
  tabItem,
  tabItemActive,
  tabListStrip,
  tabMeasureRow,
  tabMoreButton,
  tabPanel,
  tabsCard,
  TABS_LAYOUT_HOST,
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
import { iconButton, iconSpan } from "./controls";
import { dragState, markOf, tileDrag } from "./drag";
import { ShellElement, uniqueId } from "./element";
import { MenuButton, popupMenu } from "./menu";
import { CardTypesRevision, toolsListen } from "./reactive";
import type { LitShell } from "./shell";
import { cardMenuTriggers } from "./toolbar";

export class LitTabsLayout extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    ownerId: { attribute: false },
    spec: { attribute: false },
    docked: { attribute: false },
    maxVisible: { state: true },
  };

  declare shell: LitShell;
  declare ownerId: string;
  declare spec: LayoutSpec;
  declare docked: boolean | undefined;
  declare maxVisible: number;

  private state: WorkspaceController<WorkspaceState> | undefined;
  private shareOpens: ControllerState<{ readonly shareOpens: boolean }, boolean> | undefined;
  private drag: ReturnType<typeof dragState> | undefined;
  private readonly more = new MenuButton(this);
  private readonly baseId = uniqueId();
  private readonly panelId = `${this.baseId}-panel`;
  private pendingAdd: ReadonlySet<string> | null = null;
  private observedStrip: HTMLElement | undefined;
  private stopStrip: (() => void) | undefined;
  private measureKey = "";
  private measuredKey = "";

  constructor() {
    super();
    this.maxVisible = Number.POSITIVE_INFINITY;
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    if (!this.state) {
      const shell = this.shell;
      this.state = new WorkspaceController(this, shell.context.store, (now) => now);
      this.shareOpens = new ControllerState(this, shell.actions, (now) => now.shareOpens);
      this.drag = dragState(this, shell);
      toolsListen(this, shell.context.registry);
    }
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopStrip?.();
    this.stopStrip = undefined;
    this.observedStrip = undefined;
  }

  override updated(): void {
    const strip = this.querySelector<HTMLElement>("[data-tab-strip]");
    if (strip !== this.observedStrip) {
      this.stopStrip?.();
      this.observedStrip = strip ?? undefined;
      if (strip) {
        const observer = new ResizeObserver(() => this.measure());
        observer.observe(strip);
        this.stopStrip = () => observer.disconnect();
      } else {
        this.stopStrip = undefined;
      }
    }
    if (strip && this.measureKey !== this.measuredKey) {
      this.measuredKey = this.measureKey;
      queueMicrotask(() => this.measure());
    }
    const before = this.pendingAdd;
    const state = this.state?.value;
    if (before && state) {
      const owner = selectNode(state.tree, this.ownerId);
      const items = owner ? tabsModelOf(state.tree, owner).items : [];
      const fresh = items.find((item) => !before.has(item.id));
      if (fresh && owner) {
        this.pendingAdd = null;
        const { registry, config } = this.shell.context;
        void runLayoutCall(registry, config.strings, activateTabCall(owner, fresh));
      }
    }
  }

  private measure(): void {
    const strip = this.querySelector<HTMLElement>("[data-tab-strip]");
    const row = this.querySelector<HTMLElement>("[data-tab-measure]");
    if (!strip || !row) return;
    const cells = Array.from(row.children) as HTMLElement[];
    const more = cells.pop();
    const style = getComputedStyle(strip);
    const gap = parseFloat(style.columnGap) || 0;
    const add = strip.querySelector<HTMLElement>("[data-tab-add]");
    const plus = add ? add.offsetWidth + gap : 0;
    const available =
      strip.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - plus;
    const next = tabsThatFit(
      cells.map((cell) => cell.offsetWidth),
      available,
      (more?.offsetWidth ?? 0) + gap,
      gap,
    );
    if (this.maxVisible !== next) this.maxVisible = next;
  }

  private onActivate(tab: TabItem): void {
    const state = this.state?.value;
    if (!state) return;
    const owner = selectNode(state.tree, this.ownerId);
    if (!owner) return;
    const { registry, config } = this.shell.context;
    void runLayoutCall(registry, config.strings, activateTabCall(owner, tab));
  }

  private onClose(tab: TabItem): void {
    const state = this.state?.value;
    if (!state) return;
    const owner = selectNode(state.tree, this.ownerId);
    if (!owner) return;
    const { registry, config } = this.shell.context;
    void (async () => {
      for (const call of closeTabCalls(owner, tab)) {
        if (!(await runLayoutCall(registry, config.strings, call))) return;
      }
    })();
  }

  private onKeyDown(visible: readonly TabItem[], event: KeyboardEvent): void {
    const target =
      event.target instanceof HTMLElement
        ? event.target.closest<HTMLElement>('[role="tab"]')
        : null;
    if (!target) return;
    const currentId = target.getAttribute("data-layout-item");
    if (!currentId) return;
    const strip = this.querySelector<HTMLElement>("[data-tab-strip]");
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      const prevId = nextTabId(visible, currentId, "prev");
      if (prevId) strip?.querySelector<HTMLElement>(`[data-layout-item="${prevId}"]`)?.focus();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      const nextId = nextTabId(visible, currentId, "next");
      if (nextId) strip?.querySelector<HTMLElement>(`[data-layout-item="${nextId}"]`)?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      const homeId = nextTabId(visible, currentId, "home");
      if (homeId) strip?.querySelector<HTMLElement>(`[data-layout-item="${homeId}"]`)?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      const endId = nextTabId(visible, currentId, "end");
      if (endId) strip?.querySelector<HTMLElement>(`[data-layout-item="${endId}"]`)?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      if (event.target instanceof HTMLElement && event.target.closest("[data-tab-close]")) return;
      event.preventDefault();
      const tab = visible.find((item) => item.id === currentId);
      if (tab) this.onActivate(tab);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      const tab = visible.find((item) => item.id === currentId);
      if (tab) this.onClose(tab);
    }
  }

  private renderTab(state: WorkspaceState, tab: TabItem): TemplateResult {
    const shell = this.shell;
    const { strings } = shell.context.config;
    const number = selectDisplayNumber(state.tree, tab.targetId);
    const mark = markOf(this.drag?.value, tab.id);
    return html`<div
      id=${`${this.baseId}-tab-${tab.id}`}
      role="tab"
      data-card-id=${tab.targetId}
      data-layout-item=${tab.id}
      aria-selected=${tab.active ? "true" : "false"}
      aria-controls=${this.panelId}
      tabindex=${tab.active ? "0" : "-1"}
      data-dragging=${mark.dragging ? "true" : nothing}
      class=${cn(tabItem, tab.active && tabItemActive, mark.nesting && nestRing)}
      ${cardMenuTriggers(shell, tab.targetId)}
      ${tileDrag(shell, tab.id)}
      @click=${() => {
        this.onActivate(tab);
      }}
    >
      ${iconSpan(typeIconRef(tab.targetNode), 16, "shrink-0", shell.iconResolver)}
      ${number
        ? html`<span data-card-number="" class=${cn(badge, badgeTone.subtle)}>${number}</span>`
        : nothing}
      <span class="min-w-0 truncate">${tab.title}</span>
      ${iconButton({
        icon: "x",
        size: "xs",
        label: strings.closeTab,
        resolver: shell.iconResolver,
        buttonClass: tabCloseButton,
        attrs: { tabindex: "-1", "data-tab-close": "" },
        onPress: (event) => {
          event.stopPropagation();
          this.onClose(tab);
        },
      })}
    </div>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    if (!state) return nothing;
    const shell = this.shell;
    const { registry, config } = shell.context;
    const { strings } = config;
    void this.shareOpens?.value;
    const owner = selectNode(state.tree, this.ownerId);
    const model = owner ? tabsModelOf(state.tree, owner) : null;
    const items = model?.items ?? [];
    const addModel =
      owner && owner.type !== DOCK_TYPE && this.spec.options?.newTab !== false
        ? (() => {
            const add = toolbarModel(
              registry,
              strings,
              owner,
              "full",
              shell.actions.shareTool(),
            ).add;
            return add.shown ? add : null;
          })()
        : null;
    this.measureKey = `${items.map((item) => `${item.id}:${item.title}:${selectDisplayNumber(state.tree, item.targetId)}`).join("|")}#${addModel ? "add" : ""}`;
    const { visible, overflow } = partitionTabs(items, this.maxVisible);
    const bare = owner?.type === DOCK_TYPE && items.length === 1;
    const activeTabElId = model?.activeItem
      ? `${this.baseId}-tab-${model.activeItem.id}`
      : undefined;
    const moreOpened = this.more.opened();
    const moreEntries: MenuEntry[] = overflow.map((tab) => ({
      kind: "item",
      key: tab.id,
      label: tab.title,
      onSelect: () => this.onActivate(tab),
    }));
    const target = model?.activeTargetNode;
    const innerLayout = (innerSpec: LayoutSpec) =>
      html`<chlorofil-lit-layout
        .shell=${shell}
        .ownerId=${target?.id ?? ""}
        .spec=${innerSpec}
        .docked=${this.docked}
      ></chlorofil-lit-layout>`;

    return html`<div class=${owner?.type === DOCK_TYPE ? TABS_LAYOUT_HOST : tabsCard}>
      ${!bare
        ? html`<div
            role="tablist"
            data-tab-strip=""
            aria-orientation="horizontal"
            class=${tabListStrip}
            @keydown=${(event: KeyboardEvent) => this.onKeyDown(visible, event)}
          >
            ${repeat(
              visible,
              (tab) => tab.id,
              (tab) => this.renderTab(state, tab),
            )}
            ${addModel && owner
              ? html`<span data-tab-add="" class="mb-1 shrink-0">
                  <chlorofil-lit-add-button
                    size="xs"
                    .shell=${shell}
                    .node=${owner}
                    .label=${addModel.label}
                    .types=${addModel.types}
                    .reason=${addModel.reason}
                    .onAdd=${() => {
                      this.pendingAdd = new Set(items.map((item) => item.id));
                    }}
                  ></chlorofil-lit-add-button>
                </span>`
              : nothing}
            ${overflow.length > 0
              ? html`<button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded=${this.more.open ? "true" : "false"}
                    aria-controls=${this.more.open ? this.more.id : nothing}
                    aria-label=${fill(strings.tabsMore, { n: overflow.length })}
                    data-tab-more=${overflow.length}
                    class=${tabMoreButton}
                    @click=${this.more.onClick}
                    @keydown=${this.more.onKeyDown}
                  >
                    +${overflow.length}
                  </button>
                  ${moreOpened
                    ? keyed(
                        this.more.session,
                        popupMenu({
                          id: this.more.id,
                          label: fill(strings.tabsMore, { n: overflow.length }),
                          entries: moreEntries,
                          anchor: moreOpened.opener,
                          initialFocus: moreOpened.focus,
                          opener: moreOpened.opener,
                          resolver: shell.iconResolver,
                          onClose: this.more.close,
                        }),
                      )
                    : nothing}`
              : nothing}
            <div data-tab-measure="" aria-hidden="true" class=${tabMeasureRow}>
              ${repeat(
                items,
                (tab) => tab.id,
                (tab) => {
                  const num = selectDisplayNumber(state.tree, tab.targetId);
                  return html`<span class=${tabItem}>
                    ${iconSpan(typeIconRef(tab.targetNode), 16, "shrink-0", shell.iconResolver)}
                    ${num
                      ? html`<span class=${cn(badge, badgeTone.subtle)}>${num}</span>`
                      : nothing}
                    <span class="min-w-0 truncate">${tab.title}</span>
                    <span class="-mr-1 h-6 w-6 shrink-0"></span>
                  </span>`;
                },
              )}
              <span class=${tabMoreButton}>+${items.length}</span>
            </div>
          </div>`
        : nothing}
      <div
        id=${this.panelId}
        role=${bare ? nothing : "tabpanel"}
        aria-labelledby=${bare || !activeTabElId ? nothing : activeTabElId}
        tabindex=${bare ? nothing : "0"}
        data-tab-panel=${model?.activeTargetId ?? ""}
        class=${tabPanel}
      >
        ${target
          ? keyed(
              target.id,
              html`<chlorofil-lit-view
                .shell=${shell}
                .node=${target}
                size=${isLeafType(target.type) ? "thumbnail" : "full"}
                .layout=${innerLayout}
              ></chlorofil-lit-view>`,
            )
          : html`<div class="py-8 text-center text-sm text-muted-foreground">
              ${strings.containerEmpty}
            </div>`}
      </div>
    </div>`;
  }
}
