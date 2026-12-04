/**
 * Public mount of the Lit shell (spec 09-architecture §5): the native Lit ChloroFilOS
 * shell, light-DOM Lit elements on the framework-free controllers through the Lit binding,
 * shipped in `@chlorofil-os/lit`. `mountChlorofilLit(element, options)` boots a workspace and
 * renders the shell into `element` (its `<chlorofil-lit-shell>`); it returns the same
 * `ChlorofilMount` handle as `mountChlorofil` (decision 175) and takes the same options, plus
 * `iconResolver`: the shell draws icons from the host's SVG markup, as the Web Components shell
 * does, so the package carries no icon library. App card types register before it is called. The
 * built-in types and the mount runtime are the ones every shell shares (builtins/register.ts,
 * shell-common/mountRuntime.ts).
 * The package's `./icons` export holds that markup for the names the shells draw, and this
 * module re-exports the host API of builtins/hostApi.ts (decision 282).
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
 * Mounts the Lit shell into `element` on the shared mount runtime (types, root check, boot, page
 * holds, the mount's custom properties, the handle and the dev globals) and returns its handle;
 * `unmount()` removes the shell element.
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
  const shellOptions: LitShellOptions = {
    ...(options.layout ? { layout: options.layout } : {}),
    ...(options.chrome ? { chrome: options.chrome } : {}),
    ...(options.dock ? { dock: options.dock } : {}),
    ...(options.strings ? { strings: options.strings } : {}),
    ...(options.tiles ? { tiles: options.tiles } : {}),
    ...(options.locale ? { locale: options.locale } : {}),
    ...(options.sandboxOrigin ? { sandboxOrigin: options.sandboxOrigin } : {}),
    ...(options.onError ? { onError: options.onError } : {}),
    ...(options.iconResolver ? { iconResolver: options.iconResolver } : {}),
    assistant,
    holds,
  };
  defineLitShellElements();
  const shell = createShellElement(boot, shellOptions);
  element.append(shell);
  return handle;
}
