/**
 * The Vue shell's model (decision 222): the native shell model every native shell shares
 * (shell-common/nativeShell.ts, decision 240), built with Vue's `nextTick` as its render flush,
 * under the names the Vue components use.
 */
import { nextTick } from "vue";
import type { Boot } from "@/shell-common/boot";
import {
  createNativeShell,
  type NativeShell,
  type NativeShellOptions,
} from "@/shell-common/nativeShell";
import { STAGE_HEADING_ID } from "@/shell-common/stageHeading";

export type { ManageWorkspaces, ViewBridges } from "@/shell-common/nativeShell";

/** The shell options the Vue shell renders with, besides the boot's. */
export type VueShellOptions = NativeShellOptions;

/** The mounted Vue shell's model. */
export type VueShell = NativeShell;

/** The shell model of a booted workspace, rendered by Vue. */
export function createVueShell(boot: Boot, options: VueShellOptions): VueShell {
  return createNativeShell(boot, options, { flush: () => nextTick() });
}

/** The id of the stage heading (spec 10-shell-conformance §3.2), for the templates. */
export const STAGE_HEADING = STAGE_HEADING_ID;
