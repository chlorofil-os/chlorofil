<script setup lang="ts">
/**
 * The Vue shell's dialogs, drawn from the dialog queue's controller
 * (shell-common/dialogController.ts) as the React shell draws them: the delete and Empty trash
 * confirmations (spec 05-shell §4.6), the import's confirmation (with more than one workspace,
 * "Import as new workspace" or "Replace current workspace", decision 108) and failure notice
 * (spec 06-persistence-sync §3), the copy-link fallback and the Share dialog (§9.3), Settings
 * (spec 05-shell §4.4), History (spec 07-commands §7.3), the inbox and the Notifications settings
 * sheet (spec 05-shell §5.3), the card picker (Move / Copy / Link, §4.5, §4.9, 04-facts-query §6),
 * the conflict dialog (06-persistence-sync §7) and the registry's confirmation (07-commands §4,
 * answered through `answerConfirm`); and Manage workspaces, which the workspace menu opens
 * (`manageWorkspaces`); and, always mounted, the empty tenant dialog (decision 319).
 * Each mounts while its slot is open, keyed by its request, and closing it closes the slot; the
 * answers go back to the controller.
 */
import type { PropType } from "vue";
import { useControllerSelect, useControllerSnapshot } from "@/bindings/vue";
import { deleteConfirm } from "@/shell-common/dialogs";
import { emptyTrashConfirm } from "@/shell-common/strings";
import { requestKeys } from "@/shell-common/dialogParts";
import { useTrashCounts, useValueRef } from "./dialogs";
import type { VueShell } from "./shell";
import CardPicker from "./CardPicker.vue";
import ConfirmDialog from "./ConfirmDialog.vue";
import ConflictDialog from "./ConflictDialog.vue";
import EmptyTenantDialog from "./EmptyTenantDialog.vue";
import HistoryDialog from "./HistoryDialog.vue";
import ImportDialog from "./ImportDialog.vue";
import InboxDialog from "./InboxDialog.vue";
import ManageWorkspacesDialog from "./ManageWorkspacesDialog.vue";
import NoticeDialog from "./NoticeDialog.vue";
import NotificationSettings from "./NotificationSettings.vue";
import SettingsDialog from "./SettingsDialog.vue";
import ShareDialog from "./ShareDialog.vue";
import ShareFallbackDialog from "./ShareFallbackDialog.vue";
import ToolConfirmDialog from "./ToolConfirmDialog.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const { dialogs, context, share } = props.shell;
const { strings } = context.config;
const open = useControllerSnapshot(dialogs);
const inbox = useControllerSelect(props.shell.inbox, (now) => now.model);
const managing = useValueRef(props.shell.manageWorkspaces);
const trash = useTrashCounts(props.shell);
const notifications = () =>
  open.value.sheet === "notifications" ? props.shell.notifications() : null;
const seenKinds = () => inbox.value?.get().items.map((n) => n.kind) ?? [];
const closeManage = () => props.shell.manageWorkspaces.set(null);
const confirmKey = requestKeys();
</script>

<template>
  <ConfirmDialog
    v-if="open.delete"
    :key="open.delete.id"
    :destructive="open.delete.permanent"
    v-bind="deleteConfirm(strings, open.delete)"
    :cancel-label="strings.cancel"
    @cancel="dialogs.close('delete')"
    @confirm="dialogs.confirmDelete(open.delete)"
  />
  <ConfirmDialog
    v-if="open.emptyTrash"
    destructive
    v-bind="emptyTrashConfirm(strings, trash.n, trash.links)"
    :cancel-label="strings.cancel"
    @cancel="dialogs.close('emptyTrash')"
    @confirm="dialogs.confirmEmptyTrash()"
  />
  <ImportDialog
    v-if="open.import"
    :pending="open.import"
    :strings="strings"
    :has-directory="shell.workspaces !== null"
    @cancel="dialogs.close('import')"
    @confirm="dialogs.confirmImport(open.import, $event)"
  />
  <NoticeDialog
    v-if="open.importError !== null"
    :title="strings.importFailed"
    :message="open.importError"
    :close-label="strings.close"
    @close="dialogs.close('importError')"
  />
  <ShareFallbackDialog
    v-if="open.shareFallback"
    :key="open.shareFallback"
    :url="open.shareFallback"
    :strings="strings"
    @close="dialogs.close('shareFallback')"
  />
  <ShareDialog
    v-if="open.share && share"
    :key="open.share"
    :shell="shell"
    :share="share"
    :card-id="open.share"
    @close="dialogs.close('share')"
  />
  <SettingsDialog
    v-if="open.settings"
    :key="open.settings"
    :shell="shell"
    :card-id="open.settings"
    @close="dialogs.close('settings')"
  />
  <HistoryDialog
    v-if="open.history"
    :key="open.history"
    :shell="shell"
    :card-id="open.history"
    @close="dialogs.close('history')"
  />
  <InboxDialog
    v-if="inbox && open.sheet === 'inbox'"
    :shell="shell"
    :inbox="inbox"
    @close="dialogs.close('sheet', 'inbox')"
  />
  <NotificationSettings
    v-if="notifications()"
    :shell="shell"
    :api="notifications()"
    :seen-kinds="seenKinds()"
    @close="dialogs.close('sheet', 'notifications')"
  />
  <CardPicker
    v-if="open.picker"
    :key="open.picker.key"
    :shell="shell"
    :request="open.picker"
    @close="dialogs.close('picker')"
  />
  <ConflictDialog v-if="open.conflicts" :shell="shell" @close="dialogs.close('conflicts')" />
  <ManageWorkspacesDialog
    v-if="managing"
    :key="managing"
    :shell="shell"
    :create="managing === 'create'"
    @close="closeManage"
  />
  <ToolConfirmDialog
    v-if="open.confirm"
    :key="confirmKey(open.confirm)"
    :shell="shell"
    :request="open.confirm"
    @answer="dialogs.answerConfirm"
  />
  <EmptyTenantDialog :shell="shell" />
</template>
