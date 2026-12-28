/**
 * The Lit shell on a booted workspace (spec 05-shell §1.2, 10-shell-conformance §3.1–3.2),
 * `<chlorofil-lit-frame>`, as the Solid shell's `Workspace`: the workspace root
 * (`data-chlorofil-workspace`, `data-shell-layout`, the drag opacities of `chrome`), where the
 * outbound events are dispatched and the inbound ones handled; the navigation panel and the stage
 * in the layout's frame (`cards`: the panel a card left of the stage, the toggle and the
 * breadcrumb leading the stage title bar, `[⋯]` ending it; `classic`: the top bar, then the panel
 * beside the stage row, overlaying below the top bar); the inbox bell before `[⋯]` and the banners
 * under the stage title bar in `cards`; the dock (`<chlorofil-lit-dock>`, spec 05-shell §1.4)
 * beside the stage at ≥ 1024px, else over the stage card's body; the open card menu (afresh per
 * request, `keyed`), the quick switcher, the reorder line (drag.ts), the dialogs
 * (`<chlorofil-lit-dialogs>`), the empty tenant dialog (`<chlorofil-lit-empty-tenant>`,
 * decision 319) and the live region of the announcements (§6.1) and the toast stack
 * (`<chlorofil-lit-toasts>`, §5.1). The shell model (shell.ts) is made once per boot; its
 * controllers start after the first update (the Lit binding's `ControllerStart`), the shell tools
 * again on `capsVersion`, and the body renders once those are registered; then the rest starts on
 * the rendered root. A layout switch is taken a microtask late, so the controllers process the
 * layout change before the new frame renders; one that leaves nothing focused (its `[⋯]` went with
 * the old layout) focuses the new layout's `[⋯]` once it has rendered (the shell flush).
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { keyed } from "lit/directives/keyed.js";
import {
  selectOversize,
  selectShellLayout,
  selectSyncStatus,
  selectThemeMode,
  type ShellLayout,
  watch as watchStore,
} from "@/core";
import { ControllerState, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { nothingFocused } from "@/lib/dom";
import type { Boot } from "@/shell-common/boot";
import { shellRoot, shellStageRow } from "@/shell-common/classes";
import type { CardMenuRequest } from "@/shell-common/menuController";
import { dragStyleOf } from "@/shell-common/strings";
import { styleText } from "@/shell-common/styleText";
import { flushShell, ShellElement } from "./element";
import { Listen, toolsListen } from "./reactive";
import { createLitShell, type LitShell, type LitShellOptions } from "./shell";
import { topBar } from "./TopBar";
import { WORKSPACE_MENU_BUTTON_ATTR } from "@/shell-common/workspaceMenuEntries";

/** The divider between parts of a title bar. */
const DIVIDER = html`<span aria-hidden="true" class="h-5 w-px shrink-0 bg-border"></span>`;

export class LitWorkspace extends ShellElement {
  static override properties: PropertyDeclarations = {
    shellLayout: { state: true },
  };

  declare shellLayout: ShellLayout;
  boot: Boot | undefined;
  options: LitShellOptions | undefined;
  private shell: LitShell | undefined;
  private announcement: { readonly value: string } | undefined;
  private ready: { readonly value: boolean } | undefined;
  private overlay: { readonly value: boolean } | undefined;
  private menuRequest: { readonly value: CardMenuRequest<HTMLElement> | null } | undefined;
  private shownLayout: ShellLayout | undefined;
  private offLayout: (() => void) | undefined;
  private stopShell: (() => void) | undefined;
  private controllerStops: (() => void)[] = [];
  private stopTools: (() => void) | undefined;
  private offCaps: (() => void) | undefined;
  /**
   * The shell starts once the update that drew its root has completed: its controllers' first
   * notifications then schedule a fresh update, not one inside `updated()` (Lit's
   * change-in-update).
   */
  private starting = false;

  override connectedCallback(): void {
    this.ensureShell();
    super.connectedCallback();
    const shell = this.shell;
    if (!shell || this.offLayout) return;
    const { store, layout } = shell.context;
    this.shellLayout = selectShellLayout(store.getState(), layout);
    this.offLayout = watchStore(
      store,
      (state) => selectShellLayout(state, layout),
      (next) => {
        queueMicrotask(() => {
          this.shellLayout = next;
        });
      },
    );
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.offLayout?.();
    this.offLayout = undefined;
    this.stopShell?.();
    this.stopShell = undefined;
    this.offCaps?.();
    this.offCaps = undefined;
    this.stopTools?.();
    this.stopTools = undefined;
    for (const stop of this.controllerStops) stop();
    this.controllerStops = [];
  }

  /** The shell model and its controllers' bindings, made once for the boot given. */
  private ensureShell(): void {
    if (this.shell || !this.boot || !this.options) return;
    const shell = createLitShell(this.boot, this.options);
    this.shell = shell;
    this.announcement = new ControllerState(this, shell.announcer, (now) => now.text);
    this.ready = new ControllerState(this, shell.shellTools, (now) => now.ready);
    this.menuRequest = new ControllerState(this, shell.cardMenu, (now) => now.request);
    this.overlay = new ControllerState(this, shell.dock, (now) => now.overlay);
    new WorkspaceController(this, shell.context.store, selectThemeMode);
    new WorkspaceController(this, shell.context.store, selectSyncStatus);
    new WorkspaceController(this, shell.context.store, selectOversize);
    toolsListen(this, shell.context.registry);
    new Listen(this, (changed) => shell.holds.subscribe(() => changed()));
  }

  private startControllers(shell: LitShell): void {
    this.controllerStops = [
      shell.panel,
      shell.dock,
      ...(shell.bottomDock ? [shell.bottomDock] : []),
      shell.stage,
      shell.switcher,
      shell.cardMenu,
      shell.actions,
      shell.dialogs,
      shell.inbox,
      shell.toasts,
      shell.announcer,
      shell.drag,
      shell.tileResize,
      shell.keys,
    ].map((controller) => controller.start());
    this.stopTools = shell.shellTools.start();
    this.offCaps = shell.capsVersion.subscribe(() => {
      queueMicrotask(() => {
        if (!this.isConnected) return;
        this.stopTools?.();
        this.stopTools = shell.shellTools.start();
        this.requestUpdate();
      });
    });
  }

  protected override updated(): void {
    const root = this.querySelector<HTMLElement>(":scope > [data-chlorofil-workspace]");
    if (this.shownLayout !== undefined && this.shownLayout !== this.shellLayout) {
      void flushShell().then(() => {
        if (!nothingFocused()) return;
        root?.querySelector<HTMLElement>(`[${WORKSPACE_MENU_BUTTON_ATTR}]`)?.focus();
      });
    }
    this.shownLayout = this.shellLayout;
    const shell = this.shell;
    if (this.stopShell || this.starting || !shell || !root) return;
    this.starting = true;
    void this.updateComplete.then(() => {
      this.starting = false;
      if (this.stopShell || !this.isConnected) return;
      this.startControllers(shell);
      this.stopShell = shell.start(root);
    });
  }

  /** The dock where it goes now: over the stage body (`over`) or beside the stage. */
  private dockOverlay(shell: LitShell, over: boolean): unknown {
    if ((this.overlay?.value ?? false) !== over) return nothing;
    return html`<chlorofil-lit-dock .shell=${shell} ?overlay=${over}></chlorofil-lit-dock>`;
  }

  private bottomDock(shell: LitShell): unknown {
    if (!shell.bottomDock) return nothing;
    return html`<chlorofil-lit-dock
      .shell=${shell}
      .controller=${shell.bottomDock}
    ></chlorofil-lit-dock>`;
  }

  private cards(shell: LitShell): TemplateResult {
    const leading = html`<chlorofil-lit-panel-toggle .shell=${shell}></chlorofil-lit-panel-toggle>
      ${DIVIDER}
      <chlorofil-lit-breadcrumb .shell=${shell}></chlorofil-lit-breadcrumb>
      ${DIVIDER}`;
    const trailing = html`${DIVIDER}
      <chlorofil-lit-inbox-button .shell=${shell}></chlorofil-lit-inbox-button>
      <chlorofil-lit-workspace-menu .shell=${shell}></chlorofil-lit-workspace-menu>`;
    return html`<div class=${shell.bottomDock ? "flex min-h-0 flex-1 flex-col gap-2" : "contents"}>
      <div class=${shellStageRow.cards}>
        <chlorofil-lit-nav-panel .shell=${shell}></chlorofil-lit-nav-panel>
        <chlorofil-lit-stage
          .shell=${shell}
          .leading=${leading}
          .trailing=${trailing}
          .banner=${true}
          .overlay=${this.dockOverlay(shell, true)}
        ></chlorofil-lit-stage>
        ${this.dockOverlay(shell, false)}
      </div>
      ${this.bottomDock(shell)}
    </div>`;
  }

  private classic(shell: LitShell): TemplateResult {
    return html`${topBar(shell)}
      <div class="flex min-h-0 flex-1">
        <chlorofil-lit-nav-panel .shell=${shell} belowTopBar></chlorofil-lit-nav-panel>
        <div class=${cn(shellStageRow.classic, shell.bottomDock && "min-h-0 flex-col")}>
          <div class=${shell.bottomDock ? "flex min-h-0 flex-1 gap-2" : "contents"}>
            <chlorofil-lit-stage
              .shell=${shell}
              .overlay=${this.dockOverlay(shell, true)}
            ></chlorofil-lit-stage>
            ${this.dockOverlay(shell, false)}
          </div>
          ${this.bottomDock(shell)}
        </div>
      </div>`;
  }

  private body(shell: LitShell, layout: ShellLayout): TemplateResult {
    const request = this.menuRequest?.value ?? null;
    return html`${layout === "cards" ? this.cards(shell) : this.classic(shell)}
      ${request
        ? keyed(
            request,
            html`<chlorofil-lit-card-menu
              .shell=${shell}
              .request=${request}
            ></chlorofil-lit-card-menu>`,
          )
        : nothing} <chlorofil-lit-switcher .shell=${shell}></chlorofil-lit-switcher>
      <chlorofil-lit-reorder-line .shell=${shell}></chlorofil-lit-reorder-line>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const shell = this.shell;
    if (!shell || !this.options) return nothing;
    const layout = this.shellLayout;
    const body = this.ready?.value ? this.body(shell, layout) : nothing;
    return html`<div
      data-chlorofil-workspace=""
      data-shell-layout=${layout}
      class=${shellRoot[layout]}
      style=${styleText(dragStyleOf(this.options.chrome))}
    >
      ${body}
      <chlorofil-lit-dialogs .shell=${shell}></chlorofil-lit-dialogs>
      <chlorofil-lit-empty-tenant .shell=${shell}></chlorofil-lit-empty-tenant>
      <div aria-live="polite" class="sr-only">${this.announcement?.value ?? ""}</div>
      <chlorofil-lit-toasts .shell=${shell}></chlorofil-lit-toasts>
    </div>`;
  }
}
