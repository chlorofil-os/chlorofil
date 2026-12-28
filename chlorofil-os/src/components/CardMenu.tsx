import type { WorkspaceState } from "@/core";
import type { CardActions, CardMenuRequest } from "@/components/cardActions";
import { cardMenuModel } from "@/shell-common/menuController";
import { CARD_MENU_ID, cardMenuEntry } from "@/shell-common/menuEntries";
import { Menu } from "@/components/ui";
import {
  useCommandRegistry,
  useFocusId,
  useWatches,
  useWorkspace,
  useWorkspaceStore,
  useWorkspaceTree,
} from "@/bindings/react";

interface CardMenuProps {
  readonly request: CardMenuRequest;
  readonly actions: CardActions;
  readonly onClose: () => void;
  /** Focus when the opener is gone or cannot take focus (the stage H1, spec 05-shell §3). */
  readonly fallbackFocus: () => void;
}

const selectPinned = (state: WorkspaceState) => state.ui.pinned;
const selectDocked = (state: WorkspaceState) => state.ui.dockedCardId ?? null;
const selectBottomDocked = (state: WorkspaceState) => state.ui.bottomDockedCardId ?? null;
const selectSelection = (state: WorkspaceState) => state.ui.selection;

/**
 * The card menu (spec 05-shell §3): its model from the menus' controller
 * (shell-common/menuController.ts `cardMenuModel`, shared with the Web Components shell), drawn by
 * the shared `Menu`.
 */
export function CardMenu({ request, actions, onClose, fallbackFocus }: CardMenuProps) {
  useWorkspaceTree();
  useFocusId();
  useWorkspace(selectPinned);
  useWorkspace(selectDocked);
  useWorkspace(selectBottomDocked);
  useWorkspace(selectSelection);
  const registry = useCommandRegistry();
  const store = useWorkspaceStore();
  const watches = useWatches();
  const model = cardMenuModel(
    { store, registry, config: actions.config },
    request,
    { watches, shareOpens: actions.shareTool() === "ui.share.open" },
    actions,
  );
  if (!model) return null;
  const { opener } = request;
  return (
    <Menu
      id={CARD_MENU_ID}
      label={model.label}
      entries={model.entries.map(cardMenuEntry)}
      anchor={request.at ?? opener}
      align="end"
      initialFocus={request.focusLast ? "last" : "first"}
      opener={opener}
      onClose={onClose}
      returnFocus={() => {
        if (opener.isConnected) opener.focus();
        if (document.activeElement !== opener) fallbackFocus();
      }}
    />
  );
}
