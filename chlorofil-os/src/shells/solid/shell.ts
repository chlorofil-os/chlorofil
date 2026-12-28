/**
 * The Solid shell's model (decision 241): the native shell model every native shell
 * shares (shell-common/nativeShell.ts, decision 240). Solid applies a state change to the page
 * synchronously, so its render flush is the next microtask.
 */
import type { Boot } from "@/shell-common/boot";
import { createNativeShell } from "@/shell-common/nativeShell";
import type { ShellModel, ShellModelOptions } from "@/shell-common/shellModel";

/** The shell options the Solid shell renders with, besides the boot's. */
export type SolidShellOptions = ShellModelOptions;

/** The mounted Solid shell's model. */
export type SolidShell = ShellModel;

/** The shell model of a booted workspace, rendered by Solid. */
export function createSolidShell(boot: Boot, options: SolidShellOptions): SolidShell {
  return createNativeShell(boot, options, { flush: () => Promise.resolve() });
}
