import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Hash,
  Link,
  ListTree,
  type LucideIcon,
  Maximize2,
  Move,
  PanelBottom,
  PanelBottomClose,
  PanelRight,
  PanelRightClose,
  Pencil,
  Pin,
  PinOff,
  Scaling,
  Settings,
  Share2,
  Trash2,
} from "lucide-react";
import type { WorkspaceState } from "@/core";
import { CARD_MENU_ID, type CardActions, type CardMenuRequest } from "@/components/cardActions";
import type { CardMenuEntry } from "@/shell-common/cardMenu";
import { cardMenuModel } from "@/shell-common/menuController";
import { resolveIcon } from "@/components/icons";
import { Menu, type MenuEntry } from "@/components/ui";
import {
  useCommandRegistry,
  useFocusId,
  useWatches,
  useWorkspace,
  useWorkspaceStore,
  useWorkspaceTree,
} from "@/bindings/react";
import { modKeyHint, modKeyShortcut } from "@/lib/dom";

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

/** The lucide icon of each item icon name of the shared model (shell-common/cardMenu.ts). */
const ICONS: Readonly<Record<string, LucideIcon>> = {
  "arrow-down": ArrowDown,
  "arrow-up": ArrowUp,
  copy: Copy,
  eye: Eye,
  "eye-off": EyeOff,
  hash: Hash,
  link: Link,
  "list-tree": ListTree,
  "maximize-2": Maximize2,
  move: Move,
  "panel-bottom": PanelBottom,
  "panel-bottom-close": PanelBottomClose,
  "panel-right": PanelRight,
  "panel-right-close": PanelRightClose,
  pencil: Pencil,
  pin: Pin,
  "pin-off": PinOff,
  scaling: Scaling,
  settings: Settings,
  "share-2": Share2,
  "trash-2": Trash2,
};

/** A shared-model entry as the `Menu` draws it: its icon resolved, its submenu too. */
function menuEntryOf(entry: CardMenuEntry): MenuEntry {
  if (entry.kind === "separator") return entry;
  const { icon, iconRef, modKey, destructive: _destructive, submenu, ...item } = entry;
  const Icon = iconRef
    ? resolveIcon(iconRef)
    : icon
      ? (ICONS[icon] ?? resolveIcon({ name: icon }))
      : undefined;
  return {
    ...item,
    ...(Icon ? { icon: Icon } : {}),
    ...(modKey ? { shortcut: { label: modKeyHint(modKey), aria: modKeyShortcut(modKey) } } : {}),
    ...(submenu
      ? { submenu: { label: submenu.label, entries: submenu.entries.map(menuEntryOf) } }
      : {}),
  };
}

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
  const entries = model.entries.map(menuEntryOf);

  const { opener } = request;
  return (
    <Menu
      id={CARD_MENU_ID}
      label={model.label}
      entries={entries}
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
