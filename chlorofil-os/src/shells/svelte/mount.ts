/**
 * Public mount of the Svelte shell (spec 09-architecture §5), shipped in `@chlorofil-os/svelte`,
 * with the host API of builtins/hostApi.ts. The shell draws icons from the host's SVG markup, so
 * the package carries no icon library; its `./icons` export holds that markup for the names the
 * shells draw.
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
 * Boots a workspace and renders the Svelte shell into `element` as its own Svelte root; returns its
 * handle, whose `unmount()` unmounts the root. Register the app's card types before calling it.
 */
export function mountChlorofilSvelte(
  element: HTMLElement,
  options: SvelteMountOptions = {},
): ChlorofilMount {
  const { handle, boot, assistant, holds } = createMountRuntime(element, options, {
    registerTypes: registerTypesFor,
    unrender: () => void unmount(app),
  });
  const shellOptions: SvelteShellOptions = { ...options, assistant, holds };
  const app = mount(Shell, { target: element, props: { boot, options: shellOptions } });
  return handle;
}
