/**
 * The Solid shell's model (decision 241): the native shell model every native shell
 * shares (shell-common/nativeShell.ts, decision 240). Solid applies a state change to the page
 * synchronously, so its render flush is the next microtask.
 */
import type { Boot } from "@/shell-common/boot";
import {
  createNativeShell,
  type NativeShell,
  type NativeShellOptions,
} from "@/shell-common/nativeShell";
import { STAGE_HEADING_ID } from "@/shell-common/stageHeading";

export type { ManageWorkspaces, ViewBridges } from "@/shell-common/nativeShell";

/** The shell options the Solid shell renders with, besides the boot's. */
export type SolidShellOptions = NativeShellOptions;

/** The mounted Solid shell's model. */
export type SolidShell = NativeShell;

/** The shell model of a booted workspace, rendered by Solid. */
export function createSolidShell(boot: Boot, options: SolidShellOptions): SolidShell {
  return createNativeShell(boot, options, { flush: () => Promise.resolve() });
}

/** The id of the stage heading (spec 10-shell-conformance §3.2), for the components. */
export const STAGE_HEADING = STAGE_HEADING_ID;
