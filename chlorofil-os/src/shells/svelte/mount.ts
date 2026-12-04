/**
 * Public mount of the Svelte shell (decision 222; spec 09-architecture §5): the native
 * Svelte 5 ChloroFilOS shell, `.svelte` components (runes) on the framework-free controllers
 * through the Svelte binding (decision 233), shipped in `@chlorofil-os/svelte`.
 * `mountChlorofilSvelte(element, options)` boots a workspace and renders the shell into `element`
 * as its own Svelte root; it returns the same `ChlorofilMount` handle as `mountChlorofil` (decision
 * 175) and takes the same options, plus `iconResolver`: the shell draws icons from the host's SVG
 * markup, as the Web Components shell does, so the package carries no icon library. App card types
 * register before it is called. The built-in types and the mount runtime are the ones every shell
 * shares (builtins/register.ts, shell-common/mountRuntime.ts).
 * The package's `./icons` export holds that markup for the names the shells draw, and this
 * module re-exports the host API of builtins/hostApi.ts (decision 282).
 */
import { mount, unmount } from "svelte";
import { registerTypesFor } from "@/builtins/register";
import type { IconResolver } from "@/shell-common/dom";
import {
  type ChlorofilMount,
  createMountRuntime,
  type MountOptions,
} from "@/shell-common/mountRuntime";
import type { SvelteShellOptions } from "./shell";
import Shell from "./Shell.svelte";

export * from "@/builtins/hostApi";
export type { ChlorofilMount } from "@/shell-common/mountRuntime";
export type { IconResolver } from "@/shell-common/dom";

/** `mountChlorofilSvelte`'s options: `mountChlorofil`'s, plus the host's icons. */
export type SvelteMountOptions = MountOptions & {
  /** SVG markup for a lucide-style icon name; a name it does not resolve shows a glyph. */
  readonly iconResolver?: IconResolver;
};

/**
 * Mounts the Svelte shell into `element` on the shared mount runtime (types, root check, boot,
 * page holds, the mount's custom properties, the handle and the dev globals) and returns its
 * handle; `unmount()` unmounts the Svelte root.
 */
export function mountChlorofilSvelte(
  element: HTMLElement,
  options: SvelteMountOptions = {},
): ChlorofilMount {
  const { handle, boot, assistant, holds } = createMountRuntime(element, options, {
    registerTypes: registerTypesFor,
    unrender: () => void unmount(app),
  });
  const shellOptions: SvelteShellOptions = {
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
  const app = mount(Shell, { target: element, props: { boot, options: shellOptions } });
  return handle;
}
