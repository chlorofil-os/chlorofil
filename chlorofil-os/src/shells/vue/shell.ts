/**
 * The Vue shell's model (decision 222): the native shell model every native shell shares
 * (shell-common/nativeShell.ts, decision 240), built with Vue's `nextTick` as its render flush,
 * under the names the Vue components use.
 */
import { nextTick } from "vue";
import type { Boot } from "@/shell-common/boot";
import { createNativeShell } from "@/shell-common/nativeShell";
import type { ShellModel, ShellModelOptions } from "@/shell-common/shellModel";

/** The shell options the Vue shell renders with, besides the boot's. */
export type VueShellOptions = ShellModelOptions;

/** The mounted Vue shell's model. */
export type VueShell = ShellModel;

/** The shell model of a booted workspace, rendered by Vue. */
export function createVueShell(boot: Boot, options: VueShellOptions): VueShell {
  return createNativeShell(boot, options, { flush: () => nextTick() });
}
