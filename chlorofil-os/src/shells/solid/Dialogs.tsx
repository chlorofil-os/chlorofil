/**
 * The Solid shell's dialogs, drawn from the dialog queue's controller
 * (shell-common/dialogController.ts) as the Vue and React shells draw them: the delete and Empty
 * trash confirmations (spec 05-shell §4.6), the import's confirmation (with more than one
 * workspace, "Import as new workspace" or "Replace current workspace", decision 108) and
 * failure notice (spec 06-persistence-sync §3), the copy-link fallback and the Share dialog
 * (§9.3), Settings (spec 05-shell §4.4), History (spec 07-commands §7.3), the Notifications
 * settings sheet (spec 05-shell §5.3), the card picker (Move / Copy / Link, §4.5, §4.9,
 * 04-facts-query §6) and the registry's confirmation (07-commands §4, answered through
 * `answerConfirm`); Manage workspaces, which the workspace menu opens (`manageWorkspaces`); and
 * the empty state of a tenant without workspaces (`EmptyTenantDialog`, decision 319).
 * Each mounts while its slot is open, afresh per request, and closing it closes the slot; the
 * answers go back to the controller.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { useControllerSelect, useControllerSnapshot } from "@/bindings/solid";
import { deleteConfirm } from "@/shell-common/dialogs";
import { emptyTrashConfirm } from "@/shell-common/strings";
import { useTrashCounts } from "./dialogs";
import { Keyed } from "./dom";
import { valueAccessor } from "./reactive";
import type { SolidShell } from "./shell";
import { CardPicker } from "./CardPicker";
import { ConfirmDialog } from "./ConfirmDialog";
import { ConflictDialog } from "./ConflictDialog";
import { HistoryDialog } from "./HistoryDialog";
import { ImportDialog } from "./ImportDialog";
import { InboxDialog } from "./InboxDialog";
import { ManageWorkspacesDialog } from "./ManageWorkspacesDialog";
import { NoticeDialog } from "./NoticeDialog";
import { NotificationSettings } from "./NotificationSettings";
import { SettingsDialog } from "./SettingsDialog";
import { ShareDialog } from "./ShareDialog";
import { ShareFallbackDialog } from "./ShareFallbackDialog";
import { EmptyTenantDialog } from "./Tenancy";
import { ToolConfirmDialog } from "./ToolConfirmDialog";

export function Dialogs(props: { shell: SolidShell }): JSX.Element {
  const { shell } = props;
  const { dialogs, context, share } = shell;
  const { strings } = context.config;
  const open = useControllerSnapshot(dialogs);
  const inbox = useControllerSelect(shell.inbox, (now) => now.model);
  const managing = valueAccessor(shell.manageWorkspaces);
  const trash = useTrashCounts(shell);
  const notifications = () => (open().sheet === "notifications" ? shell.notifications() : null);
  const activeInbox = () => (open().sheet === "inbox" ? inbox() : null);
  const seenKinds = () =>
    inbox()
      ?.get()
      .items.map((n) => n.kind) ?? [];
  return (
    <>
      <Show when={open().delete}>
        {(pending) => (
          <Keyed key={pending().id}>
            {() => (
              <ConfirmDialog
                destructive={pending().permanent}
                {...deleteConfirm(strings, pending())}
                cancelLabel={strings.cancel}
                onCancel={() => {
                  dialogs.close("delete");
                }}
                onConfirm={() => {
                  dialogs.confirmDelete(pending());
                }}
              />
            )}
          </Keyed>
        )}
      </Show>
      <Show when={open().emptyTrash}>
        <ConfirmDialog
          destructive
          {...emptyTrashConfirm(strings, trash().n, trash().links)}
          cancelLabel={strings.cancel}
          onCancel={() => {
            dialogs.close("emptyTrash");
          }}
          onConfirm={() => {
            dialogs.confirmEmptyTrash();
          }}
        />
      </Show>
      <Show when={open().import}>
        {(pending) => (
          <ImportDialog
            pending={pending()}
            strings={strings}
            hasDirectory={shell.workspaces !== null}
            onCancel={() => {
              dialogs.close("import");
            }}
            onConfirm={(into) => {
              dialogs.confirmImport(pending(), into);
            }}
          />
        )}
      </Show>
      <Show when={open().importError !== null}>
        <NoticeDialog
          title={strings.importFailed}
          message={open().importError ?? ""}
          closeLabel={strings.close}
          onClose={() => {
            dialogs.close("importError");
          }}
        />
      </Show>
      <Show when={open().shareFallback}>
        {(url) => (
          <Keyed key={url()}>
            {(shown) => (
              <ShareFallbackDialog
                url={shown}
                strings={strings}
                onClose={() => {
                  dialogs.close("shareFallback");
                }}
              />
            )}
          </Keyed>
        )}
      </Show>
      <Show when={share ? open().share : null}>
        {(cardId) => (
          <Keyed key={cardId()}>
            {(id) =>
              share ? (
                <ShareDialog
                  shell={shell}
                  share={share}
                  cardId={id}
                  onClose={() => {
                    dialogs.close("share");
                  }}
                />
              ) : null
            }
          </Keyed>
        )}
      </Show>
      <Show when={open().settings}>
        {(cardId) => (
          <Keyed key={cardId()}>
            {(id) => (
              <SettingsDialog
                shell={shell}
                cardId={id}
                onClose={() => {
                  dialogs.close("settings");
                }}
              />
            )}
          </Keyed>
        )}
      </Show>
      <Show when={open().history}>
        {(cardId) => (
          <Keyed key={cardId()}>
            {(id) => (
              <HistoryDialog
                shell={shell}
                cardId={id}
                onClose={() => {
                  dialogs.close("history");
                }}
              />
            )}
          </Keyed>
        )}
      </Show>
      <Show when={activeInbox()}>
        {(model) => (
          <InboxDialog
            shell={shell}
            inbox={model()}
            onClose={() => {
              dialogs.close("sheet", "inbox");
            }}
          />
        )}
      </Show>
      <Show when={notifications()}>
        {(api) => (
          <NotificationSettings
            shell={shell}
            api={api()}
            seenKinds={seenKinds()}
            onClose={() => {
              dialogs.close("sheet", "notifications");
            }}
          />
        )}
      </Show>
      <Show when={open().picker}>
        {(request) => (
          <Keyed key={request().key}>
            {() => (
              <CardPicker
                shell={shell}
                request={request()}
                onClose={() => {
                  dialogs.close("picker");
                }}
              />
            )}
          </Keyed>
        )}
      </Show>
      <Show when={open().conflicts}>
        <ConflictDialog
          shell={shell}
          onClose={() => {
            dialogs.close("conflicts");
          }}
        />
      </Show>
      <Show when={managing()}>
        {(mode) => (
          <Keyed key={mode()}>
            {(now) => (
              <ManageWorkspacesDialog
                shell={shell}
                create={now === "create"}
                onClose={() => {
                  shell.manageWorkspaces.set(null);
                }}
              />
            )}
          </Keyed>
        )}
      </Show>
      <Show when={open().confirm} keyed>
        {(request) => (
          <ToolConfirmDialog
            shell={shell}
            request={request}
            onAnswer={(confirmed) => {
              dialogs.answerConfirm(confirmed);
            }}
          />
        )}
      </Show>
      <EmptyTenantDialog shell={shell} />
    </>
  );
}
