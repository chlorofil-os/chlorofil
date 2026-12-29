/**
 * What a card's toolbar, tiles, titles and menu ask of the shell (spec 05-shell §4). Every change
 * is a registry call with caller `ui`; the controller adds the flows around them.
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
import { type AddEntry, deleteToolFor, refusalCode, toolReason } from "./controls";
import type { DialogController } from "./dialogController";
import { deleteNeighbour, deleteRequest } from "./dialogs";
import type { ZoomTo } from "./dragReturn";
import { addFromFile } from "./files";
import type { CardMenuController, CardMenuRequest } from "./menuController";
import { ADDING_TOOLS, type NewCard, pendingNewCard, takeControlAdd } from "./reveal";
import type { ShellConfig } from "./strings";
import type { BeforeDelete } from "./tabsLayout";
import type { PickerRequest } from "./tools/ui";

/** An editable title on screen. */
interface TitleHandle {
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

type CardActionDialogs = Pick<
  DialogController,
  "showDelete" | "showEmptyTrash" | "showShareFallback" | "showHistory"
>;

interface CardActionsOptions<O> {
  /** The navigation panel's view: a floating panel hides before a rename. */
  readonly panel: { readonly get: () => Pick<PanelView, "floating"> };
  readonly stage: {
    readonly open: (id: CardId) => void;
    readonly zoomOut: () => void;
    readonly navigate: ZoomTo;
  };
  readonly drag: DragController;
  readonly cardMenu: CardMenuController<O>;
  /** The polite live region. */
  readonly announce: (text: string) => void;
  readonly page: CardActionsPage;
  readonly dialogs: CardActionDialogs;
  /** The clipboard and the deep link of a card (browser modules). */
  readonly links: {
    readonly copy: (text: string) => Promise<boolean>;
    readonly deepLink: (id: CardId) => string;
  };
}

/** What a card can ask the shell to do, and how the shell presents cards (`config`). */
export interface CardActions<O> {
  readonly config: ShellConfig;
  /**
   * Why the tool would refuse the call, in the app's words, or `null` when it would accept it. A
   * control disabled for now shows it as its tooltip and `aria-description`.
   */
  readonly reason: (tool: string, args: JsonObject) => string | null;
  /** The code of that refusal: a permanent placement code leaves the control out (`isHidden`). */
  readonly code: (tool: string, args: JsonObject) => RefusalCode | undefined;
  readonly focus: (id: CardId) => void;
  /**
   * Open from a tile or the card menu: `workspace.nav.focus` with `open` on the card (refused when
   * it cannot resize), or for a link card on its target (a broken link opens itself).
   */
  readonly open: (id: CardId) => void;
  /** `workspace.nav.zoomOut`, as a zoom view transition. */
  readonly zoomOut: () => void;
  /**
   * `workspace.nav.focus` on `id` as a zoom view transition. With `change`, that runs as the zoom's
   * focus change instead (a drag's return from a spring zoom).
   */
  readonly navigate: ZoomTo;
  /**
   * `workspace.card.create` of `type` (default: the parent type's default child type); the new
   * card's tile then takes focus with its title in edit mode.
   */
  readonly addChild: (parentId: CardId, type?: string) => void;
  /** `workspace.template.use`; the copy's tile then takes focus as for `addChild`. */
  readonly useTemplate: (templateId: CardId, parentId: CardId) => void;
  /**
   * `ui.file.add` of `type`: picks and uploads a file, then adds the card; a refusal is a warning
   * toast.
   */
  readonly addFromFile: (parentId: CardId, type: string) => void;
  /**
   * Plus's entry: the link picker, a file, a template or a type. `onAdded` runs with the id of the
   * card it added, for the picker once a card is chosen; a refused or cancelled add never runs it.
   */
  readonly add: (parentId: CardId, entry: AddEntry, onAdded?: (id: CardId) => void) => void;
  readonly rename: (id: CardId, title: string) => void;
  /** `ui.card.beginRename`, after a floating navigation panel hid. */
  readonly beginRename: (id: CardId) => void;
  /**
   * Deletes the card, or trashes it, after a confirmation when needed (spec 05-shell §4.6).
   * `before` (a closing tab's neighbour activation) runs just before the delete, never when it is
   * cancelled.
   */
  readonly requestDelete: (id: CardId, before?: BeforeDelete) => void;
  /** The Empty trash dialog, then `workspace.trash.empty`. */
  readonly requestEmptyTrash: () => void;
  /** `workspace.share.copyLink`. Resolves false when a fallback dialog was shown instead. */
  readonly share: (id: CardId) => Promise<boolean>;
  /** The Share button: the Share dialog at L4 (resolves false), else `share`. */
  readonly shareButton: (id: CardId) => Promise<boolean>;
  /** What the Share button calls: `ui.share.open` at L4, else `workspace.share.copyLink`. */
  readonly shareTool: () => string;
  /** Copies the card's UUID. */
  readonly copyId: (id: CardId) => void;
  readonly openShare: (id: CardId) => void;
  readonly drag: DragController;
  readonly openPicker: (request: PickerRequest) => void;
  /** `workspace.card.copy` beside the card. */
  readonly duplicate: (id: CardId) => void;
  /** Makes the card's editable title the target of `ui.card.beginRename`; returns the unbind. */
  readonly bindTitle: (id: CardId, title: TitleTarget) => Stop;
  /** `ui.cardMenu.open` from one of its entry points; the same one again closes it. */
  readonly openMenu: (request: CardMenuRequest<O>) => void;
  /** The open menu, read by the `⋮` buttons' `aria-expanded`. */
  readonly cardMenu: CardMenuController<O>;
  /** Closes the card menu without moving focus (its opener is gone, e.g. a hidden panel row). */
  readonly closeMenu: () => void;
  readonly openSettings: (id: CardId) => void;
  readonly openHistory: (id: CardId) => void;
}

export interface CardActionsSnapshot {
  /**
   * Whether Share opens the Share dialog (`ui.share.open` is registered: an L4 backend); otherwise
   * Share and the card menu copy the link.
   */
  readonly shareOpens: boolean;
}

/** The actions with what the shell itself calls on them. */
export interface CardActionsController<O> extends CardActions<O>, Controller<CardActionsSnapshot> {
  /**
   * The delete after its confirmation, then focus to the next sibling's tile, else the previous
   * one's, else (when lost) the stage heading.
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
   * A finished registry call. True when it was a `ui` call of an adding tool: the card it added is
   * revealed on the next frame when Plus or a recommended action asked for it, a rename was asked
   * for it, or focus was lost. A lost-focus reveal moves focus only; the others also edit the
   * title.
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
    dialogs.showShareFallback(typeof url === "string" ? url : links.deepLink(id));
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
   * `edit`; its icon when it lies one level deeper; else the stage heading. With `tileOnly`, focus
   * moves only to a tile.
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
    code: (tool, args) => refusalCode(registry, tool, args),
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
      else if (request) dialogs.showDelete(request);
    },
    requestEmptyTrash: () => dialogs.showEmptyTrash(),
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
    openHistory: (id) => dialogs.showHistory(id),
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
