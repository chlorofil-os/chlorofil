/**
 * The Web Components shell's dialogs, drawn from the dialog queue's controller
 * (shell-common/dialogController.ts `drawDialogs`): the delete and Empty trash confirmations
 * (spec 05-shell §4.6), the import's confirmation (with more than one workspace, "Import as new
 * workspace" or "Replace current workspace", decision 108) and failure notice (spec
 * 06-persistence-sync §3), the copy-link fallback and the Share dialog (spec 06-persistence-sync
 * §9.3), Settings (spec 05-shell §4.4), History, the card picker (spec 05-shell §4.5,
 * 04-facts-query §6), the inbox and Notifications settings sheets (spec 05-shell §5) and the
 * registry's confirmation (spec 07-commands §4). Each is a native modal `<dialog>` in the shell's
 * frame; the answers go back to the controller.
 */
import { type CardId, type ContextHost, selectTrashItems } from "@/core";
import type { NotificationsApi } from "@/core/browser/services";
import type { ShareApi } from "@/core/browser/shareClient";
import type { ShellContext } from "@/shell-common/controller";
import {
  type DialogController,
  type DialogDrawers,
  drawDialogs,
} from "@/shell-common/dialogController";
import { deleteConfirm, importConfirm, type PendingImport } from "@/shell-common/dialogs";
import {
  confirmDialog,
  dialogId,
  type Modal,
  noticeDialog,
  openModal,
  textButton,
} from "@/shell-common/dialog";
import type { InboxController } from "@/shell-common/inboxController";
import { type ConfirmWording, emptyTrashConfirm, type ShellStrings } from "@/shell-common/strings";
import { h, type IconResolver } from "@/shell-common/dom";
import { openSettingsDialog, openShareFallback } from "./cardDialogs";
import { openConflictDialog } from "./conflicts";
import { openToolConfirm } from "./confirm";
import { openInboxSheet, openNotificationSettings } from "./notifications";
import { openPicker } from "./picker";
import { openShareDialog } from "./share";
import { openHistoryDialog } from "./sheets";

/** What the dialogs work with. */
interface DialogSources {
  readonly context: ShellContext;
  readonly iconResolver: IconResolver | undefined;
  /** Where the dialogs go: the workspace's shadow frame. */
  readonly host: Element;
  readonly dialogs: DialogController;
  /** More than one workspace (decision 108): the import asks where to go. */
  readonly importAsNew: boolean;
  /** Where the context functions of a Settings view go (the stage card's `viewHost`). */
  readonly viewHost: (id: CardId) => ContextHost | undefined;
  /** The adapter's share API at L4 (spec 06-persistence-sync §9.3); null below. */
  readonly share: ShareApi | null;
  /** Settles a listed conflict (spec 06-persistence-sync §7). */
  readonly resolveConflict: (id: CardId, keep: "mine" | "theirs") => void;
  /** The inbox (its model and rules) behind the bell. */
  readonly inbox: InboxController;
  /** The notifications API the settings sheet talks to, while the backend offers one. */
  readonly notifications: () => NotificationsApi | null;
}

/** Draws `sources.dialogs`' open slots until the returned stop. */
export function drawShellDialogs(sources: DialogSources): () => void {
  const { context, host, dialogs, iconResolver } = sources;
  const { store, config } = context;
  const { strings } = config;

  const confirmImport = (pending: PendingImport): Modal => {
    if (sources.importAsNew) {
      return importChoice(host, strings, importConfirm(strings, pending), (into) =>
        dialogs.confirmImport(pending, into),
      );
    }
    return confirmDialog(host, importConfirm(strings, pending), {
      name: "import",
      cancelLabel: strings.cancel,
      onConfirm: () => dialogs.confirmImport(pending),
    });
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
    import: confirmImport,
    importError: (message) =>
      noticeDialog(host, strings.importFailed, message, strings.close, "import-failed"),
    shareFallback: (url) => openShareFallback(host, strings, url),
    share: (cardId) => {
      const { share } = sources;
      return share ? openShareDialog(host, context, share, cardId) : null;
    },
    settings: (id) =>
      openSettingsDialog(host, { ...context, viewHost: sources.viewHost, iconResolver }, id),
    history: (id) => openHistoryDialog(host, context, id),
    picker: (request) => openPicker(host, context, iconResolver, request),
    conflicts: () => openConflictDialog(host, store, strings, sources.resolveConflict),
    sheet: (name) => {
      const { model } = sources.inbox.snapshot();
      if (name === "inbox")
        return model ? openInboxSheet(host, strings, model, sources.inbox) : null;
      const api = sources.notifications();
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
