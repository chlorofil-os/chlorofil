/**
 * The keyboard shortcuts' controller (spec 05-shell §2.6, plan decisions 222, 229), for every
 * shell: while started, the window's key controller (core/browser/keys.ts) runs the keymap
 * against the shell's workspace, with the panel's floating state for Escape and the stage's zoom
 * for `workspace.nav.zoomOut`, so no shell wires those three callbacks itself. It keeps no
 * presentation state: its snapshot is always null.
 */
import { createKeyController } from "@/core/browser/keys";
import { type Controller, createController, type ShellContext } from "./controller";
import type { PanelController } from "./panelController";
import type { StageController } from "./stageController";

export interface KeyOptions {
  /** The panel: an open or peeking overlay takes Escape first. */
  readonly panel: Pick<PanelController, "state">;
  /** The stage: Escape and Alt+Up zoom out its way, as a zoom transition. */
  readonly stage: Pick<StageController, "zoomOut">;
}

export type KeyController = Controller<null>;

export function createKeysController(shell: ShellContext, options: KeyOptions): KeyController {
  const { panel, stage } = options;
  return createController<null>(null, () =>
    createKeyController(shell.registry, {
      panelFloating: () => panel.state.get().floating,
      state: shell.store.getState,
      zoomOut: stage.zoomOut,
    }),
  ).controller;
}
