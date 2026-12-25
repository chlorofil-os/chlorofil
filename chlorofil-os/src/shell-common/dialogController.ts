/**
 * The dialog queue's controller (spec 05-shell §4.4–§4.6, §5, 06-persistence-sync §3, §7, §9.3,
 * 07-commands §4, plan decisions 222, 229), for every shell: which of the shell's dialogs is open
 * and with what request, one slot each (the delete and Empty trash confirmations, the import's
 * confirmation and failure notice, the copy-link fallback, Share, Settings, History, the card
 * picker, the conflict dialog, the inbox or Notifications settings sheet and the registry's
 * confirmation). Opening a slot that is open replaces its request. The confirmations' answers run
 * here: Delete through the card actions' `remove`, Empty trash as `workspace.trash.empty`, the
 * import through the shell tools' `runImport`. While started, the controller is the command
 * registry's confirm handler: one request at a time, a newer one declines the open one, a stop
 * declines it, and the call's signal aborting closes it unanswered (decision 307). Each shell draws the open slots and reports a dialog it closed (`close`).
 */
import {
  type CallerKind,
  callerKind,
  type CardId,
  type ConfirmAnswer,
  type ConfirmRequest,
  type JsonValue,
} from "@/core";
import { callUi, type Controller, createController, type ShellContext } from "./controller";
import type { CardActionDialogs } from "./cardActionsController";
import type { PendingDelete, PendingImport } from "./dialogs";
import type { ShellToolDialogs } from "./shellToolsController";
import type { PickerRequest } from "./tools/ui";

/** The card picker's request; `key` is new on every open, so a shell redraws it from scratch. */
export type PickerDialog = PickerRequest & { readonly key: number };

/** The sheets behind the bell and the workspace menu (spec 05-shell §5). */
export type SheetName = "inbox" | "notifications";

/** What is open: null (or false) for a closed slot. */
export interface DialogSnapshot {
  /** The delete confirmation (spec 05-shell §4.6). */
  readonly delete: PendingDelete | null;
  /** The Empty trash confirmation (spec 05-shell §4.6). */
  readonly emptyTrash: boolean;
  /** The import's confirmation (spec 06-persistence-sync §3). */
  readonly import: PendingImport | null;
  /** The "Import failed" notice's message. */
  readonly importError: string | null;
  /** The link the copy-link fallback shows (spec 06-persistence-sync §9.3). */
  readonly shareFallback: string | null;
  /** The card of the Share dialog (L4, spec 06-persistence-sync §9.3). */
  readonly share: CardId | null;
  /** The card of the Settings dialog (spec 05-shell §4.4). */
  readonly settings: CardId | null;
  /** The card of the History dialog (spec 07-commands §7.3). */
  readonly history: CardId | null;
  /** The card picker (spec 05-shell §4.5, 04-facts-query §6). */
  readonly picker: PickerDialog | null;
  /** The conflict dialog (spec 06-persistence-sync §7). */
  readonly conflicts: boolean;
  /** The inbox or the Notifications settings sheet. */
  readonly sheet: SheetName | null;
  /** The registry's confirmation waiting for its answer (spec 07-commands §4). */
  readonly confirm: ConfirmRequest | null;
}

/** A slot of the snapshot. */
export type DialogSlot = keyof DialogSnapshot;

export interface DialogOptions {
  /** Deletes a confirmed card (the card actions' `remove`). */
  readonly remove: (id: CardId) => void;
  /** Imports a confirmed file (the shell tools' `runImport`). */
  readonly runImport: (file: JsonValue, into?: "new" | "current") => void;
}

export interface DialogController extends Controller<DialogSnapshot> {
  readonly showDelete: (pending: PendingDelete) => void;
  readonly showEmptyTrash: () => void;
  readonly showImport: (pending: PendingImport) => void;
  readonly showImportError: (message: string) => void;
  readonly showShareFallback: (url: string) => void;
  readonly showShare: (id: CardId) => void;
  readonly showSettings: (id: CardId) => void;
  readonly showHistory: (id: CardId) => void;
  readonly showPicker: (request: PickerRequest) => void;
  readonly showConflicts: () => void;
  readonly showSheet: (name: SheetName) => void;
  /**
   * Closes `slot`; with `which`, only while the slot still holds it (a shell reporting a dialog it
   * drew for an older request closes nothing newer). Closing the registry's confirmation declines
   * it.
   */
  readonly close: <K extends DialogSlot>(slot: K, which?: DialogSnapshot[K]) => void;
  /** Delete confirmed: closes the dialog, then removes the card. */
  readonly confirmDelete: (pending: PendingDelete) => void;
  /** Empty trash confirmed: closes the dialog, then `workspace.trash.empty`. */
  readonly confirmEmptyTrash: () => void;
  /** The import confirmed, `into` a new workspace or the current one: closes, then imports. */
  readonly confirmImport: (pending: PendingImport, into?: "new" | "current") => void;
  /** Answers the registry's open confirmation and closes it. */
  readonly answerConfirm: (confirmed: ConfirmAnswer) => void;
  /** Declines the open confirmation when a caller of `kind` asked for it (spec 08-assistant §2). */
  readonly declineConfirm: (kind: CallerKind) => void;
}

/** Nothing open. */
export const NO_DIALOGS: DialogSnapshot = {
  delete: null,
  emptyTrash: false,
  import: null,
  importError: null,
  shareFallback: null,
  share: null,
  settings: null,
  history: null,
  picker: null,
  conflicts: false,
  sheet: null,
  confirm: null,
};

/** The value of a closed `slot`. */
function closedValue<K extends DialogSlot>(slot: K): DialogSnapshot[K] {
  return NO_DIALOGS[slot];
}

export function createDialogController(
  shell: ShellContext,
  options: DialogOptions,
): DialogController {
  let answer: ((confirmed: ConfirmAnswer) => void) | null = null;
  let pickerKey = 0;

  const { controller, state } = createController<DialogSnapshot>(NO_DIALOGS, () => {
    shell.registry.setConfirmHandler(
      (request, options) =>
        new Promise<ConfirmAnswer>((resolve) => {
          const signal = options?.signal;
          if (signal?.aborted) {
            resolve(false);
            return;
          }
          settleConfirm(false);
          answer = resolve;
          set("confirm", request);
          signal?.addEventListener(
            "abort",
            () => {
              if (state.get().confirm === request) settleConfirm(false);
            },
            { once: true },
          );
        }),
    );
    return () => {
      shell.registry.setConfirmHandler(null);
      settleConfirm(false);
    };
  });

  function set<K extends DialogSlot>(slot: K, value: DialogSnapshot[K]): void {
    state.update((current) => (current[slot] === value ? current : { ...current, [slot]: value }));
  }

  /** Answers the open confirmation (if any) and closes its slot. */
  function settleConfirm(confirmed: ConfirmAnswer): void {
    const resolve = answer;
    answer = null;
    set("confirm", null);
    resolve?.(confirmed);
  }

  const close: DialogController["close"] = (slot, which) => {
    const current = state.get()[slot];
    if (which !== undefined && current !== which) return;
    if (slot === "confirm") settleConfirm(false);
    else set(slot, closedValue(slot));
  };

  return {
    ...controller,
    showDelete: (pending) => set("delete", pending),
    showEmptyTrash: () => set("emptyTrash", true),
    showImport: (pending) => set("import", pending),
    showImportError: (message) => set("importError", message),
    showShareFallback: (url) => set("shareFallback", url),
    showShare: (id) => set("share", id),
    showSettings: (id) => set("settings", id),
    showHistory: (id) => set("history", id),
    showPicker: (request) => set("picker", { ...request, key: (pickerKey += 1) }),
    showConflicts: () => set("conflicts", true),
    showSheet: (name) => set("sheet", name),
    close,
    confirmDelete: (pending) => {
      close("delete", pending);
      options.remove(pending.id);
    },
    confirmEmptyTrash: () => {
      close("emptyTrash");
      void callUi(shell, "workspace.trash.empty");
    },
    confirmImport: (pending, into) => {
      close("import", pending);
      options.runImport(pending.file, into);
    },
    answerConfirm: (confirmed) => settleConfirm(confirmed),
    declineConfirm: (kind) => {
      const open = state.get().confirm;
      if (open && callerKind(open.caller) === kind) settleConfirm(false);
    },
  };
}

/**
 * The dialogs the card actions open (shell-common/cardActionsController.ts), as `dialogs` slots.
 */
export function cardActionDialogs(dialogs: DialogController): CardActionDialogs {
  return {
    confirmDelete: dialogs.showDelete,
    emptyTrash: dialogs.showEmptyTrash,
    shareFallback: dialogs.showShareFallback,
    history: dialogs.showHistory,
  };
}

/** The dialogs the shell tools open (shell-common/shellToolsController.ts), as `dialogs` slots. */
export function shellToolDialogs(dialogs: DialogController): ShellToolDialogs {
  return {
    settings: dialogs.showSettings,
    picker: dialogs.showPicker,
    confirmImport: dialogs.showImport,
    importFailed: dialogs.showImportError,
    share: dialogs.showShare,
  };
}

/** A dialog an imperative shell drew for a slot. */
export interface DrawnDialog {
  /** Takes the dialog down (the controller closed its slot or replaced its request). */
  readonly close: () => void;
  /** `listener` runs once the dialog closed, whoever closed it. */
  readonly whenClosed: (listener: () => void) => void;
}

/**
 * How an imperative shell draws a slot: the open value in, the dialog out (null when it cannot be
 * drawn, which closes the slot).
 */
export type DialogDrawers = {
  readonly [K in DialogSlot]?: (
    value: Exclude<DialogSnapshot[K], null | false>,
  ) => DrawnDialog | null;
};

/**
 * Keeps an imperative shell's dialogs in step with `dialogs` (the Web Components shell): a slot
 * that opens or changes its request is drawn by its drawer (the dialog of an older request is taken
 * down first), a slot that closes takes its dialog down, and a dialog the user closed closes its
 * slot. Returns the stop, which takes every drawn dialog down.
 */
export function drawDialogs(dialogs: DialogController, drawers: DialogDrawers): () => void {
  const drawn = new Map<DialogSlot, { readonly value: unknown; readonly dialog: DrawnDialog }>();
  const slots = Object.keys(drawers) as DialogSlot[];

  const drawSlot = (slot: DialogSlot): void => {
    const value: unknown = dialogs.snapshot()[slot];
    const was = drawn.get(slot);
    if (was ? was.value === value : value === null || value === false) return;
    drawn.delete(slot);
    was?.dialog.close();
    if (value === null || value === false) return;
    const draw = drawers[slot] as ((open: unknown) => DrawnDialog | null) | undefined;
    const dialog = draw?.(value) ?? null;
    if (!dialog) {
      dialogs.close(slot, value as DialogSnapshot[typeof slot]);
      return;
    }
    drawn.set(slot, { value, dialog });
    dialog.whenClosed(() => {
      if (drawn.get(slot)?.dialog !== dialog) return;
      drawn.delete(slot);
      dialogs.close(slot, value as DialogSnapshot[typeof slot]);
    });
  };
  const update = () => {
    for (const slot of slots) drawSlot(slot);
  };

  update();
  const off = dialogs.subscribe(update);
  return () => {
    off();
    const open = [...drawn.values()];
    drawn.clear();
    for (const { dialog } of open) dialog.close();
  };
}
