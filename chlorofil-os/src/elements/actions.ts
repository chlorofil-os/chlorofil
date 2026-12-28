/**
 * What the cards of a `<chlorofil-workspace>` ask of their shell, and the shell UI behind it, in
 * vanilla DOM on shell-common's controllers: the card actions
 * (shell-common/cardActionsController.ts), whose dialogs open in the dialog queue's controller
 * (shell-common/dialogController.ts, drawn by elements/dialogs.ts), and the card menu (spec
 * 05-shell §3, shell-common/menuController.ts) drawn by `openPopupMenu`. Every change is a registry
 * call with caller `ui` (spec 07-commands §4).
 */
import { type CardId, type PanelState, selectParent } from "@/core";
import { copyText, deepLinkFor } from "@/core/browser/history";
import { downloadFile, pickFile, pickTextFile } from "@/core/browser/download";
import type { WatchesApi } from "@/core/browser/services";
import { EMPTY_WATCHES } from "@/core/notifications";
import { nothingFocused } from "@/lib/dom";
import {
  type CardActionsController,
  createCardActionsController,
} from "@/shell-common/cardActionsController";
import type { DragController } from "@/shell-common/dragController";
import type { CardMenuActions } from "@/shell-common/cardMenu";
import type { ShellContext, Stop } from "@/shell-common/controller";
import type { AddEntry } from "@/shell-common/controls";
import type { DialogController } from "@/shell-common/dialogController";
import {
  type CardMenuController,
  type CardMenuRequest,
  cardMenuModel,
  createCardMenuController,
} from "@/shell-common/menuController";
import type { ShellToolFiles } from "@/shell-common/shellToolsController";
import type { StageController } from "@/shell-common/stageController";
import type { IconResolver } from "@/shell-common/dom";
import { contextMenuTriggers, openPopupMenu, type PopupMenu } from "./menu";
import type { TitleTargets } from "./title";

/**
 * The one card menu's element id (spec 05-shell §3): `aria-controls` of the `⋮` while it is open.
 */
const CARD_MENU_ID = "chlorofil-card-menu";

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

/** Where the shell moves focus after an add or a delete. */
export interface StageFocus {
  /** The tile of child `id` of the stage card, or with `icon` that card's icon in it. */
  readonly focusTile: (id: CardId, icon?: CardId) => boolean;
  readonly focusHeading: () => void;
}

/** What the shell actions work with. */
interface ShellActionSources {
  readonly context: ShellContext;
  readonly iconResolver: IconResolver | undefined;
  /** Where dialogs and menus go: the workspace's shadow frame. */
  readonly host: Element;
  readonly panel: PanelState;
  readonly stage: StageFocus;
  /** Open, Zoom out and Navigate. */
  readonly stageController: StageController;
  readonly drag: DragController;
  readonly announce: (text: string) => void;
  readonly watches: WatchesApi | undefined;
  /** Where the card actions' dialogs open (shell-common/dialogController.ts). */
  readonly dialogs: DialogController;
}

/** The shell actions: the cards' `actions` and title targets, the controllers, the file modules. */
interface ShellActions {
  readonly actions: CardActions;
  readonly titles: TitleTargets;
  readonly controller: CardActionsController<HTMLElement>;
  readonly cardMenu: CardMenuController<HTMLElement>;
  /** What the palette's commands on a card run, so they behave as the card's own controls. */
  readonly palette: Pick<
    CardActionsController<HTMLElement>,
    "requestDelete" | "requestEmptyTrash" | "beginRename" | "useTemplate"
  >;
  /** The browser modules of the shell tools (shell-common/shellToolsController.ts). */
  readonly toolFiles: ShellToolFiles;
  /** Starts the card menu and the card actions, and draws the open card menu; returns the stop. */
  readonly start: () => Stop;
}

/** The shell actions over `sources`; the card menu's Open zooms in through the stage controller. */
export function createShellActions(sources: ShellActionSources): ShellActions {
  const { context, host, panel, stage, announce } = sources;
  const { store } = context;
  const menuButtons = new Map<CardId, HTMLElement>();

  const cardMenu = createCardMenuController<HTMLElement>(context, {
    anchor: (id) => {
      const button = menuButtons.get(id);
      return button?.isConnected ? { opener: button, trigger: "button" } : undefined;
    },
  });
  const controller = createCardActionsController<HTMLElement>(context, {
    panel,
    stage: sources.stageController,
    drag: sources.drag,
    cardMenu,
    announce,
    page: {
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
    dialogs: sources.dialogs,
    links: { copy: copyText, deepLink: (id) => deepLinkFor(id) },
  });

  const menuActions: CardMenuActions = {
    ...controller,
    share: (id) => void controller.share(id),
  };

  let drawn: { readonly request: MenuRequest; readonly menu: PopupMenu } | null = null;
  /**
   * Draws the card menu the controller has open (spec 05-shell §3), and takes down one it closed.
   */
  const drawMenu = () => {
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
        watches: sources.watches?.get() ?? EMPTY_WATCHES,
        shareOpens: controller.shareTool() === "ui.share.open",
      },
      menuActions,
    );
    if (!model) {
      cardMenu.close();
      return;
    }
    const entries = model.entries.map((entry) =>
      entry.kind === "item" && entry.iconRef ? { ...entry, icon: entry.iconRef } : entry,
    );
    const { opener } = request;
    const button = request.trigger === "button";
    if (button) {
      opener.setAttribute("aria-expanded", "true");
      opener.setAttribute("aria-controls", CARD_MENU_ID);
    }
    const menu = openPopupMenu({
      id: CARD_MENU_ID,
      label: model.label,
      entries,
      anchor: request.at ?? opener,
      opener,
      initialFocus: request.focusLast ? "last" : "first",
      host,
      resolver: sources.iconResolver,
      returnFocus: () => {
        if (opener.isConnected) opener.focus();
        if (!opener.isConnected || nothingFocused()) stage.focusHeading();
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

  return {
    actions: {
      openMenu: controller.openMenu,
      bindMenuButton: (id, button) => {
        menuButtons.set(id, button);
        return () => {
          if (menuButtons.get(id) === button) menuButtons.delete(id);
        };
      },
      add: controller.add,
      requestDelete: controller.requestDelete,
      share: controller.shareButton,
      shareTool: controller.shareTool,
    },
    titles: { bind: (id, title) => controller.bindTitle(id, () => title) },
    controller,
    cardMenu,
    palette: {
      requestDelete: controller.requestDelete,
      requestEmptyTrash: controller.requestEmptyTrash,
      beginRename: controller.beginRename,
      useTemplate: controller.useTemplate,
    },
    toolFiles: {
      pickImport: () => pickTextFile(".json,application/json"),
      download: downloadFile,
      pick: () => pickFile(),
    },
    start: () => {
      const stops = [cardMenu.start(), controller.start(), cardMenu.subscribe(drawMenu)];
      return () => {
        for (const stop of stops.reverse()) stop();
        cardMenu.close();
        const was = drawn;
        drawn = null;
        was?.menu.close();
        menuButtons.clear();
      };
    },
  };
}
