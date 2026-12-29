/**
 * Public mount of the Lit shell (spec 09-architecture §5), shipped in `@chlorofil-os/lit`, with the
 * host API of builtins/hostApi.ts. The shell draws icons from the host's SVG markup, so the package
 * carries no icon library; its `./icons` export holds that markup for the names the shells draw.
 */
import { registerTypesFor } from "@/builtins/register";
import type { IconResolver } from "@/shell-common/dom";
import {
  type ChlorofilMount,
  createMountRuntime,
  type MountOptions,
} from "@/shell-common/mountRuntime";
import type { LitShellOptions } from "./shell";
import { defineLitShellElements } from "./register";
import { createShellElement } from "./ShellRoot";

export * from "@/builtins/hostApi";
export type { ChlorofilMount } from "@/shell-common/mountRuntime";
export type { IconResolver } from "@/shell-common/dom";

/** `mountChlorofilLit`'s options: `mountChlorofil`'s, plus the host's icons. */
export type LitMountOptions = MountOptions & {
  /** SVG markup for a lucide-style icon name; a name it does not resolve shows a glyph. */
  readonly iconResolver?: IconResolver;
};

/**
 * Boots a workspace and renders the Lit shell into `element` as its own `<chlorofil-lit-shell>`;
 * returns its handle, whose `unmount()` removes that element. Register the app's card types before
 * calling it.
 */
export function mountChlorofilLit(
  element: HTMLElement,
  options: LitMountOptions = {},
): ChlorofilMount {
  const { handle, boot, assistant, holds } = createMountRuntime(element, options, {
    registerTypes: registerTypesFor,
    unrender: () => {
      shell.remove();
    },
  });
  const shellOptions: LitShellOptions = { ...options, assistant, holds };
  defineLitShellElements();
  const shell = createShellElement(boot, shellOptions);
  element.append(shell);
  return handle;
}
