/**
 * Public mount of the Solid shell (decision 241; spec 09-architecture §5): the native
 * Solid ChloroFilOS shell, Solid JSX components on the framework-free controllers through the
 * Solid binding (decision 234), shipped in `@chlorofil-os/solid`. `mountChlorofilSolid(element,
 * options)` boots a workspace and renders the shell into `element` as its own Solid root; it
 * returns the same `ChlorofilMount` handle as `mountChlorofil` (decision 175) and takes the same
 * options, plus `iconResolver`: the shell draws icons from the host's SVG markup, as the Web
 * Components shell does, so the package carries no icon library. App card types register before
 * it is called. The built-in types and the mount runtime are the ones every shell shares
 * (builtins/register.ts, shell-common/mountRuntime.ts).
 * The package's `./icons` export holds that markup for the names the shells draw, and this
 * module re-exports the host API of builtins/hostApi.ts (decision 282).
 */
import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import { registerTypesFor } from "@/builtins/register";
import type { IconResolver } from "@/shell-common/dom";
import {
  type ChlorofilMount,
  createMountRuntime,
  type MountOptions,
} from "@/shell-common/mountRuntime";
import type { SolidShellOptions } from "./shell";
import { Shell } from "./Shell";

export * from "@/builtins/hostApi";
export type { ChlorofilMount } from "@/shell-common/mountRuntime";
export type { IconResolver } from "@/shell-common/dom";

/** `mountChlorofilSolid`'s options: `mountChlorofil`'s, plus the host's icons. */
export type SolidMountOptions = MountOptions & {
  /** SVG markup for a lucide-style icon name; a name it does not resolve shows a glyph. */
  readonly iconResolver?: IconResolver;
};

/**
 * Mounts the Solid shell into `element` on the shared mount runtime (types, root check, boot, page
 * holds, the mount's custom properties, the handle and the dev globals) and returns its handle;
 * `unmount()` disposes the Solid root.
 */
export function mountChlorofilSolid(
  element: HTMLElement,
  options: SolidMountOptions = {},
): ChlorofilMount {
  const { handle, boot, assistant, holds } = createMountRuntime(element, options, {
    registerTypes: registerTypesFor,
    unrender: () => {
      dispose();
    },
  });
  const shellOptions: SolidShellOptions = {
    ...(options.layout ? { layout: options.layout } : {}),
    ...(options.chrome ? { chrome: options.chrome } : {}),
    ...(options.strings ? { strings: options.strings } : {}),
    ...(options.tiles ? { tiles: options.tiles } : {}),
    ...(options.locale ? { locale: options.locale } : {}),
    ...(options.dock ? { dock: options.dock } : {}),
    ...(options.sandboxOrigin ? { sandboxOrigin: options.sandboxOrigin } : {}),
    ...(options.onError ? { onError: options.onError } : {}),
    ...(options.iconResolver ? { iconResolver: options.iconResolver } : {}),
    assistant,
    holds,
  };
  const dispose = render(() => createComponent(Shell, { boot, options: shellOptions }), element);
  return handle;
}
