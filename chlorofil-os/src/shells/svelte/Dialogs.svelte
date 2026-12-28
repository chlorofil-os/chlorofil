<script lang="ts">
  /**
   * The Svelte shell's dialogs, drawn from the dialog queue's controller
   * (shell-common/dialogController.ts) as the React shell draws them: the delete and Empty trash
   * confirmations (spec 05-shell §4.6), the import's confirmation (with more than one workspace,
   * "Import as new workspace" or "Replace current workspace", decision 108) and failure notice
   * (spec 06-persistence-sync §3), the copy-link fallback and the Share dialog (§9.3), Settings
   * (spec 05-shell §4.4), History (spec 07-commands §7.3), the inbox and the Notifications
   * settings sheet (spec 05-shell §5.3), the card picker (Move / Copy / Link, §4.5, §4.9,
   * 04-facts-query §6), the conflict dialog (06-persistence-sync §7) and the registry's
   * confirmation (07-commands §4, answered through `answerConfirm`); and Manage workspaces, which
   * the workspace menu opens (`manageWorkspaces`). Each mounts while its slot is open, keyed by its
   * request, and closing it closes the slot; the answers go back to the controller. The empty
   * tenant dialog (`EmptyTenantDialog`, decision 319) follows the workspaces root state instead.
   */
  import { controllerState } from "@/bindings/svelte";
  import { deleteConfirm } from "@/shell-common/dialogs";
  import { emptyTrashConfirm } from "@/shell-common/strings";
  import { requestKeys } from "@/shell-common/dialogParts";
  import { useTrashCounts } from "./dialogs.svelte";
  import { valueCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import CardPicker from "./CardPicker.svelte";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import ConflictDialog from "./ConflictDialog.svelte";
  import EmptyTenantDialog from "./EmptyTenantDialog.svelte";
  import HistoryDialog from "./HistoryDialog.svelte";
  import ImportDialog from "./ImportDialog.svelte";
  import InboxDialog from "./InboxDialog.svelte";
  import ManageWorkspacesDialog from "./ManageWorkspacesDialog.svelte";
  import NoticeDialog from "./NoticeDialog.svelte";
  import NotificationSettings from "./NotificationSettings.svelte";
  import SettingsDialog from "./SettingsDialog.svelte";
  import ShareDialog from "./ShareDialog.svelte";
  import ShareFallbackDialog from "./ShareFallbackDialog.svelte";
  import ToolConfirmDialog from "./ToolConfirmDialog.svelte";

  let { shell }: { shell: SvelteShell } = $props();
  const { dialogs, context, share } = shell;
  const { strings } = context.config;
  const snapshot = controllerState(dialogs);
  const open = $derived(snapshot.current);
  const inbox = controllerState(shell.inbox, (now) => now.model);
  const managing = valueCurrent(shell.manageWorkspaces);
  const trash = useTrashCounts(shell);
  const notifications = $derived(open.sheet === "notifications" ? shell.notifications() : null);
  const seenKinds = () => inbox.current?.get().items.map((n) => n.kind) ?? [];
  const closeManage = () => shell.manageWorkspaces.set(null);
  const confirmKey = requestKeys();
</script>

{#if open.delete}
  {@const pending = open.delete}
  {#key pending.id}
    <ConfirmDialog
      destructive={pending.permanent}
      {...deleteConfirm(strings, pending)}
      cancelLabel={strings.cancel}
      oncancel={() => dialogs.close("delete")}
      onconfirm={() => dialogs.confirmDelete(pending)}
    />
  {/key}
{/if}
{#if open.emptyTrash}
  <ConfirmDialog
    destructive
    {...emptyTrashConfirm(strings, trash.current.n, trash.current.links)}
    cancelLabel={strings.cancel}
    oncancel={() => dialogs.close("emptyTrash")}
    onconfirm={() => dialogs.confirmEmptyTrash()}
  />
{/if}
{#if open.import}
  {@const pending = open.import}
  <ImportDialog
    {pending}
    {strings}
    hasDirectory={shell.workspaces !== null}
    oncancel={() => dialogs.close("import")}
    onconfirm={(into) => dialogs.confirmImport(pending, into)}
  />
{/if}
{#if open.importError !== null}
  <NoticeDialog
    title={strings.importFailed}
    message={open.importError}
    closeLabel={strings.close}
    onclose={() => dialogs.close("importError")}
  />
{/if}
{#if open.shareFallback}
  {#key open.shareFallback}
    <ShareFallbackDialog
      url={open.shareFallback}
      {strings}
      onclose={() => dialogs.close("shareFallback")}
    />
  {/key}
{/if}
{#if open.share && share}
  {#key open.share}
    <ShareDialog {shell} {share} cardId={open.share} onclose={() => dialogs.close("share")} />
  {/key}
{/if}
{#if open.settings}
  {#key open.settings}
    <SettingsDialog {shell} cardId={open.settings} onclose={() => dialogs.close("settings")} />
  {/key}
{/if}
{#if open.history}
  {#key open.history}
    <HistoryDialog {shell} cardId={open.history} onclose={() => dialogs.close("history")} />
  {/key}
{/if}
{#if inbox.current && open.sheet === "inbox"}
  <InboxDialog {shell} inbox={inbox.current} onclose={() => dialogs.close("sheet", "inbox")} />
{/if}
{#if notifications}
  <NotificationSettings
    {shell}
    api={notifications}
    seenKinds={seenKinds()}
    onclose={() => dialogs.close("sheet", "notifications")}
  />
{/if}
{#if open.picker}
  {#key open.picker.key}
    <CardPicker {shell} request={open.picker} onclose={() => dialogs.close("picker")} />
  {/key}
{/if}
{#if open.conflicts}
  <ConflictDialog {shell} onclose={() => dialogs.close("conflicts")} />
{/if}
{#if managing.current}
  {#key managing.current}
    <ManageWorkspacesDialog {shell} create={managing.current === "create"} onclose={closeManage} />
  {/key}
{/if}
{#if open.confirm}
  {#key confirmKey(open.confirm)}
    <ToolConfirmDialog {shell} request={open.confirm} onanswer={dialogs.answerConfirm} />
  {/key}
{/if}
<EmptyTenantDialog {shell} />
