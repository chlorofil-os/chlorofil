/**
 * The Lit shell's dialogs (spec 05-shell §4.4–§4.9, §5.3, 06-persistence-sync §3, §7, §9.3,
 * 07-commands §4, §7.3), `<chlorofil-lit-dialogs>`, as the Solid shell's `Dialogs`,
 * `ConfirmDialog`, `NoticeDialog`, `ImportDialog`, `ShareFallbackDialog` and
 * `ToolConfirmDialog`: drawn from the dialog queue's controller (shell-common/dialogController.ts)
 * and Manage workspaces (`manageWorkspaces`). The delete and Empty trash confirmations; the
 * import's confirmation (with more than one workspace "Import as new workspace" or "Replace
 * current workspace", decision 108) and failure notice; the copy-link fallback (the link
 * selected in a read-only input); the registry's confirmation (tool, caller, target, and behind
 * "Details" the arguments, strings cut at 200 characters with "Show all"; Cancel declines); and the
 * dialogs with state of their own: Share, Settings, History, the inbox, the Notifications settings,
 * the card picker, the conflicts and Manage workspaces. Each renders while its slot is open, afresh
 * per request (`keyed` by the slot's key), and closing it closes the slot. A dialog whose slot
 * closes takes its exit copy while it is still on the page (`willUpdate`).
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import type { CardNode, ConfirmRequest } from "@/core";
import { ControllerState, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { fieldInput, focusRing, scrollArea } from "@/shell-common/classes";
import type { DialogSnapshot } from "@/shell-common/dialogController";
import { deleteConfirm, importConfirm, type PendingImport } from "@/shell-common/dialogs";
import type { ManageWorkspaces } from "@/shell-common/nativeShell";
import type { InboxSnapshot } from "@/shell-common/inboxController";
import type { InboxModel } from "@/shell-common/notifications";
import { emptyTrashConfirm, type ShellStrings } from "@/shell-common/strings";
import { textButton, toolConfirmText, trashCounts } from "@/shell-common/dialogParts";
import { selectInput } from "@/shell-common/inputEvents";
import { confirmDialog, noticeDialog } from "./dialogState";
import { ShellElement, uniqueId } from "./element";
import type { LitModalDialog } from "./ModalDialog";
import { Listen } from "./reactive";
import type { LitShell } from "./shell";

/** The attribute naming a rendered dialog's slot key. */
const SLOT_ATTR = "data-dialog-slot";

/** One dialog to draw: its key (a new key is a new dialog) and its template. */
interface Shown {
  readonly key: string;
  readonly view: () => unknown;
}

/** Keys of registry confirmations, one per request object. */
const confirmKeys = new WeakMap<ConfirmRequest, number>();
let confirmCount = 0;

function confirmKey(request: ConfirmRequest): string {
  let key = confirmKeys.get(request);
  if (key === undefined) {
    confirmCount += 1;
    key = confirmCount;
    confirmKeys.set(request, key);
  }
  return `confirm:${String(key)}`;
}

export class LitDialogs extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    showAll: { state: true },
  };

  declare shell: LitShell;
  declare showAll: boolean;
  private open: ControllerState<DialogSnapshot> | undefined;
  private inbox: ControllerState<InboxSnapshot, InboxModel | null> | undefined;
  private tree: WorkspaceController<CardNode> | undefined;
  private managing: ManageWorkspaces = null;
  private shownConfirm: ConfirmRequest | null = null;

  constructor() {
    super();
    this.showAll = false;
  }

  override connectedCallback(): void {
    if (!this.open) {
      const shell = this.shell;
      this.open = new ControllerState(this, shell.dialogs);
      this.inbox = new ControllerState(this, shell.inbox, (now) => now.model);
      this.tree = new WorkspaceController(this, shell.context.store, (state) => state.tree);
      new Listen(this, (changed) =>
        shell.manageWorkspaces.subscribe(() => {
          changed();
        }),
      );
      new Listen(this, (changed) => {
        let model: InboxModel | null = null;
        let off: (() => void) | undefined;
        const follow = () => {
          const next = shell.inbox.snapshot().model;
          if (next === model) return;
          off?.();
          model = next;
          off = next?.subscribe(changed);
        };
        follow();
        const offModel = shell.inbox.subscribe(() => {
          follow();
          changed();
        });
        return () => {
          offModel();
          off?.();
        };
      });
    }
    super.connectedCallback();
  }

  protected override willUpdate(): void {
    this.managing = this.shell.manageWorkspaces.get();
    const confirm = this.open?.value.confirm ?? null;
    if (confirm !== this.shownConfirm) {
      this.shownConfirm = confirm;
      this.showAll = false;
    }
    const next = new Set(this.shown().map((dialog) => dialog.key));
    for (const slot of this.querySelectorAll<HTMLElement>(`:scope > [${SLOT_ATTR}]`)) {
      if (next.has(slot.getAttribute(SLOT_ATTR) ?? "")) continue;
      const modal = slot.querySelector<LitModalDialog>("chlorofil-lit-modal");
      const play = modal?.leave();
      if (play) void this.updateComplete.then(play);
    }
  }

  private importDialog(pending: PendingImport, strings: ShellStrings): unknown {
    const { dialogs } = this.shell;
    const wording = importConfirm(strings, pending);
    const cancel = () => {
      dialogs.close("import");
    };
    if (this.shell.workspaces === null) {
      return confirmDialog({
        ...wording,
        cancelLabel: strings.cancel,
        onCancel: cancel,
        onConfirm: () => {
          dialogs.confirmImport(pending, "current");
        },
      });
    }
    const titleId = uniqueId();
    const messageId = uniqueId();
    const content = html`<h2 id=${titleId} class="text-lg font-semibold text-foreground">
        ${wording.title}
      </h2>
      <p id=${messageId} class="mt-2 text-sm text-muted-foreground">${wording.message}</p>
      <div class="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button type="button" class=${textButton()} @click=${cancel}>${strings.cancel}</button>
        <button
          type="button"
          class=${textButton()}
          @click=${() => {
            dialogs.confirmImport(pending, "current");
          }}
        >
          ${strings.importIntoCurrent}
        </button>
        <button
          type="button"
          class=${textButton("primary")}
          @click=${() => {
            dialogs.confirmImport(pending, "new");
          }}
        >
          ${strings.importIntoNew}
        </button>
      </div>`;
    return html`<chlorofil-lit-modal
      .labelledBy=${titleId}
      .describedBy=${messageId}
      .onDismiss=${cancel}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }

  private shareFallback(url: string, strings: ShellStrings): unknown {
    const titleId = uniqueId();
    const noteId = uniqueId();
    const close = () => {
      this.shell.dialogs.close("shareFallback");
    };
    const content = html`<h2 id=${titleId} class="text-lg font-semibold text-foreground">
        ${strings.copyLinkTitle}
      </h2>
      <input
        readonly
        data-share-fallback=""
        aria-label=${strings.linkLabel}
        .value=${url}
        class=${cn(fieldInput, "mt-3 w-full font-mono")}
        @focus=${selectInput}
      />
      <p id=${noteId} class="mt-2 text-sm text-muted-foreground">${strings.linkNote}</p>
      <div class="mt-6 flex justify-end">
        <button type="button" class=${textButton()} @click=${close}>${strings.close}</button>
      </div>`;
    return html`<chlorofil-lit-modal
      .labelledBy=${titleId}
      .describedBy=${noteId}
      .initialFocus=${() => {
        const input = this.querySelector<HTMLInputElement>("[data-share-fallback]");
        input?.select();
        return input;
      }}
      .onDismiss=${close}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }

  private toolConfirm(request: ConfirmRequest, strings: ShellStrings): unknown {
    const { dialogs } = this.shell;
    const text = toolConfirmText(this.shell.context, request);
    const details = html`<details class="mt-3">
      <summary
        class=${cn(
          "w-fit cursor-pointer rounded-sm text-xs text-muted-foreground hover:text-foreground",
          focusRing,
        )}
      >
        ${strings.confirmDetails}
      </summary>
      <pre
        class=${cn(
          "mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-background p-3 font-mono text-xs text-foreground",
          scrollArea,
        )}
      >
${this.showAll ? text.full : text.short}</pre
      >
      ${text.full !== text.short
        ? html`<button
            type="button"
            class=${cn("mt-1 rounded-sm text-xs text-primary hover:underline", focusRing)}
            @click=${() => {
              this.showAll = !this.showAll;
            }}
          >
            ${this.showAll ? strings.showLess : strings.showAll}
          </button>`
        : nothing}
    </details>`;
    const extraActions = request.remember
      ? html`<button
            type="button"
            data-confirm-answer="session"
            class=${textButton()}
            @click=${() => {
              dialogs.answerConfirm("session");
            }}
          >
            ${strings.allowSession}
          </button>
          <button
            type="button"
            data-confirm-answer="always"
            class=${textButton()}
            @click=${() => {
              dialogs.answerConfirm("always");
            }}
          >
            ${strings.allowAlways}
          </button>`
      : undefined;
    return confirmDialog({
      title: text.title,
      message: text.message,
      confirmLabel: strings.allow,
      cancelLabel: strings.cancel,
      confirmAnswer: "once",
      extraActions,
      details,
      onCancel: () => {
        dialogs.answerConfirm(false);
      },
      onConfirm: () => {
        dialogs.answerConfirm(true);
      },
    });
  }

  /** The dialogs open now, in drawing order. */
  private shown(): Shown[] {
    const open = this.open?.value;
    const tree = this.tree?.value;
    if (!open || !tree) return [];
    const shell = this.shell;
    const { dialogs, share } = shell;
    const { strings } = shell.context.config;
    const out: Shown[] = [];
    const pending = open.delete;
    if (pending) {
      out.push({
        key: `delete:${pending.id}`,
        view: () =>
          confirmDialog({
            ...deleteConfirm(strings, pending),
            destructive: pending.permanent,
            cancelLabel: strings.cancel,
            onCancel: () => {
              dialogs.close("delete");
            },
            onConfirm: () => {
              dialogs.confirmDelete(pending);
            },
          }),
      });
    }
    if (open.emptyTrash) {
      const { n, links } = trashCounts(tree);
      out.push({
        key: "emptyTrash",
        view: () =>
          confirmDialog({
            ...emptyTrashConfirm(strings, n, links),
            destructive: true,
            cancelLabel: strings.cancel,
            onCancel: () => {
              dialogs.close("emptyTrash");
            },
            onConfirm: () => {
              dialogs.confirmEmptyTrash();
            },
          }),
      });
    }
    const pendingImport = open.import;
    if (pendingImport) {
      out.push({ key: "import", view: () => this.importDialog(pendingImport, strings) });
    }
    const importError = open.importError;
    if (importError !== null) {
      out.push({
        key: "importError",
        view: () =>
          noticeDialog(strings.importFailed, importError, strings.close, () => {
            dialogs.close("importError");
          }),
      });
    }
    const fallback = open.shareFallback;
    if (fallback) {
      out.push({
        key: `shareFallback:${fallback}`,
        view: () => this.shareFallback(fallback, strings),
      });
    }
    const shareId = share ? open.share : null;
    if (shareId) {
      out.push({
        key: `share:${shareId}`,
        view: () =>
          html`<chlorofil-lit-share-dialog
            .shell=${shell}
            .share=${share}
            .cardId=${shareId}
            .onClose=${() => {
              dialogs.close("share");
            }}
          ></chlorofil-lit-share-dialog>`,
      });
    }
    const settingsId = open.settings;
    if (settingsId) {
      out.push({
        key: `settings:${settingsId}`,
        view: () =>
          html`<chlorofil-lit-settings-dialog
            .shell=${shell}
            .cardId=${settingsId}
            .onClose=${() => {
              dialogs.close("settings");
            }}
          ></chlorofil-lit-settings-dialog>`,
      });
    }
    const historyId = open.history;
    if (historyId) {
      out.push({
        key: `history:${historyId}`,
        view: () =>
          html`<chlorofil-lit-history-dialog
            .shell=${shell}
            .cardId=${historyId}
            .onClose=${() => {
              dialogs.close("history");
            }}
          ></chlorofil-lit-history-dialog>`,
      });
    }
    const inbox = open.sheet === "inbox" ? (this.inbox?.value ?? null) : null;
    if (inbox) {
      out.push({
        key: "inbox",
        view: () =>
          html`<chlorofil-lit-inbox-dialog
            .shell=${shell}
            .inbox=${inbox}
            .onClose=${() => {
              dialogs.close("sheet", "inbox");
            }}
          ></chlorofil-lit-inbox-dialog>`,
      });
    }
    const api = open.sheet === "notifications" ? shell.notifications() : null;
    if (api) {
      const seen = this.inbox?.value?.get().items.map((n) => n.kind) ?? [];
      out.push({
        key: "notifications",
        view: () =>
          html`<chlorofil-lit-notification-settings
            .shell=${shell}
            .api=${api}
            .seenKinds=${seen}
            .onClose=${() => {
              dialogs.close("sheet", "notifications");
            }}
          ></chlorofil-lit-notification-settings>`,
      });
    }
    const picker = open.picker;
    if (picker) {
      out.push({
        key: `picker:${String(picker.key)}`,
        view: () =>
          html`<chlorofil-lit-card-picker
            .shell=${shell}
            .request=${picker}
            .onClose=${() => {
              dialogs.close("picker");
            }}
          ></chlorofil-lit-card-picker>`,
      });
    }
    if (open.conflicts) {
      out.push({
        key: "conflicts",
        view: () =>
          html`<chlorofil-lit-conflict-dialog
            .shell=${shell}
            .onClose=${() => {
              dialogs.close("conflicts");
            }}
          ></chlorofil-lit-conflict-dialog>`,
      });
    }
    const managing = this.managing;
    if (managing) {
      out.push({
        key: `manage:${managing}`,
        view: () =>
          html`<chlorofil-lit-manage-workspaces
            .shell=${shell}
            .create=${managing === "create"}
            .onClose=${() => {
              shell.manageWorkspaces.set(null);
            }}
          ></chlorofil-lit-manage-workspaces>`,
      });
    }
    const confirm = open.confirm;
    if (confirm) {
      out.push({ key: confirmKey(confirm), view: () => this.toolConfirm(confirm, strings) });
    }
    return out;
  }

  protected override render(): TemplateResult {
    return html`${repeat(
      this.shown(),
      (dialog) => dialog.key,
      (dialog) =>
        keyed(
          dialog.key,
          html`<div class="contents" data-dialog-slot=${dialog.key}>${dialog.view()}</div>`,
        ),
    )}`;
  }
}
