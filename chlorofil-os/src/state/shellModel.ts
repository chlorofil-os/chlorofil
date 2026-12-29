import { createContext, useContext } from "react";
import type { LayoutOptions } from "@/core";
import type { CardActions } from "@/components/cardActions";
import type { InboxModel } from "@/shell-common/notifications";
import type { ShellModel } from "@/shell-common/shellModel";

/** What the parts of the layout body read of the shell, instead of props through every layer. */
interface ShellParts extends Pick<ShellModel, "panel" | "stage" | "dock" | "bottomDock"> {
  readonly layout: LayoutOptions;
  readonly actions: CardActions;
  /** Null without. */
  readonly inbox: InboxModel | null;
  /** Opens the conflict dialog. */
  readonly onConflicts: () => void;
}

export const ShellModelContext = createContext<ShellParts | null>(null);

export function useShellModel(): ShellParts {
  const model = useContext(ShellModelContext);
  if (!model) throw new Error("useShellModel must be used inside <Shell>");
  return model;
}
