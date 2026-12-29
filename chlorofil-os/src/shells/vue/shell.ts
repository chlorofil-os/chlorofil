/**
 * The Vue shell's model: the one every native shell shares, with Vue's `nextTick` as its render
 * flush.
 */
import { nextTick } from "vue";
import type { Boot } from "@/shell-common/boot";
import { createNativeShell } from "@/shell-common/nativeShell";
import type { ShellModel, ShellModelOptions } from "@/shell-common/shellModel";

/** The shell options the Vue shell renders with, besides the boot's. */
export type VueShellOptions = ShellModelOptions;

export type VueShell = ShellModel;

export function createVueShell(boot: Boot, options: VueShellOptions): VueShell {
  return createNativeShell(boot, options, { flush: () => nextTick() });
}
