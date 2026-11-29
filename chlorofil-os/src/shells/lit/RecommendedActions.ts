/**
 * Recommended actions (DS §3.9), `<chlorofil-lit-recommended>`, as the Solid shell's
 * `RecommendedActions`: buttons, the first primary unless it says otherwise, wrapping; each runs
 * its `onClick`, or makes its `tool` call with caller `ui` (shell-common/recommended.ts). `empty`:
 * centred under the view's empty-state copy. `strip`: at the top of a populated full view, with a
 * dismiss button (`ui.actions.dismiss`, kept per card in `ui`). A refused action shows its reason
 * in a polite live line under them.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { type FullContext, type RecommendedAction, TIP_ATTR } from "@/core";
import { cn } from "@/lib/cn";
import { nothingFocused } from "@/lib/dom";
import { buttonBase, buttonVariant, iconButton, iconButtonPad } from "@/shell-common/classes";
import { recommendedIntent, runRecommended } from "@/shell-common/recommended";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { attrs, icon, ShellElement } from "./element";
import type { LitShell } from "./shell";

export class LitRecommendedActions extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    ctx: { attribute: false },
    actions: { attribute: false },
    placement: {},
    refusal: { state: true },
  };

  declare shell: LitShell;
  declare ctx: FullContext;
  declare actions: readonly RecommendedAction[];
  declare placement: "empty" | "strip";
  declare refusal: string;

  constructor() {
    super();
    this.actions = [];
    this.placement = "empty";
    this.refusal = "";
  }

  private run(action: RecommendedAction): void {
    const { registry, config } = this.shell.context;
    this.refusal = "";
    void runRecommended(registry, config.strings, this.ctx, action).then((text) => {
      this.refusal = text;
    });
  }

  private readonly dismiss = () => {
    void this.shell.context.registry.callTool("ui.actions.dismiss", { cardId: this.ctx.id }, "ui");
    requestAnimationFrame(() => {
      if (nothingFocused()) focusStageHeading();
    });
  };

  protected override render(): TemplateResult {
    const { strings } = this.shell.context.config;
    const strip = this.placement === "strip";
    const resolver = this.shell.iconResolver;
    return html`<div
      data-recommended-actions=${this.placement}
      class=${cn("flex shrink-0 flex-col gap-2", strip ? "mb-4" : "items-center px-6 pb-6")}
    >
      <div class="flex items-start gap-2">
        <div
          role="group"
          aria-label=${strings.suggestedActions}
          class=${cn("flex flex-wrap gap-2", !strip && "justify-center")}
        >
          ${repeat(
            this.actions,
            (action) => action,
            (action, i) =>
              html`<button
                type="button"
                class=${cn(
                  buttonBase,
                  buttonVariant[recommendedIntent(action, i)],
                  "inline-flex items-center gap-1.5",
                )}
                @click=${() => {
                  this.run(action);
                }}
              >
                <span
                  aria-hidden="true"
                  class="contents"
                  ${icon(action.icon, 16, "", resolver)}
                ></span
                >${action.label}
              </button>`,
          )}
        </div>
        ${strip
          ? html`<button
              type="button"
              ${attrs({ [TIP_ATTR]: strings.dismissSuggestions })}
              aria-label=${strings.dismissSuggestions}
              class=${cn(iconButton, iconButtonPad.sm, "ml-auto shrink-0")}
              @click=${this.dismiss}
            >
              <span
                aria-hidden="true"
                class="contents"
                ${icon({ name: "x" }, 16, "", resolver)}
              ></span>
            </button>`
          : nothing}
      </div>
      <p aria-live="polite" class="text-sm text-destructive empty:hidden">${this.refusal}</p>
    </div>`;
  }
}
