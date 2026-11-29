/**
 * The navigation panel (spec 05-shell §2.3, 10-shell-conformance §3.4),
 * `<chlorofil-lit-nav-panel>`, as the Solid shell's `NavPanel`, `NavContent`, `NavSection` and
 * panel.ts `usePanelFrame`, `usePanelResize`, in both layouts: `#chlorofil-nav-panel`, kept while
 * hidden as the toggles' `aria-controls` target, docked (in the flow) at ≥ 1024px, a card left of
 * the stage card in `cards`, otherwise a non-modal overlay from the left edge (below 640px a sheet
 * over a scrim whose tap closes it and is swallowed). Its contents are rendered only while it shows
 * (open or peeking): a `<nav>` named `workspaceNav` with the workspace header (the root's title
 * opening the workspace menu), Hide ("Keep panel open" during a peek), "Jump to…"
 * (`ui.switcher.open`), then the Pinned and Recent sections (hidden while empty) and Cards, each a
 * collapsible section (an `<h2>` disclosure button setting `ui.panel.setSection`; collapsed, an
 * empty hidden tree keeps the id) over its tree (`<chlorofil-lit-nav-tree>`). Choosing a row is the
 * panel controller's `activate`, a zoom through the stage controller's `navigate`. It is as wide as
 * the controller's width, resized by the `separator` on its right edge (decision 206,
 * shell-common's `attachResizeHandle`). The panel controller's page events: a press outside a
 * floating panel, focus entering and leaving, the hover peek, the exit copy of a hiding overlay
 * (taken with the change, before the hidden render), and `settle` with the focus moves of §2.3
 * "Focus" after each new view has rendered (the shell flush).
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
import { createHoverPeek } from "@/core/browser/panel";
import { ControllerState, ControllerWatch, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { activeFocusTarget, modKeyHint, modKeyShortcut, nothingFocused } from "@/lib/dom";
import {
  focusRing,
  navPanelFrame,
  navSectionHeading,
  PANEL_WIDTH_VAR,
  panelResizeHandle,
  scrollArea,
} from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import { captureExit } from "@/shell-common/overlays";
import type { PanelFocus, PanelSnapshot } from "@/shell-common/panelController";
import { attachResizeHandle } from "@/shell-common/resizeHandle";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { jumpLabel } from "@/shell-common/strings";
import { NAV_PANEL_ID, NAV_TREE_IDS, PANEL_TOGGLE_ATTR, PEEK_BLOCKERS } from "@/shell-common/tree";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { iconButton, iconSpan } from "./controls";
import { attrs, flushShell, ShellElement, styleText } from "./element";
import { Attachments, CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";

/** What can be pressed without closing a floating panel besides the panel itself. */
const NOT_OUTSIDE = `[${PANEL_TOGGLE_ATTR}], [aria-modal="true"], [data-panel-scrim]`;

const JUMP_CLASS = cn(
  "flex w-full items-center gap-2 rounded-sm border border-border bg-background px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-input hover:text-foreground",
  focusRing,
);

/** The target is inside the panel `container` or a menu it opened. */
function insidePanel(container: HTMLElement | null, target: Element): boolean {
  return !!container?.contains(target) || !!target.closest("[data-menu-popup]");
}

/** Focus left the panel `event.currentTarget` (not for a move between its own elements). */
function focusLeft(event: FocusEvent): boolean {
  const frame = event.currentTarget;
  const next = event.relatedTarget;
  return !(frame instanceof Node && next instanceof Node && frame.contains(next));
}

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
  private stopPeek: (() => void) | undefined;
  private settledView: PanelView | undefined;
  private connectedOnce = false;

  constructor() {
    super();
    this.belowTopBar = false;
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    if (!this.snapshot) {
      const { panel, context } = this.shell;
      const { store } = context;
      this.snapshot = new ControllerState(this, panel);
      new ControllerWatch(
        this,
        panel,
        (now) => now.view.visible,
        (visible, shown) => {
          const frame = this.container();
          if (shown && !visible && frame?.dataset["panelMode"] === "overlay") {
            captureExit(frame, false)?.();
          }
        },
      );
      this.tree = new WorkspaceController(this, store, (state) => state.tree);
      this.expandedRows = new WorkspaceController(this, store, (state) => state.ui.expandedRows);
      this.pinned = new WorkspaceController(this, store, selectPinnedRows);
      this.recent = new WorkspaceController(this, store, selectRecentRows);
      this.collapsed = new WorkspaceController(this, store, (state) => state.ui.collapsedSections);
    }
    super.connectedCallback();
    if (this.stopPeek) return;
    const { panel } = this.shell;
    document.addEventListener("pointerdown", this.onPointerDown, true);
    this.stopPeek = createHoverPeek(panel.state, {
      isInside: (target) => insidePanel(this.container(), target),
      hasFocus: panel.hasFocus,
      blocked: () => !!document.querySelector(PEEK_BLOCKERS),
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("pointerdown", this.onPointerDown, true);
    this.stopPeek?.();
    this.stopPeek = undefined;
  }

  private container(): HTMLElement | null {
    return this.querySelector<HTMLElement>(`:scope > #${NAV_PANEL_ID}`);
  }

  private readonly onPointerDown = (event: PointerEvent) => {
    const { panel } = this.shell;
    if (!panel.state.get().floating) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (insidePanel(this.container(), target) || target.closest(NOT_OUTSIDE)) return;
    panel.pressOutside();
  };

  /**
   * The focus moves of spec 05-shell §2.3 "Focus" (a card menu whose opener left closes with it).
   */
  private focusMoves(): PanelFocus {
    const shell = this.shell;
    return {
      capture: activeFocusTarget,
      intoPanel: () => {
        const frame = this.container();
        const cards = `#${NAV_TREE_IDS.cards}`;
        const target =
          frame?.querySelector<HTMLElement>(`${cards} [aria-current="page"]`) ??
          frame?.querySelector<HTMLElement>(`${cards} [tabindex="0"]`) ??
          frame?.querySelector<HTMLElement>(`${cards}-heading`);
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: "nearest" });
      },
      toStage: (nextFrame) => {
        if (nextFrame) requestAnimationFrame(() => focusStageHeading());
        else focusStageHeading();
      },
      restore: (captured) => {
        if (!(captured instanceof HTMLElement || captured instanceof SVGElement)) return false;
        if (!captured.isConnected || captured === document.body) return false;
        captured.focus();
        return true;
      },
      lost: nothingFocused,
      closeOrphanMenu: () => {
        const menu = shell.cardMenu.snapshot().request;
        if (!menu || menu.opener.isConnected) return false;
        shell.cardMenu.close();
        return true;
      },
    };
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
      panel.settle(this.focusMoves());
    });
  }

  private readonly onFocusOut = (event: FocusEvent) => {
    if (focusLeft(event)) this.shell.panel.focusOut();
  };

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
          aria-label=${jumpLabel(strings)}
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
        ${recent.length > 0
          ? this.section("recent", strings.recentSection, recent, collapsed)
          : nothing}
        ${this.section("cards", strings.cardsSection, cards, collapsed)}
      </div>
    </nav>`;
  }

  private resizeRef() {
    const { panel } = this.shell;
    return this.handles.ref("width", (el) =>
      attachResizeHandle(el, {
        range: PANEL_WIDTH,
        edge: "right",
        width: () => panel.snapshot().width,
        draft: panel.draftWidth,
        commit: panel.commitWidth,
      }),
    );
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
        @focusout=${this.onFocusOut}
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
