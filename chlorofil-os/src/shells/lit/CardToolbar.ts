/**
 * A card's toolbar (spec 05-shell §4.1, 10-shell-conformance §3.9 "Card toolbar"),
 * `<chlorofil-lit-card-toolbar>`, as the Solid shell's `CardToolbar`, `AddButton`,
 * `CardMenuButton` and toolbar.ts `useToolbar`, `useAddButton`, `useShareButton`. Thumbnail:
 * [Add] | [type entry] [⋮] | [Open], `xs` buttons, shown on demand (decision 181); full (the
 * stage): [Add] | [type entries ≤ 3] [Share] [⋮] | [Zoom out]; dock: no Zoom out (spec 05-shell
 * §1.4). A button the card cannot use now is disabled with its tool's reason (decision 67a); one
 * it can never use is left out with its divider (67b, 67c; decision 95), by shell-common's
 * `toolbarModel`, re-read on every workspace, tool list and card type change. Plus (§4.2), named
 * by the default child type: with at most one entry the card accepts now it adds it (or does
 * nothing) without a menu; with more it is a menu button listing them, then "New from template ▸
 * <title>", and carries the menu button's ARIA only then. Share copies the link (or opens the
 * Share dialog) and reads "Link copied" for 2s after a copy. `⋮` "Card actions" opens the card
 * menu under it (`data-card-menu-button`), Up on its last item; `aria-expanded` follows the card
 * menu's controller.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import {
  type CardNode,
  type CardTypeDef,
  type JsonObject,
  selectSummary,
  type WorkspaceState,
} from "@/core";
import { ControllerState, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { cardToolbar } from "@/shell-common/classes";
import { addEntries, templateChoices, toolbarModel } from "@/shell-common/controls";
import type { CardMenuRequest } from "@/shell-common/menuController";
import type { MenuEntry } from "@/shell-common/menuEntries";
import { toolbarEntries } from "@/shell-common/typeEntries";
import { iconButton } from "./controls";
import { ShellElement } from "./element";
import { MenuButton, popupMenu } from "./menu";
import { CardTypesRevision, toolsListen } from "./reactive";
import type { LitShell } from "./shell";
import { CARD_MENU_ID } from "./toolbar";

export class LitCardToolbar extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    node: { attribute: false },
    size: {},
    copied: { state: true },
  };

  declare shell: LitShell;
  declare node: CardNode;
  declare size: "thumbnail" | "full" | "dock";
  declare copied: boolean;
  private state: WorkspaceController<WorkspaceState> | undefined;
  private shareOpens: ControllerState<{ readonly shareOpens: boolean }, boolean> | undefined;
  private menuRequest:
    | ControllerState<
        { readonly request: CardMenuRequest<HTMLElement> | null },
        CardMenuRequest<HTMLElement> | null
      >
    | undefined;
  private readonly add = new MenuButton(this, () => {
    const choices = this.addEntries();
    if (choices.length > 1) return false;
    const only = choices[0];
    if (only?.kind === "item") only.onSelect();
    return true;
  });
  private addTypes: readonly CardTypeDef[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    super();
    this.size = "thumbnail";
    this.copied = false;
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    if (!this.state) {
      const shell = this.shell;
      this.state = new WorkspaceController(this, shell.context.store, (now) => now);
      this.shareOpens = new ControllerState(this, shell.actions, (now) => now.shareOpens);
      this.menuRequest = new ControllerState(this, shell.cardMenu, (now) => now.request);
      toolsListen(this, shell.context.registry);
    }
    super.connectedCallback();
    if (!this.classList.contains("bg-inherit")) this.classList.add("bg-inherit");
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.timer);
    this.copied = false;
  }

  /** Plus's entries now (spec 05-shell §4.2), each adding through the card actions. */
  private addEntries(): MenuEntry[] {
    const { registry, store, config } = this.shell.context;
    const node = this.node;
    return addEntries(registry, config.strings, node, this.addTypes, store.getState().tree).map(
      (entry) => ({
        kind: "item",
        key: entry.type,
        label: entry.label,
        icon: entry.icon,
        onSelect: () => {
          this.shell.actions.add(node.id, entry);
        },
      }),
    );
  }

  private readonly share = () => {
    void this.shell.actions.shareButton(this.node.id).then((ok) => {
      if (!ok) return;
      this.copied = true;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.copied = false;
      }, 2000);
    });
  };

  private plus(
    label: string,
    reason: string | null,
    size: "xs" | "sm",
    tree: CardNode,
  ): TemplateResult {
    const shell = this.shell;
    const button = this.add;
    const many =
      this.addTypes.length + templateChoices(shell.context.registry, this.node, tree).length > 1;
    const opened = button.opened();
    return html`${iconButton({
      icon: "plus",
      label,
      size,
      reason,
      resolver: shell.iconResolver,
      attrs: many ? button.aria() : undefined,
      onPress: (event) => {
        button.onClick(event);
      },
      onKeyDown: (event) => {
        if (many && !reason) button.onKeyDown(event);
      },
    })}
    ${opened
      ? keyed(
          button.session,
          popupMenu({
            id: button.id,
            label,
            entries: this.addEntries(),
            anchor: opened.opener,
            initialFocus: opened.focus,
            opener: opened.opener,
            resolver: shell.iconResolver,
            onClose: button.close,
          }),
        )
      : nothing}`;
  }

  private menuButton(size: "xs" | "sm"): TemplateResult {
    const { actions } = this.shell;
    const id = this.node.id;
    const request = this.menuRequest?.value;
    const expanded = request?.cardId === id && request.trigger === "button";
    const reason = actions.reason("ui.cardMenu.open", { cardId: id });
    const open = (event: Event, focusLast = false) => {
      if (!(event.currentTarget instanceof HTMLElement)) return;
      actions.openMenu({
        cardId: id,
        opener: event.currentTarget,
        trigger: "button",
        ...(focusLast ? { focusLast } : {}),
      });
    };
    return iconButton({
      icon: "ellipsis-vertical",
      label: this.shell.context.config.strings.cardActions,
      size,
      reason,
      resolver: this.shell.iconResolver,
      attrs: {
        "aria-haspopup": "menu",
        "aria-expanded": expanded ? "true" : "false",
        "aria-controls": expanded ? CARD_MENU_ID : undefined,
        "data-card-menu-button": id,
      },
      onPress: (event) => {
        event.stopPropagation();
        open(event);
      },
      onKeyDown: (event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        event.stopPropagation();
        if (!reason) open(event, event.key === "ArrowUp");
      },
    });
  }

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    if (!state) return nothing;
    const shell = this.shell;
    const { actions, context } = shell;
    const { registry, config } = context;
    const { strings } = config;
    const node = this.node;
    const size = this.size;
    const compact = size === "thumbnail";
    const buttonSize = compact ? "xs" : "sm";
    void this.shareOpens?.value;
    const model = toolbarModel(registry, strings, node, size, actions.shareTool());
    this.addTypes = model.add.types;
    const typed = toolbarEntries(
      registry,
      strings,
      state.tree,
      node,
      selectSummary(state.tree, node.id),
      compact ? "thumbnail" : "full",
    ).shown;
    const divider = html`<span
      aria-hidden="true"
      class=${cn("h-4 w-px bg-border", compact ? "mx-0.5" : "mx-1")}
    ></span>`;
    const stopped = (run: () => void) => (event: MouseEvent) => {
      event.stopPropagation();
      run();
    };
    const runEntry = (tool: string, args: JsonObject) => void registry.callTool(tool, args, "ui");
    return html`<div role="group" aria-label=${strings.cardToolbar} class=${cardToolbar(compact)}>
      ${model.add.shown
        ? html`${this.plus(model.add.label, model.add.reason, buttonSize, state.tree)}${divider}`
        : nothing}
      ${typed.length > 0
        ? html`${repeat(
            typed,
            (entry) => entry.key,
            (entry) =>
              iconButton({
                icon: entry.icon,
                label: entry.label,
                size: buttonSize,
                reason: entry.disabledReason,
                resolver: shell.iconResolver,
                attrs: { "data-type-entry": entry.tool },
                onPress: stopped(() => {
                  runEntry(entry.tool, entry.args);
                }),
              }),
          )}${divider}`
        : nothing}
      ${model.share.shown
        ? iconButton({
            icon: this.copied ? "check" : "share-2",
            label: this.copied ? strings.linkCopied : strings.share,
            size: buttonSize,
            reason: model.share.reason,
            resolver: shell.iconResolver,
            onPress: stopped(this.share),
          })
        : nothing}
      ${this.menuButton(buttonSize)}
      ${model.last.shown
        ? html`${divider}${compact
            ? iconButton({
                icon: "maximize-2",
                label: strings.open,
                size: buttonSize,
                reason: model.last.reason,
                resolver: shell.iconResolver,
                onPress: stopped(() => {
                  actions.open(node.id);
                }),
              })
            : iconButton({
                icon: "minimize-2",
                label: strings.zoomOut,
                size: buttonSize,
                reason: model.last.reason,
                resolver: shell.iconResolver,
                onPress: stopped(() => {
                  actions.zoomOut();
                }),
              })}`
        : nothing}
    </div>`;
  }
}
