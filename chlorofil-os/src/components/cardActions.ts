import type { CardActions as SharedCardActions } from "@/shell-common/cardActionsController";
import type { CardMenuRequest as SharedCardMenuRequest } from "@/shell-common/menuController";
import { openRefusal } from "@/shell-common/controls";
import type { CardNode } from "@/core";

/**
 * The interface between a card's tiles and the shell (spec 05-shell §4.1, §3): the card actions'
 * controller (shell-common/cardActionsController.ts) with the React shell's elements as openers. A
 * `.ts` module, so components/card/*.tsx export components only (fast refresh).
 */

/**
 * The one card menu's element id (spec 05-shell §3): `aria-controls` of every `⋮` while it is open.
 */
export const CARD_MENU_ID = "chlorofil-card-menu";

/** An open card menu (spec 05-shell §3) whose opener is an element of the page. */
export type CardMenuRequest = SharedCardMenuRequest<HTMLElement>;

/** What a card can ask the shell to do (shell-common/cardActionsController.ts `CardActions`). */
export type CardActions = SharedCardActions<HTMLElement>;

/**
 * Open = zoom in (spec 05-shell §4.8): why it is disabled, or `null` (shell-common/controls.ts).
 */
export function openReason(actions: CardActions, node: CardNode): string | null {
  return openRefusal(node, actions.reason);
}
