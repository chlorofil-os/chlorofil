/**
 * The navigation panel (spec 05-shell §2.3): docked in the flow, or a non-modal overlay from the
 * left edge. Its frame stays while hidden as the toggles' `aria-controls` target; its contents (the
 * workspace header, "Jump to…", then Pinned and Recent, hidden while empty, and Cards) are rendered
 * only while it shows.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { ref } from "lit/directives/ref.js";
import {
  type CardId,
  PANEL_WIDTH,
  type PanelSection,
  type PanelView,
  selectPinnedRows,
  selectRecentRows,
  selectVisibleTreeRows,
  type TreeRow,
} from "@/core";
import { ControllerState, ControllerWatch, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { modKeyHint, modKeyShortcut } from "@/lib/dom";
import {
  focusRing,
  navPanelFrame,
  navSectionHeading,
  PANEL_WIDTH_VAR,
  panelResizeHandle,
  scrollArea,
} from "@/shell-common/classes";
import { callUi, type Stop } from "@/shell-common/controller";
import type { PanelSnapshot } from "@/shell-common/panelController";
import {
  attachPanelResize,
  panelFocusOut,
  type PanelPage,
  panelPage,
} from "@/shell-common/panelPage";
import { NAV_PANEL_ID, NAV_TREE_IDS } from "@/shell-common/tree";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { iconButton, iconSpan } from "./controls";
import { styleText } from "@/shell-common/styleText";
import { attrs, flushShell, ShellElement } from "./element";
import { Attachments, CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";

const JUMP_CLASS = cn(
  "flex w-full items-center gap-2 rounded-sm border border-border bg-background px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-input hover:text-foreground",
  focusRing,
);

export class LitNavPanel extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    belowTopBar: { type: Boolean },
  };

  declare shell: LitShell;
  declare belowTopBar: boolean;
  private snapshot: ControllerState<PanelSnapshot> | undefined;
  private tree: WorkspaceController<unknown> | undefined;
  private expandedRows: WorkspaceController<unknown> | undefined;
  private pinned: WorkspaceController<readonly TreeRow[]> | undefined;
  private recent: WorkspaceController<readonly TreeRow[]> | undefined;
  private collapsed: WorkspaceController<readonly PanelSection[] | undefined> | undefined;
  private readonly handles = new Attachments();
  private page: PanelPage | undefined;
  private stopPage: Stop | undefined;
  private settledView: PanelView | undefined;
  private connectedOnce = false;

  constructor() {
    super();
    this.belowTopBar = false;
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    this.page ??= panelPage(this.shell, () =>
      this.querySelector<HTMLElement>(`:scope > #${NAV_PANEL_ID}`),
    );
    if (!this.snapshot) {
      const { panel, context } = this.shell;
      const { store } = context;
      this.snapshot = new ControllerState(this, panel);
      new ControllerWatch(this, panel, (now) => now.view.visible, this.page.hiding);
      this.tree = new WorkspaceController(this, store, (state) => state.tree);
      this.expandedRows = new WorkspaceController(this, store, (state) => state.ui.expandedRows);
      this.pinned = new WorkspaceController(this, store, selectPinnedRows);
      this.recent = new WorkspaceController(this, store, selectRecentRows);
      this.collapsed = new WorkspaceController(this, store, (state) => state.ui.collapsedSections);
    }
    super.connectedCallback();
    this.stopPage ??= this.page.listen();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopPage?.();
    this.stopPage = undefined;
  }

  protected override updated(): void {
    const view = this.snapshot?.value.view;
    if (!view || view === this.settledView) return;
    const first = this.settledView === undefined && !this.connectedOnce;
    this.connectedOnce = true;
    this.settledView = view;
    const { panel } = this.shell;
    if (first) {
      panel.settle();
      return;
    }
    void flushShell().then(() => {
      panel.settle(this.page?.focus);
    });
  }

  private readonly onScrim = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    this.shell.panel.toggle(false);
  };

  private readonly activate = (id: CardId) => {
    const { panel, stage } = this.shell;
    panel.activate(id, (to) => stage.navigate(to));
  };

  private section(
    section: PanelSection,
    title: string,
    rows: readonly TreeRow[],
    collapsedNow: readonly PanelSection[] | undefined,
  ): TemplateResult {
    const shell = this.shell;
    const treeId = NAV_TREE_IDS[section];
    const collapsed = collapsedNow?.includes(section) ?? false;
    const toggle = () =>
      void callUi(shell.context, "ui.panel.setSection", { section, collapsed: !collapsed });
    const chevron = iconSpan(
      { name: "chevron-down" },
      12,
      cn("shrink-0 transition-transform", collapsed && "-rotate-90"),
      shell.iconResolver,
    );
    // prettier-ignore
    const button = html`<button
          id=${`${treeId}-heading`}
          type="button"
          aria-expanded=${collapsed ? "false" : "true"}
          aria-controls=${treeId}
          class=${cn(navSectionHeading, focusRing)}
          @click=${toggle}
        >${chevron}${title}</button>`;
    return html`<section aria-labelledby=${`${treeId}-label`} class="mt-2 first:mt-0">
      <h2 id=${`${treeId}-label`}>${button}</h2>
      ${collapsed
        ? html`<div id=${treeId} role="tree" aria-label=${title} hidden></div>`
        : html`<chlorofil-lit-nav-tree
            .shell=${shell}
            section=${section}
            label=${title}
            .rows=${rows}
            .activate=${this.activate}
          ></chlorofil-lit-nav-tree>`}
    </section>`;
  }

  private content(view: PanelView): TemplateResult {
    const shell = this.shell;
    const { context, panel } = shell;
    const { strings } = context.config;
    const state = context.store.getState();
    const cards = selectVisibleTreeRows(state.tree, state.ui.expandedRows);
    const pinned = this.pinned?.value ?? [];
    const recent = this.recent?.value ?? [];
    const collapsed = this.collapsed?.value;
    const jump = () => void callUi(context, "ui.switcher.open");
    return html`<nav aria-label=${strings.workspaceNav} class="flex min-h-0 flex-1 flex-col">
      <div class="flex shrink-0 items-center gap-1 px-2 pt-2">
        <chlorofil-lit-workspace-menu .shell=${shell} header></chlorofil-lit-workspace-menu>
        ${view.peek
          ? iconButton({
              icon: "panel-left-open",
              label: strings.keepPanelOpen,
              resolver: shell.iconResolver,
              onPress: () => {
                panel.toggle(true);
              },
            })
          : iconButton({
              icon: "panel-left-close",
              label: strings.hidePanel,
              resolver: shell.iconResolver,
              onPress: () => {
                panel.toggle(false);
              },
            })}
      </div>
      <div class="shrink-0 px-2 py-2">
        <button
          type="button"
          aria-keyshortcuts=${modKeyShortcut("K")}
          class=${JUMP_CLASS}
          @click=${jump}
        >
          ${iconSpan({ name: "search" }, 14, "shrink-0", shell.iconResolver)}
          <span class="min-w-0 flex-1 truncate text-left">${strings.jumpShort}</span>
          <kbd aria-hidden="true" class="shrink-0 font-sans text-xs">${modKeyHint("K")}</kbd>
        </button>
      </div>
      <div class=${cn("min-h-0 flex-1 overflow-y-auto mr-2 px-1 pb-2", scrollArea)}>
        ${pinned.length > 0
          ? this.section("pinned", strings.pinnedSection, pinned, collapsed)
          : nothing}
        ${recent.length > 0 && context.config.chrome.recent
          ? this.section("recent", strings.recentSection, recent, collapsed)
          : nothing}
        ${this.section("cards", strings.cardsSection, cards, collapsed)}
      </div>
    </nav>`;
  }

  private resizeRef() {
    const { panel } = this.shell;
    return this.handles.ref("width", (el) => attachPanelResize(panel, el));
  }

  protected override render(): TemplateResult | typeof nothing {
    const snapshot = this.snapshot?.value;
    if (!snapshot) return nothing;
    void this.tree?.value;
    void this.expandedRows?.value;
    const { panel } = this.shell;
    const { strings } = this.shell.context.config;
    const view = snapshot.view;
    const docked = view.mode === "docked" && view.open;
    const frameAttrs: Record<string, string> = {
      [ZOOM_SWAP_ATTR]: "panel",
      "data-panel-mode": docked ? "docked" : "overlay",
      ...(view.peek ? { "data-peek": "" } : {}),
    };
    return html`${view.floating && !view.peek
        ? html`<div
            aria-hidden="true"
            data-panel-scrim=""
            class="fixed inset-0 z-40 bg-black/50 sm:hidden"
            @click=${this.onScrim}
          ></div>`
        : nothing}
      <div
        id=${NAV_PANEL_ID}
        ${attrs(frameAttrs)}
        ?hidden=${!view.visible}
        class=${navPanelFrame(view.visible, docked, this.belowTopBar)}
        style=${styleText({ [PANEL_WIDTH_VAR]: `${String(snapshot.width)}px` })}
        @focusin=${() => {
          panel.focusIn();
        }}
        @focusout=${(event: FocusEvent) => {
          panelFocusOut(panel, event);
        }}
      >
        ${view.visible
          ? html`${this.content(view)}
              <div
                ${ref(this.resizeRef())}
                role="separator"
                aria-orientation="vertical"
                aria-label=${strings.resizePanel}
                aria-valuenow=${snapshot.width}
                aria-valuemin=${PANEL_WIDTH.min}
                aria-valuemax=${PANEL_WIDTH.max}
                tabindex="0"
                data-panel-resize=""
                class=${panelResizeHandle}
              ></div>`
          : nothing}
      </div>`;
  }
}
