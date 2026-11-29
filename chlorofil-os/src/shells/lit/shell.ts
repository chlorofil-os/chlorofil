/**
 * The Lit shell's model: the native shell model every native shell shares
 * (shell-common/nativeShell.ts, decision 240). Lit renders a state change asynchronously, parents
 * before children, so its render flush waits until no shell element has an update pending
 * (element.ts `flushShell`).
 */
import type { Boot } from "@/shell-common/boot";
import {
  createNativeShell,
  type NativeShell,
  type NativeShellOptions,
} from "@/shell-common/nativeShell";
import { STAGE_HEADING_ID } from "@/shell-common/stageHeading";
import { flushShell } from "./element";

/** The shell options the Lit shell renders with, besides the boot's. */
export type LitShellOptions = NativeShellOptions;

/** The mounted Lit shell's model. */
export type LitShell = NativeShell;

/** The shell model of a booted workspace, rendered by Lit. */
export function createLitShell(boot: Boot, options: LitShellOptions): LitShell {
  return createNativeShell(boot, options, { flush: flushShell });
}

/** The id of the stage heading (spec 10-shell-conformance §3.2), for the templates. */
export const STAGE_HEADING = STAGE_HEADING_ID;
