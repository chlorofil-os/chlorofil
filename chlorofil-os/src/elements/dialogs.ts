/**
 * The Web Components shell's dialogs: one drawer per slot of the dialog queue
 * (dialogController.ts `drawDialogs`), each a native modal `<dialog>` in the shell's frame.
 */
import { selectTrashItems } from "@/core";
import { nothingFocused } from "@/lib/dom";
import { type DialogDrawers, drawDialogs } from "@/shell-common/dialogController";
import { deleteConfirm, importConfirm } from "@/shell-common/dialogs";
import {
  confirmDialog,
  dialogId,
  type Modal,
  noticeDialog,
  openModal,
  textButton,
} from "@/shell-common/dialog";
import type { ShellModel } from "@/shell-common/shellModel";
import { type ConfirmWording, emptyTrashConfirm, type ShellStrings } from "@/shell-common/strings";
import { h } from "@/shell-common/dom";
import { openSettingsDialog, openShareFallback } from "./cardDialogs";
import type { ChlorofilCard } from "./card";
import { openConflictDialog } from "./conflicts";
import { openToolConfirm } from "./confirm";
import { openInboxSheet, openNotificationSettings } from "./notifications";
import { openPicker } from "./picker";
import { openShareDialog } from "./share";
import { openHistoryDialog } from "./sheets";

/** What the dialogs work with. */
type DialogShell = Pick<
  ShellModel,
  "context" | "dialogs" | "iconResolver" | "inbox" | "notifications" | "resolveConflict" | "share"
>;

/**
 * Draws the open slots of `shell.dialogs` in `host` until the returned stop; the context functions of
 * a Settings view go to `stage`.
 */
export function drawShellDialogs(
  shell: DialogShell,
  host: Element,
  stage: Pick<ChlorofilCard, "viewHost" | "focusHeading">,
): () => void {
  const { context, dialogs, iconResolver, inbox, share } = shell;
  const { store, config } = context;
  const { strings } = config;

  /** The top bar's "N conflicts" button is gone with the last conflict: focus goes to the stage. */
  const openConflicts = () => {
    const modal = openConflictDialog(host, store, strings, shell.resolveConflict);
    modal?.whenClosed(() =>
      requestAnimationFrame(() => {
        if (nothingFocused()) stage.focusHeading();
      }),
    );
    return modal;
  };

  const drawers: DialogDrawers = {
    delete: (request) =>
      confirmDialog(host, deleteConfirm(strings, request), {
        name: "delete",
        cancelLabel: strings.cancel,
        destructive: request.permanent,
        onConfirm: () => dialogs.confirmDelete(request),
      }),
    emptyTrash: () => {
      const items = selectTrashItems(store.getState().tree);
      const links = items.reduce((sum, item) => sum + item.refs, 0);
      return confirmDialog(host, emptyTrashConfirm(strings, items.length, links), {
        name: "empty-trash",
        cancelLabel: strings.cancel,
        destructive: true,
        onConfirm: dialogs.confirmEmptyTrash,
      });
    },
    import: (pending) =>
      importChoice(host, strings, importConfirm(strings, pending), (into) =>
        dialogs.confirmImport(pending, into),
      ),
    importError: (message) =>
      noticeDialog(host, strings.importFailed, message, strings.close, "import-failed"),
    shareFallback: (url) => openShareFallback(host, strings, url),
    share: (cardId) => (share ? openShareDialog(host, context, share, cardId) : null),
    settings: (id) =>
      openSettingsDialog(
        host,
        { ...context, viewHost: (card) => stage.viewHost(card), iconResolver },
        id,
      ),
    history: (id) => openHistoryDialog(host, context, id),
    picker: (request) => openPicker(host, context, iconResolver, request),
    conflicts: openConflicts,
    sheet: (name) => {
      const { model } = inbox.snapshot();
      if (name === "inbox") return model ? openInboxSheet(host, strings, model, inbox) : null;
      const api = shell.notifications();
      if (!api) return null;
      const seen = model?.get().items.map((n) => n.kind) ?? [];
      return openNotificationSettings(host, context, api, seen);
    },
    confirm: (request) => openToolConfirm(host, store, config, request, dialogs.answerConfirm),
  };
  return drawDialogs(dialogs, drawers);
}

/**
 * The import's confirmation with more than one workspace (decision 108): Cancel, "Replace
 * current workspace" and "Import as new workspace" (the default); `choose` runs after it closed.
 */
function importChoice(
  host: Element,
  strings: ShellStrings,
  wording: ConfirmWording,
  choose: (into: "new" | "current") => void,
): Modal {
  const titleId = dialogId("import-title");
  const messageId = dialogId("import-message");
  const cancel = textButton(strings.cancel, "secondary", { "data-dialog-cancel": "" });
  const replace = textButton(strings.importIntoCurrent, "secondary", {
    "data-import-into": "current",
  });
  const asNew = textButton(strings.importIntoNew, "primary", { "data-import-into": "new" });
  const modal = openModal(host, {
    name: "import",
    labelledBy: titleId,
    describedBy: messageId,
    initialFocus: asNew,
    content: [
      h("h2", { id: titleId, class: "text-lg font-semibold text-foreground" }, wording.title),
      h("p", { id: messageId, class: "mt-2 text-sm text-muted-foreground" }, wording.message),
      h("div", { class: "mt-6 flex flex-wrap justify-end gap-2" }, cancel, replace, asNew),
    ],
  });
  cancel.addEventListener("click", modal.close);
  for (const [button, into] of [
    [replace, "current"],
    [asNew, "new"],
  ] as const) {
    button.addEventListener("click", () => {
      modal.close();
      choose(into);
    });
  }
  return modal;
}
