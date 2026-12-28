/** The page of `<chlorofil-workspace>` for the shell model: its parts through the shadow roots. */
import { type CardId, selectParent, type WorkspaceStore } from "@/core";
import { nothingFocused } from "@/lib/dom";
import { focusDock, focusStageTile } from "@/shell-common/dockFocus";
import { revealItem } from "@/shell-common/reveal";
import type { ShellPage } from "@/shell-common/shellModel";
import type { ChlorofilCard } from "./card";

/** What the page finds its parts with. */
interface ShellPageParts {
  readonly store: WorkspaceStore;
  readonly stage: Pick<
    ChlorofilCard,
    "stagePage" | "shadowRoot" | "focusTile" | "focusHeading" | "tileElement"
  >;
  /** The `⋮` of card `id` on screen. */
  readonly menuButton: (id: CardId) => HTMLElement | undefined;
  /** The dock's card that shows card `id` (the side dock's without one). */
  readonly dockCard: (id: CardId | undefined) => ChlorofilCard;
}

/** The theme and the tooltips are the element's own, so the page attaches nothing. */
export function shellPage({ store, stage, menuButton, dockCard }: ShellPageParts): ShellPage {
  return {
    stage: {
      ...stage.stagePage,
      reveal: (id) => revealItem(() => (stage.shadowRoot ? [stage.shadowRoot] : []), id),
    },
    actions: {
      frame: (run) => void requestAnimationFrame(run),
      focusLost: nothingFocused,
      focusHeading: () => stage.focusHeading(),
      focusNeighbour: (id) => stage.focusTile(id),
      focusAdded: (id) => stage.focusTile(id),
      focusAddedIcon: (id) => {
        const parent = selectParent(store.getState().tree, id);
        return !!parent && stage.focusTile(parent.id, id);
      },
    },
    menuAnchor: (id) => {
      const button = menuButton(id);
      return button?.isConnected ? { opener: button, trigger: "button" } : undefined;
    },
    dock: {
      intoDock: (id) => focusDock(dockCard(id).shadowRoot ?? document, id),
      toTile: (id) => focusStageTile(() => stage.tileElement(id)),
    },
    show: (focus) => {
      focus();
      return Promise.resolve();
    },
  };
}
