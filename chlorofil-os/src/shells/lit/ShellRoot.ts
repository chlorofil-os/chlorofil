/**
 * The Lit shell's root element, `<chlorofil-lit-shell>`, what `mountChlorofilLit`
 * appends, as the Solid shell's `Shell`: boots the workspace once (the mount runtime's `boot`),
 * draws the blank desktop surface until it resolves, then `<chlorofil-lit-frame>`; when the boot
 * fails, what went wrong and Try again (a new boot; a failed one is not kept), and the failure goes
 * to `onError` (spec 09-architecture §5).
 */
import { html, type PropertyDeclarations, type TemplateResult } from "lit";
import { messageOf } from "@/core";
import type { Boot } from "@/shell-common/boot";
import { cn } from "@/lib/cn";
import {
  bootFailureFrame,
  bootFailurePanel,
  buttonBase,
  buttonVariant,
  shellBooting,
} from "@/shell-common/classes";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import { ShellElement } from "./element";
import type { LitShellOptions } from "./shell";

export class LitShellRoot extends ShellElement {
  static override properties: PropertyDeclarations = {
    booted: { state: true },
    failure: { state: true },
  };

  declare booted: Boot | null;
  declare failure: string | null;
  boot: (() => Promise<Boot>) | undefined;
  options: LitShellOptions | undefined;
  private attempt = 0;
  private started = false;

  constructor() {
    super();
    this.booted = null;
    this.failure = null;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.started) return;
    this.started = true;
    this.run();
  }

  private run(): void {
    const boot = this.boot;
    if (!boot) return;
    const mine = (this.attempt += 1);
    boot().then(
      (loaded) => {
        if (mine === this.attempt) this.booted = loaded;
      },
      (error: unknown) => {
        console.error("ChloroFilOS: the workspace could not be loaded.", error);
        if (mine !== this.attempt) return;
        this.failure = messageOf(error);
        try {
          this.options?.onError?.(error, { phase: "boot" });
        } catch (hookError) {
          console.error(hookError);
        }
      },
    );
  }

  private readonly retry = () => {
    this.failure = null;
    this.run();
  };

  protected override render(): TemplateResult {
    const words = { ...DEFAULT_SHELL_STRINGS, ...this.options?.strings };
    if (this.failure !== null) {
      return html`<div class=${bootFailureFrame}>
        <div role="alert" class=${bootFailurePanel}>
          <h1 class="text-base font-semibold">${words.bootFailed}</h1>
          <p class="mt-2 break-words text-sm text-muted-foreground">${this.failure}</p>
          <div class="mt-4 flex justify-end">
            <button
              type="button"
              class=${cn(buttonBase, buttonVariant.primary)}
              @click=${this.retry}
            >
              ${words.tryAgain}
            </button>
          </div>
        </div>
      </div>`;
    }
    if (this.booted && this.options) {
      return html`<chlorofil-lit-frame
        .boot=${this.booted}
        .options=${this.options}
      ></chlorofil-lit-frame>`;
    }
    return html`<div class=${shellBooting}></div>`;
  }
}

/**
 * A `<chlorofil-lit-shell>` (defined: register.ts) that boots with `boot` and renders with
 * `options`.
 */
export function createShellElement(
  boot: () => Promise<Boot>,
  options: LitShellOptions,
): LitShellRoot {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
  const el = document.createElement("chlorofil-lit-shell") as LitShellRoot;
  el.boot = boot;
  el.options = options;
  return el;
}
