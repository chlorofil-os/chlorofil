/**
 * A reference token's inline tile (spec 03-views §1.6, decision 168), what `ctx.renderTile`
 * renders in the Lit shell, `<chlorofil-lit-inline-tile>`, as the Solid shell's `InlineTile` and
 * inlineTile.ts: the target's resolution (`resolveRef`) read live from the store, its type icon and
 * live title (shell-common `inlineTileText`) in a shell frame (`data-chlorofil-card`), a button
 * that focuses it (`workspace.nav.focus`, so a leaf reveals in its parent); a target in a bin, gone
 * or without a grant shows that state instead, not a button.
 */
import { html, type PropertyDeclarations, type TemplateResult } from "lit";
import { type CardId, resolveRef, selectNode, type WorkspaceState } from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { inlineTile, inlineTileState } from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import { inlineTileText } from "@/shell-common/inlineTile";
import { icon, ShellElement } from "./element";
import type { LitShell } from "./shell";

export class LitInlineTile extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    cardId: { attribute: false },
  };

  declare shell: LitShell;
  declare cardId: CardId;
  private state: WorkspaceController<WorkspaceState> | undefined;

  override connectedCallback(): void {
    this.state ??= new WorkspaceController(this, this.shell.context.store, (now) => now);
    super.connectedCallback();
  }

  private readonly open = () => {
    void this.shell.context.registry.callTool("workspace.nav.focus", { cardId: this.cardId }, "ui");
  };

  protected override render(): TemplateResult {
    const { config } = this.shell.context;
    const id = this.cardId;
    const state = this.state?.value ?? this.shell.context.store.getState();
    const read = resolveRef(state, { ref: id });
    const node = selectNode(state.tree, id);
    const text = inlineTileText(config.strings, read);
    if (read.state !== "ok" || !node) {
      return html`<span data-inline-tile=${id} data-ref-state=${read.state} class=${inlineTileState}
        >${text}</span
      >`;
    }
    return html`<button
      type="button"
      data-chlorofil-card=${id}
      data-inline-tile=${id}
      data-ref-state="ok"
      class=${inlineTile}
      @click=${this.open}
    >
      <span
        aria-hidden="true"
        class="contents"
        ${icon(typeIconRef(node), 12, "shrink-0 text-muted-foreground", this.shell.iconResolver)}
      ></span>
      <span class="min-w-0 truncate">${text}</span>
    </button>`;
  }
}
