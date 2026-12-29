/**
 * Public mount of the Solid shell (spec 09-architecture §5), shipped in `@chlorofil-os/solid`, with
 * the host API of builtins/hostApi.ts. The shell draws icons from the host's SVG markup, so the
 * package carries no icon library; its `./icons` export holds that markup for the names the shells
 * draw.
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
 * Boots a workspace and renders the Solid shell into `element` as its own Solid root; returns its
 * handle, whose `unmount()` disposes the root. Register the app's card types before calling it.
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
  const shellOptions: SolidShellOptions = { ...options, assistant, holds };
  const dispose = render(() => createComponent(Shell, { boot, options: shellOptions }), element);
  return handle;
}
