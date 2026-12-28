import { createContext, useContext } from "react";
import type { LayoutOptions } from "@/core";
import type { CardActions } from "@/components/cardActions";
import type { DockController } from "@/shell-common/dockController";
import type { InboxModel } from "@/shell-common/notifications";
import type { PanelController } from "@/shell-common/panelController";
import type { StageController } from "@/shell-common/stageController";

/** What the parts of the layout body read of the shell, instead of props through every layer. */
export interface ShellModel {
  readonly layout: LayoutOptions;
  readonly actions: CardActions;
  readonly panel: PanelController;
  readonly stage: StageController;
  readonly dock: DockController;
  /** The bottom slot (decision 239); null in a shell without it. */
  readonly bottomDock: DockController | null;
  /** The notification inbox; null without. */
  readonly inbox: InboxModel | null;
  /** Opens the conflict dialog (spec 06-persistence-sync §7). */
  readonly onConflicts: () => void;
}

export const ShellModelContext = createContext<ShellModel | null>(null);

export function useShellModel(): ShellModel {
  const model = useContext(ShellModelContext);
  if (!model) throw new Error("useShellModel must be used inside <Shell>");
  return model;
}
