/**
 * The Svelte shell's model (decision 222): the native shell model every native shell
 * shares (shell-common/nativeShell.ts, decision 240), built with Svelte's `tick` as its render
 * flush.
 */
import { tick } from "svelte";
import type { Boot } from "@/shell-common/boot";
import {
  createNativeShell,
  type NativeShell,
  type NativeShellOptions,
} from "@/shell-common/nativeShell";

/** The shell options the Svelte shell renders with, besides the boot's. */
export type SvelteShellOptions = NativeShellOptions;

/** The mounted Svelte shell's model. */
export type SvelteShell = NativeShell;

/** The shell model of a booted workspace, rendered by Svelte. */
export function createSvelteShell(boot: Boot, options: SvelteShellOptions): SvelteShell {
  return createNativeShell(boot, options, { flush: () => tick() });
}
