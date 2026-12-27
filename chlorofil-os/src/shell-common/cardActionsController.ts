/**
 * The card actions' controller (spec 05-shell §4.1 – §4.6, 07-commands §4, plan decisions 222,
 * 229): what a card's toolbar, tiles, titles and menu ask of the shell, written once for every
 * shell. Every change is a registry call with caller `ui`; the controller adds the flows around
 * them: Delete (asks when `deleteRequest` says so, then moves focus to a neighbour), Share (copy
 * link with the fallback dialog, or the Share dialog at L4), Plus (the added card's tile takes
 * focus with its title in edit mode), the titles on screen as the targets of
 * `ui.card.beginRename`, and the card menu's entry points. Dialogs are still the shell's
 * (`CardActionDialogs`), DOM focus is too (`CardActionsPage`). The snapshot is whether Share
 * opens the Share dialog.
 */
import {
  type CardId,
  isPlainObject,
  type JsonObject,
  LINK_TYPE,
  type PanelView,
  type RefusalCode,
  refusalOfResult,
  type ToolCall,
} from "@/core";
import { createdId } from "./announce";
import type { DragController } from "./dragController";
import {
  callUi,
  type Controller,
  createController,
  type ShellContext,
  type Stop,
} from "./controller";
import { type AddEntry, deleteToolFor, toolReason } from "./controls";
import { deleteNeighbour, deleteRequest, type PendingDelete } from "./dialogs";
import type { ZoomTo } from "./dragReturn";
import { addFromFile } from "./files";
import type { CardMenuController, CardMenuRequest } from "./menuController";
import { ADDING_TOOLS, type NewCard, pendingNewCard, takeControlAdd } from "./reveal";
import type { ShellConfig } from "./strings";
import type { BeforeDelete } from "./tabsLayout";
import type { PickerRequest } from "./tools/ui";

/** An editable title on screen (spec 05-shell §4.3). */
export interface TitleHandle {
  /** Enters edit mode; false when the title is not editable now. */
  readonly startEditing: () => unknown;
}

/** A bound title: its handle while it is on screen, else null. */
export type TitleTarget = () => TitleHandle | null | undefined;

/** Where the shell moves keyboard focus around an add or a delete. */
export interface CardActionsPage {
  /** Runs `run` once the shell has rendered the change (the next animation frame). */
  readonly frame: (run: () => void) => void;
  /** Whether nothing holds keyboard focus. */
  readonly focusLost: () => boolean;
  readonly focusHeading: () => void;
  /** After a delete: focus to the tile of the sibling `id`; false when it shows none. */
  readonly focusNeighbour: (id: CardId) => boolean;
  /** After an add: focus to the tile of the new card `id`; false when it shows none. */
  readonly focusAdded: (id: CardId) => boolean;
  /** After an add one level deeper: focus to the new card's icon in its parent's tile. */
  readonly focusAddedIcon: (id: CardId) => boolean;
}

/** The dialogs the actions open, each drawn by the shell. */
export interface CardActionDialogs {
  /** The delete confirmation (spec 05-shell §4.6); the shell calls `remove` when confirmed. */
  readonly confirmDelete: (pending: PendingDelete) => void;
  /** The Empty trash confirmation (spec 05-shell §4.6). */
  readonly emptyTrash: () => void;
  /**
   * The link to copy by hand, when the clipboard is unavailable (spec 06-persistence-sync §9.3).
   */
  readonly shareFallback: (url: string) => void;
  /** The card's History dialog (spec 07-commands §7.3). */
  readonly history: (id: CardId) => void;
}

export interface CardActionsOptions<O> {
  /** The navigation panel's view: a floating panel hides before a rename. */
  readonly panel: { readonly get: () => Pick<PanelView, "floating"> };
  /** Open, Zoom out and Navigate (shell-common/stageController.ts). */
  readonly stage: {
    readonly open: (id: CardId) => void;
    readonly zoomOut: () => void;
    readonly navigate: ZoomTo;
  };
  readonly drag: DragController;
  readonly cardMenu: CardMenuController<O>;
  /** The polite live region (spec 05-shell §6.1). */
  readonly announce: (text: string) => void;
  readonly page: CardActionsPage;
  readonly dialogs: CardActionDialogs;
  /** The clipboard and the deep link of a card (browser modules). */
  readonly links: {
    readonly copy: (text: string) => Promise<boolean>;
    readonly deepLink: (id: CardId) => string;
  };
}

/**
 * What a card can ask the shell to do, and how the shell presents cards (`config`). Every action
 * is a command-registry call with caller `ui` (spec 05-shell §4.1, 07-commands §4); `reason` is
 * the registry's `canCall`.
 */
export interface CardActions<O> {
  /** The shell options' chrome and wording (spec 05-shell §1.2, §4.1). */
  readonly config: ShellConfig;
  /**
   * Why the tool would refuse the call (its `canCall` refusal in the app's words,
   * `strings.refusals`), or `null` when it would accept it. Drives the disabled state (spec
   * 05-shell §4.1); a control disabled for now shows the string as its tooltip and
   * `aria-description` (decision 67).
   */
  readonly reason: (tool: string, args: JsonObject) => string | null;
  /**
   * The code of that refusal, or undefined when the call would be accepted: a permanent placement
   * code leaves the control out (decision 95, shell-common/controls `isHidden`).
   */
  readonly code: (tool: string, args: JsonObject) => RefusalCode | undefined;
  /** `workspace.nav.focus`. */
  readonly focus: (id: CardId) => void;
  /**
   * Open from a tile or the card menu (spec 05-shell §2.1): `workspace.nav.focus` with `open` on
   * the card (refused `notResizable` when it cannot resize, spec 05-shell §4.8), or for a link
   * card on its target (spec 04-facts-query §6; a broken link opens itself).
   */
  readonly open: (id: CardId) => void;
  /** `workspace.nav.zoomOut`, as a zoom view transition. */
  readonly zoomOut: () => void;
  /**
   * `workspace.nav.focus` on `id` as a zoom view transition: the breadcrumb and the quick
   * switcher. With `change`, that runs as the zoom's focus change instead (a drag's return from a
   * spring zoom, decision 194; dragReturn.ts `ZoomTo`).
   */
  readonly navigate: ZoomTo;
  /**
   * `workspace.card.create` of `type` (default: the parent type's default child type); the new
   * card's tile then takes focus with its title in edit mode (spec 05-shell §4.2).
   */
  readonly addChild: (parentId: CardId, type?: string) => void;
  /**
   * `workspace.template.use` of `templateId` under `parentId`; the copy's tile then takes focus
   * with its title in edit mode, as for `addChild` (spec 05-shell §4.2).
   */
  readonly useTemplate: (templateId: CardId, parentId: CardId) => void;
  /**
   * `ui.file.add` of `type` under `parentId` (decision 164): picks and uploads a file, then adds
   * the card; a refusal is a warning toast.
   */
  readonly addFromFile: (parentId: CardId, type: string) => void;
  /**
   * Plus's entry (spec 05-shell §4.2): the link picker, a file, a template or a type. `onAdded`
   * runs with the id of the card it added, for the picker once a card is chosen; a refused or
   * cancelled add never runs it.
   */
  readonly add: (parentId: CardId, entry: AddEntry, onAdded?: (id: CardId) => void) => void;
  /** `workspace.card.rename`. */
  readonly rename: (id: CardId, title: string) => void;
  /** `ui.card.beginRename`, after a floating navigation panel hid. */
  readonly beginRename: (id: CardId) => void;
  /**
   * Confirmation dialog when needed (spec 05-shell §4.6), then workspace.card.delete; with a
   * trash, workspace.card.trash without a dialog. `before` (a closing tab's neighbour activation,
   * spec 03-views §3.1) runs just before the delete, never when it is cancelled.
   */
  readonly requestDelete: (id: CardId, before?: BeforeDelete) => void;
  /** The Empty trash dialog, then workspace.trash.empty (spec 05-shell §4.6). */
  readonly requestEmptyTrash: () => void;
  /** workspace.share.copyLink. Resolves false when a fallback dialog was shown instead. */
  readonly share: (id: CardId) => Promise<boolean>;
  /**
   * The Share button (spec 06-persistence-sync §9.3): the Share dialog at L4 (resolves false),
   * else `share`.
   */
  readonly shareButton: (id: CardId) => Promise<boolean>;
  /** What the Share button calls: `ui.share.open` at L4, else `workspace.share.copyLink`. */
  readonly shareTool: () => string;
  /** Copies the card's UUID (Copy card ID in the card menu, `chrome.cardIds`). */
  readonly copyId: (id: CardId) => void;
  /** `ui.share.open`. */
  readonly openShare: (id: CardId) => void;
  /** Drag and drop of cards (spec 03-views §4). */
  readonly drag: DragController;
  /**
   * `ui.movePicker.open`, `ui.copyPicker.open` or `ui.linkPicker.open` (spec 05-shell §4.5,
   * 04-facts-query §6).
   */
  readonly openPicker: (request: PickerRequest) => void;
  /** `workspace.card.copy` beside the card (spec 05-shell §4.9). */
  readonly duplicate: (id: CardId) => void;
  /** Makes the card's editable title the target of `ui.card.beginRename`; returns the unbind. */
  readonly bindTitle: (id: CardId, title: TitleTarget) => Stop;
  /**
   * `ui.cardMenu.open` from one of its entry points (spec 05-shell §3); the same one again closes
   * it.
   */
  readonly openMenu: (request: CardMenuRequest<O>) => void;
  /** The card menu's controller: the open menu, read by the `⋮` buttons' `aria-expanded`. */
  readonly cardMenu: CardMenuController<O>;
  /** Closes the card menu without moving focus (its opener is gone, e.g. a hidden panel row). */
  readonly closeMenu: () => void;
  /** `ui.settings.open` (spec 05-shell §4.4). */
  readonly openSettings: (id: CardId) => void;
  /** The card's History dialog (spec 07-commands §7.3). */
  readonly openHistory: (id: CardId) => void;
}

export interface CardActionsSnapshot {
  /**
   * Whether Share opens the Share dialog (`ui.share.open` is registered: an L4 backend, spec
   * 06-persistence-sync §9.3); otherwise Share and the card menu copy the link.
   */
  readonly shareOpens: boolean;
}

/** The actions with what the shell itself calls on them. */
export interface CardActionsController<O> extends CardActions<O>, Controller<CardActionsSnapshot> {
  /**
   * The delete after its confirmation: `workspace.card.delete` or `.trash`, then focus to the
   * next sibling's tile, else the previous one's, else (when lost) the stage heading (spec
   * 05-shell §3).
   */
  readonly remove: (id: CardId) => void;
  /**
   * `ui.card.beginRename`'s check: a title of the card is on screen, or the card was just added.
   */
  readonly hasTitle: (id: CardId) => boolean;
  /**
   * `ui.card.beginRename`'s hook: the card's title enters edit mode; a card just added whose title
   * is not on screen yet is renamed when it is revealed. False when neither applies.
   */
  readonly startRename: (id: CardId) => boolean;
  /**
   * A finished registry call. True when it was a `ui` call of an adding tool: the card it added
   * is revealed on the next frame when Plus or a recommended action asked for it, a rename was
   * asked for it, or focus was lost (spec 05-shell §4.2); its title enters edit mode only for
   * Plus, a recommended action or the asked rename, a lost-focus reveal moves focus only
   * (decision 271).
   */
  readonly toolCalled: (call: ToolCall) => boolean;
}

/** Plus's link picker: who hears of the link it makes, until another link picker opens. */
interface PickerAdd {
  readonly parentId: CardId;
  readonly onAdded: (id: CardId) => void;
}

/** The card actions of one mounted shell. */
export function createCardActionsController<O>(
  shell: ShellContext,
  options: CardActionsOptions<O>,
): CardActionsController<O> {
  const { store, registry, config } = shell;
  const { strings } = config;
  const { panel, stage, cardMenu, announce, page, dialogs, links } = options;
  const call = (tool: string, args: JsonObject = {}) => callUi(shell, tool, args);
  const titles = new Map<CardId, TitleTarget>();
  let focusNextAdd = false;
  let newCard: NewCard | null = null;

  const shareOpens = () => registry.listTools("ui").some((tool) => tool.name === "ui.share.open");
  const { controller } = createController<CardActionsSnapshot>(
    { shareOpens: shareOpens() },
    (own) => {
      const sync = () => {
        const opens = shareOpens();
        own.update((current) => (current.shareOpens === opens ? current : { shareOpens: opens }));
      };
      sync();
      return registry.onListChanged(sync);
    },
  );

  let requested: { readonly id: CardId; readonly before: BeforeDelete } | null = null;
  const remove = (id: CardId) => {
    const first = requested?.id === id ? requested.before() : undefined;
    requested = null;
    if (!first) {
      removeNow(id);
      return;
    }
    void call(first.tool, first.args).then((result) => {
      if (!result.isError) removeNow(id);
    });
  };
  const removeNow = (id: CardId) => {
    const { tree } = store.getState();
    const neighbour = deleteNeighbour(tree, id);
    void call(deleteToolFor(tree, id), { cardId: id }).then((result) => {
      if (result.isError) return;
      page.frame(() => {
        if (neighbour && page.focusNeighbour(neighbour.id)) return;
        if (page.focusLost()) page.focusHeading();
      });
    });
  };

  const share = async (id: CardId): Promise<boolean> => {
    const result = await call("workspace.share.copyLink", { cardId: id });
    if (!result.isError) {
      announce(strings.linkCopied);
      return true;
    }
    const url = refusalOfResult(result)?.params["url"];
    dialogs.shareFallback(typeof url === "string" ? url : links.deepLink(id));
    return false;
  };
  const openShare = (id: CardId) => void call("ui.share.open", { cardId: id });

  const runAdd = (tool: string, args: JsonObject, onAdded?: (id: CardId) => void) => {
    focusNextAdd = true;
    void call(tool, args).then((result) => {
      const id = result.isError ? undefined : createdId(result.structuredContent);
      if (id !== undefined) onAdded?.(id);
    });
  };
  const addChild = (parentId: CardId, type?: string, onAdded?: (id: CardId) => void) =>
    runAdd(
      "workspace.card.create",
      type === undefined ? { parentId } : { parentId, type },
      onAdded,
    );
  const applyTemplate = (templateId: CardId, parentId: CardId, onAdded?: (id: CardId) => void) =>
    runAdd("workspace.template.use", { templateId, parentId }, onAdded);

  let pickerAdd: PickerAdd | null = null;
  const addThroughPicker = (parentId: CardId, onAdded?: (id: CardId) => void) =>
    void call("ui.linkPicker.open", { parentId }).then((result) => {
      if (!result.isError && onAdded) pickerAdd = { parentId, onAdded };
    });
  const reportPicked = ({ detail, result, args }: ToolCall) => {
    if (!pickerAdd || detail.isError || !isPlainObject(args)) return;
    if (args["type"] !== LINK_TYPE || args["parentId"] !== pickerAdd.parentId) return;
    const { onAdded } = pickerAdd;
    pickerAdd = null;
    const id = createdId(result.structuredContent);
    if (id !== undefined) onAdded(id);
  };

  const pending = (id: CardId) => pendingNewCard(store.getState(), newCard, id);
  const startEditing = (id: CardId): boolean | undefined => {
    const title = titles.get(id)?.();
    return title ? title.startEditing() !== false : undefined;
  };

  /**
   * Focus for a card just added (spec 05-shell §4.2): its tile, with the title in edit mode when
   * `edit` (Plus or an asked rename, decision 271); its icon when it lies one level deeper; else
   * the stage heading. With `tileOnly`, focus moves only to a tile.
   */
  const reveal = (id: CardId, edit: boolean, tileOnly: boolean) => {
    if (page.focusAdded(id)) {
      if (edit) startEditing(id);
      return;
    }
    if (tileOnly) return;
    if (!page.focusAddedIcon(id)) page.focusHeading();
  };

  return {
    ...controller,
    config,
    reason: (tool, args) => toolReason(registry, strings, tool, args),
    code: (tool, args) => {
      const allowed = registry.checkCall(tool, args, "ui");
      return allowed === true ? undefined : allowed.code;
    },
    focus: (id) => void call("workspace.nav.focus", { cardId: id }),
    open: (id) => stage.open(id),
    zoomOut: () => stage.zoomOut(),
    navigate: (id, change) => stage.navigate(id, change),
    addChild,
    useTemplate: applyTemplate,
    addFromFile: (parentId, type) => addFromFile(registry, strings, parentId, type),
    add: (parentId, entry, onAdded) => {
      if (entry.picker) addThroughPicker(parentId, onAdded);
      else if (entry.upload) addFromFile(registry, strings, parentId, entry.type, onAdded);
      else if (entry.templateId !== undefined) applyTemplate(entry.templateId, parentId, onAdded);
      else addChild(parentId, entry.type, onAdded);
    },
    rename: (id, title) => void call("workspace.card.rename", { cardId: id, title }),
    beginRename: (id) => {
      if (panel.get().floating) void call("ui.panel.toggle", { open: false });
      void call("ui.card.beginRename", { cardId: id });
    },
    requestDelete: (id, before) => {
      requested = before ? { id, before } : null;
      const request = deleteRequest(store.getState().tree, id);
      if (request === "now") remove(id);
      else if (request) dialogs.confirmDelete(request);
    },
    requestEmptyTrash: () => dialogs.emptyTrash(),
    share,
    shareButton: (id) => {
      if (!shareOpens()) return share(id);
      openShare(id);
      return Promise.resolve(false);
    },
    shareTool: () => (shareOpens() ? "ui.share.open" : "workspace.share.copyLink"),
    copyId: (id) =>
      void links.copy(id).then((ok) => {
        if (ok) announce(strings.idCopied);
      }),
    openShare,
    drag: options.drag,
    openPicker: (request) => {
      if (request.mode === "link") {
        void call("ui.linkPicker.open", { parentId: request.parentId });
        return;
      }
      const tool = request.mode === "copy" ? "ui.copyPicker.open" : "ui.movePicker.open";
      const many = request.cardIds && request.cardIds.length > 1;
      void call(tool, {
        cardId: request.cardId,
        ...(many ? { cardIds: [...(request.cardIds ?? [])] } : {}),
      });
    },
    duplicate: (id) => void call("workspace.card.copy", { cardId: id }),
    bindTitle: (id, title) => {
      titles.set(id, title);
      return () => {
        if (titles.get(id) === title) titles.delete(id);
      };
    },
    openMenu: (request) => cardMenu.open(request),
    cardMenu,
    closeMenu: () => cardMenu.close(),
    openSettings: (id) => void call("ui.settings.open", { cardId: id }),
    openHistory: (id) => dialogs.history(id),
    remove,
    hasTitle: (id) => !!titles.get(id)?.() || !!pending(id),
    startRename: (id) => {
      const started = startEditing(id);
      if (started !== undefined) return started;
      const added = pending(id);
      if (added) added.rename = true;
      return !!added;
    },
    toolCalled: (toolCall) => {
      const { detail, result } = toolCall;
      if (detail.tool === "ui.linkPicker.open") pickerAdd = null;
      if (!ADDING_TOOLS.has(detail.tool) || detail.caller !== "ui") return false;
      reportPicked(toolCall);
      const fromPlus = takeControlAdd(registry) || focusNextAdd;
      focusNextAdd = false;
      const id = createdId(result.structuredContent);
      if (detail.isError || id === undefined) return true;
      const added: NewCard = { id, rename: false };
      newCard = added;
      page.frame(() => {
        if (newCard === added) newCard = null;
        const lost = page.focusLost();
        const edit = fromPlus || added.rename;
        if (edit || lost) reveal(id, edit, !fromPlus && !lost);
      });
      return true;
    },
  };
}
