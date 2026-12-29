/**
 * The Solid shell's model: the one every native shell shares. Solid applies a state change to the
 * page synchronously, so its render flush is the next microtask.
 */
import type { Boot } from "@/shell-common/boot";
import { createNativeShell } from "@/shell-common/nativeShell";
import type { ShellModel, ShellModelOptions } from "@/shell-common/shellModel";

/** The shell options the Solid shell renders with, besides the boot's. */
export type SolidShellOptions = ShellModelOptions;

export type SolidShell = ShellModel;

export function createSolidShell(boot: Boot, options: SolidShellOptions): SolidShell {
  return createNativeShell(boot, options, { flush: () => Promise.resolve() });
}
