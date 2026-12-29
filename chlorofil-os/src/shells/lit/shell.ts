/**
 * The Lit shell's model: the one every native shell shares. Lit renders a state change
 * asynchronously, parents before children, so its render flush waits until no shell element has an
 * update pending.
 */
import type { Boot } from "@/shell-common/boot";
import { createNativeShell } from "@/shell-common/nativeShell";
import type { ShellModel, ShellModelOptions } from "@/shell-common/shellModel";
import { flushShell } from "./element";

/** The shell options the Lit shell renders with, besides the boot's. */
export type LitShellOptions = ShellModelOptions;

export type LitShell = ShellModel;

export function createLitShell(boot: Boot, options: LitShellOptions): LitShell {
  return createNativeShell(boot, options, { flush: flushShell });
}
