/**
 * Public mount of the Vue shell (spec 09-architecture §5), shipped in `@chlorofil-os/vue`, with the
 * host API of builtins/hostApi.ts. The shell draws icons from the host's SVG markup, so the package
 * carries no icon library; its `./icons` export holds that markup for the names the shells draw.
 */
import { type App, createApp } from "vue";
import { registerTypesFor } from "@/builtins/register";
import type { IconResolver } from "@/shell-common/dom";
import {
  type ChlorofilMount,
  createMountRuntime,
  type MountOptions,
} from "@/shell-common/mountRuntime";
import type { VueShellOptions } from "./shell";
import Shell from "./Shell.vue";

export * from "@/builtins/hostApi";
export type { ChlorofilMount } from "@/shell-common/mountRuntime";
export type { IconResolver } from "@/shell-common/dom";

/** `mountChlorofilVue`'s options: `mountChlorofil`'s, plus the host's icons. */
export type VueMountOptions = MountOptions & {
  /** SVG markup for a lucide-style icon name; a name it does not resolve shows a glyph. */
  readonly iconResolver?: IconResolver;
};

/**
 * Boots a workspace and renders the Vue shell into `element` as its own Vue app; returns its
 * handle, whose `unmount()` unmounts the app. Register the app's card types before calling it.
 */
export function mountChlorofilVue(
  element: HTMLElement,
  options: VueMountOptions = {},
): ChlorofilMount {
  const { handle, boot, assistant, holds } = createMountRuntime(element, options, {
    registerTypes: registerTypesFor,
    unrender: () => app.unmount(),
  });
  const shellOptions: VueShellOptions = { ...options, assistant, holds };
  const app: App = createApp(Shell, { boot, options: shellOptions });
  app.mount(element);
  return handle;
}
