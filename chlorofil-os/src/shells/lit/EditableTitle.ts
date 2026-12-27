/**
 * A card title that can be renamed in place (spec 05-shell §4.3), `<chlorofil-lit-title>`, as the
 * Solid shell's `EditableText` with toolbar.ts `useTitleBinding` and `useCapabilities`: editable
 * while the card's capabilities (its type's, less what read-only takes away) allow a rename, a
 * button showing the title ("Click to rename" its tooltip) that turns into an input on a click or
 * `ui.card.beginRename` (the element is bound as that tool's target of its card while connected).
 * Enter or blur commits the trimmed draft (`workspace.card.rename`; blur in a microtask, a
 * re-render inside a store listener that removes the input blurs it); a whitespace-only draft
 * reverts (DS §2.2); until something is typed the input follows the title, a typed draft stays when
 * it changes; the draft is capped at the title's maximum. Enter and Escape are consumed (the
 * shell must not also zoom out, spec 05-shell §2.4). The input takes focus once rendered (the shell
 * flush); after Enter or Escape focus returns where the edit started: there inside the title's own
 * card, or a visible control outside every card (a docked panel's row) other than the stage
 * heading; else to the title (decision 242). Not editable: plain text.
 */
import { html, type PropertyDeclarations, type TemplateResult, nothing } from "lit";
import { live } from "lit/directives/live.js";
import {
  capTitleDraft,
  type CardNode,
  effectiveCapabilities,
  MAX_TITLE_LENGTH,
  selectNode,
  selectReadOnly,
} from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { activeFocusTarget, type FocusTarget } from "@/lib/dom";
import { STAGE_HEADING_ID } from "@/shell-common/stageHeading";
import { flushShell, ShellElement, text } from "./element";
import type { LitShell } from "./shell";

const CARD = "[data-chlorofil-card]";
const BASE = "block w-full truncate text-left text-sm";

/** Where focus goes back after a rename that started on `from` (see the file header). */
function returnTarget(from: FocusTarget | null, title: HTMLElement | null): FocusTarget | null {
  if (!from) return null;
  if (title?.closest(CARD)?.contains(from)) return from;
  const outside = !from.closest(CARD) && from.id !== STAGE_HEADING_ID;
  return outside && from.checkVisibility() ? from : null;
}

export class LitEditableTitle extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    node: { attribute: false },
    textClass: { attribute: false },
    textId: { attribute: false },
    editing: { state: true },
    draft: { state: true },
  };

  declare shell: LitShell;
  declare node: CardNode;
  declare textClass: string | undefined;
  declare textId: string | undefined;
  declare editing: boolean;
  declare draft: string | null;
  private editable: WorkspaceController<boolean> | undefined;
  private boundId: string | undefined;
  private unbind: (() => void) | undefined;
  private returnTo: FocusTarget | null = null;
  private restore = false;
  private focusInput = false;

  constructor() {
    super();
    this.editing = false;
    this.draft = null;
  }

  override connectedCallback(): void {
    this.editable ??= new WorkspaceController(this, this.shell.context.store, (state) => {
      const id = this.node.id;
      const node = selectNode(state.tree, id) ?? this.node;
      return effectiveCapabilities(node, selectReadOnly(state, id)).canRename;
    });
    super.connectedCallback();
    this.bind();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.unbind?.();
    this.unbind = undefined;
    this.boundId = undefined;
  }

  private bind(): void {
    const id = this.node.id;
    if (this.unbind && this.boundId === id) return;
    this.unbind?.();
    this.boundId = id;
    this.unbind = this.shell.actions.bindTitle(id, () => ({
      startEditing: () => {
        if (!this.editable?.value) return false;
        this.begin(returnTarget(activeFocusTarget(), this.display()));
        return true;
      },
    }));
  }

  protected override willUpdate(): void {
    if (this.isConnected) this.bind();
  }

  protected override updated(): void {
    if (!this.focusInput || !this.editing) return;
    this.focusInput = false;
    const input = this.querySelector<HTMLInputElement>(":scope > input");
    input?.focus();
    input?.select();
  }

  private display(): HTMLElement | null {
    return this.querySelector<HTMLElement>(":scope > button");
  }

  private begin(from: FocusTarget | null): void {
    this.returnTo = from;
    this.draft = null;
    this.editing = true;
    this.focusInput = true;
  }

  private end(): void {
    this.editing = false;
    if (!this.restore) return;
    this.restore = false;
    const target = this.returnTo;
    this.returnTo = null;
    void flushShell().then(() => {
      (target?.isConnected ? target : this.display())?.focus();
    });
  }

  private commit(): void {
    if (!this.editing) return;
    const next = (this.draft ?? this.node.title).trim();
    this.draft = null;
    this.end();
    if (next) this.shell.actions.rename(this.node.id, next);
  }

  private readonly onBlur = () => {
    queueMicrotask(() => {
      this.commit();
    });
  };

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
    event.preventDefault();
    event.stopPropagation();
    this.restore = true;
    if (event.key === "Enter") this.commit();
    else {
      this.draft = null;
      this.end();
    }
  };

  private readonly onInput = (event: Event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    const next = capTitleDraft(event.target.value, MAX_TITLE_LENGTH);
    this.draft = next;
    if (event.target.value !== next) event.target.value = next;
  };

  protected override render(): TemplateResult | typeof nothing {
    if (!this.editable) return nothing;
    const { strings } = this.shell.context.config;
    const id = this.textId ?? nothing;
    if (!this.editable.value) {
      return html`<span id=${id} class=${cn(BASE, "text-foreground", this.textClass)}
        >${this.node.title}</span
      >`;
    }
    if (this.editing) {
      return html`<input
        id=${id}
        aria-label=${strings.titleLabel}
        .value=${live(this.draft ?? this.node.title)}
        class=${cn(BASE, "bg-transparent text-foreground outline-none", this.textClass)}
        @input=${this.onInput}
        @blur=${this.onBlur}
        @keydown=${this.onKeyDown}
      />`;
    }
    return html`<button
      id=${id}
      type="button"
      title=${strings.clickToRename}
      ${text(this.node.title)}
      class=${cn(BASE, "text-foreground transition-colors hover:text-primary", this.textClass)}
      @click=${(event: MouseEvent) => {
        event.stopPropagation();
        this.begin(null);
      }}
    ></button>`;
  }
}
