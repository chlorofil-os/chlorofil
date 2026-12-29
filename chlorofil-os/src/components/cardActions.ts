import type { CardActions as SharedCardActions } from "@/shell-common/cardActionsController";
import type { CardMenuRequest as SharedCardMenuRequest } from "@/shell-common/menuController";

/**
 * The interface between a card's tiles and the shell, with the React shell's elements as openers. A
 * `.ts` module, so components/card/*.tsx export components only (fast refresh).
 */

export type CardMenuRequest = SharedCardMenuRequest<HTMLElement>;

export type CardActions = SharedCardActions<HTMLElement>;
