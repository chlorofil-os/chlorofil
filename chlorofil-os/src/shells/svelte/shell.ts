/**
 * The Svelte shell's model: the one every native shell shares, with Svelte's `tick` as its render
 * flush.
 */
import { tick } from "svelte";
import type { Boot } from "@/shell-common/boot";
import { createNativeShell } from "@/shell-common/nativeShell";
import type { ShellModel, ShellModelOptions } from "@/shell-common/shellModel";

/** The shell options the Svelte shell renders with, besides the boot's. */
export type SvelteShellOptions = ShellModelOptions;

export type SvelteShell = ShellModel;

export function createSvelteShell(boot: Boot, options: SvelteShellOptions): SvelteShell {
  return createNativeShell(boot, options, { flush: () => tick() });
}
