/**
 * What the cards of a `<chlorofil-workspace>` ask of their shell, and the open card menu drawn (spec
 * 05-shell §3).
 */
import type { CardId } from "@/core";
import { EMPTY_WATCHES } from "@/core/notifications";
import { nothingFocused } from "@/lib/dom";
import type { CardActionsController } from "@/shell-common/cardActionsController";
import type { CardMenuActions } from "@/shell-common/cardMenu";
import type { Stop } from "@/shell-common/controller";
import type { AddEntry } from "@/shell-common/controls";
import { type CardMenuRequest, cardMenuModel } from "@/shell-common/menuController";
import { CARD_MENU_ID, cardMenuEntry } from "@/shell-common/menuEntries";
import type { ShellModel } from "@/shell-common/shellModel";
import { contextMenuTriggers, openPopupMenu, type PopupMenu } from "./menu";

/** An entry point asking for the card menu (spec 05-shell §3). */
export type MenuRequest = CardMenuRequest<HTMLElement>;

/**
 * What a card asks of its workspace's shell (`<chlorofil-card>`'s `actions`). A card used on its
 * own has none: it shows no `⋮`, and Plus and Share call their tools directly.
 */
export interface CardActions {
  /** `ui.cardMenu.open` from one of its entry points; the same opener again closes it. */
  readonly openMenu: (request: MenuRequest) => void;
  /** The card's `⋮`, the anchor of a `ui.cardMenu.open` no entry point asked for. */
  readonly bindMenuButton: (id: CardId, button: HTMLElement) => () => void;
  /**
   * Plus's entry (spec 05-shell §4.2): the new card's tile then takes focus with its title in edit
   * mode.
   */
  readonly add: (parentId: CardId, entry: AddEntry, onAdded?: (id: CardId) => void) => void;
  /** Delete, with its confirmation when needed (spec 05-shell §4.6). */
  readonly requestDelete: CardActionsController<HTMLElement>["requestDelete"];
  /**
   * Share (spec 06-persistence-sync §9.3): the Share dialog at L4, else `workspace.share.copyLink`
   * (the dialog with the link when the clipboard is unavailable). Resolves true when the link was
   * copied.
   */
  readonly share: (id: CardId) => Promise<boolean>;
  /** What Share calls: `ui.share.open` at L4, else `workspace.share.copyLink`. */
  readonly shareTool: () => string;
}

/**
 * The context-menu entry points of `element` for card `cardId` (spec 05-shell §3), none without a
 * shell's `actions`; `pinned` on a Pinned row. Returns the function that removes them.
 */
export function cardMenuTriggers(
  element: HTMLElement,
  actions: CardActions | undefined,
  cardId: () => CardId,
  pinned = false,
): Stop {
  if (!actions) return () => undefined;
  return contextMenuTriggers(element, (opener, at) =>
    actions.openMenu({
      cardId: cardId(),
      opener,
      trigger: "context",
      pinned,
      ...(at ? { at } : {}),
    }),
  );
}

/** The cards' `⋮` buttons on screen. */
interface MenuButtons {
  readonly get: (id: CardId) => HTMLElement | undefined;
  readonly bind: CardActions["bindMenuButton"];
}

export function cardMenuButtons(): MenuButtons {
  const buttons = new Map<CardId, HTMLElement>();
  return {
    get: (id) => buttons.get(id),
    bind: (id, button) => {
      buttons.set(id, button);
      return () => {
        if (buttons.get(id) === button) buttons.delete(id);
      };
    },
  };
}

/**
 * Draws the card menu `shell` has open (spec 05-shell §3) in `host`, and takes down one it closed;
 * `focusStage` takes the focus when the opener is gone. The returned stop closes the menu.
 */
export function drawCardMenu(
  shell: Pick<ShellModel, "context" | "cardMenu" | "actions" | "watches" | "iconResolver">,
  host: Element,
  focusStage: () => void,
): Stop {
  const { context, cardMenu, actions } = shell;
  const menuActions: CardMenuActions = { ...actions, share: (id) => void actions.share(id) };
  let drawn: { readonly request: MenuRequest; readonly menu: PopupMenu } | null = null;
  const draw = () => {
    const { request } = cardMenu.snapshot();
    if (drawn?.request === request) return;
    const was = drawn;
    drawn = null;
    was?.menu.close();
    if (!request) return;
    const model = cardMenuModel(
      context,
      request,
      {
        watches: shell.watches?.get() ?? EMPTY_WATCHES,
        shareOpens: actions.shareTool() === "ui.share.open",
      },
      menuActions,
    );
    if (!model) {
      cardMenu.close();
      return;
    }
    const { opener } = request;
    const button = request.trigger === "button";
    if (button) {
      opener.setAttribute("aria-expanded", "true");
      opener.setAttribute("aria-controls", CARD_MENU_ID);
    }
    const menu = openPopupMenu({
      id: CARD_MENU_ID,
      label: model.label,
      entries: model.entries.map(cardMenuEntry),
      anchor: request.at ?? opener,
      opener,
      initialFocus: request.focusLast ? "last" : "first",
      host,
      resolver: shell.iconResolver,
      returnFocus: () => {
        if (opener.isConnected) opener.focus();
        if (!opener.isConnected || nothingFocused()) focusStage();
      },
      onClose: () => {
        if (button) {
          opener.setAttribute("aria-expanded", "false");
          opener.removeAttribute("aria-controls");
        }
        if (drawn?.menu !== menu) return;
        drawn = null;
        cardMenu.close();
      },
    });
    drawn = { request, menu };
  };
  const off = cardMenu.subscribe(draw);
  return () => {
    off();
    cardMenu.close();
    const was = drawn;
    drawn = null;
    was?.menu.close();
  };
}
