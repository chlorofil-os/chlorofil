<script setup lang="ts">
/**
 * "Manage workspaces…" (spec 05-shell §1.2): the tenant picker, the tabs Workspaces and Members,
 * and one row per workspace. The title form replaces "New workspace…" while open and takes focus;
 * Cancel brings the button back with focus.
 */
import { nextTick, type PropType, ref, useId, watch } from "vue";
import { useControllerSnapshot, useControllerStart } from "@/bindings/vue";
import { cn } from "@/lib/cn";
import {
  dialogTab,
  dialogTabActive,
  dialogTabList,
  fieldInput,
  rootTypeSelect,
  workspaceActiveBadge,
  workspaceRow,
  workspaceRowDelete,
  workspaceRowName,
  workspaceRowRename,
} from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import {
  createManageWorkspacesController,
  MANAGE_TABS,
} from "@/shell-common/manageWorkspacesController";
import { newWorkspaceArgs, rootTypeChoices } from "@/shell-common/workspaces";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import type { VueShell } from "./shell";
import ConfirmDialog from "./ConfirmDialog.vue";
import Icon from "./Icon.vue";
import MembersPanel from "./MembersPanel.vue";
import ModalDialog from "./ModalDialog.vue";
import TenantPicker from "./TenantPicker.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  create: { type: Boolean, default: false },
});
const emit = defineEmits<{ close: [] }>();
const { strings } = props.shell.context.config;
const close = () => emit("close");
const manage = createManageWorkspacesController(props.shell.context, {
  workspaces: props.shell.workspaces,
  create: props.create,
  close,
});
useControllerStart(manage);
const view = useControllerSnapshot(manage);
const rootTypes = rootTypeChoices(props.shell.workspaces, strings);
const titleId = useId();
const tabsId = useId();
const root = props.shell.workspaces?.root ?? null;
const titleInput = ref<HTMLInputElement | null>(null);
const newButton = ref<HTMLButtonElement | null>(null);
const renameInput = ref<HTMLInputElement[]>([]);
const focusTitle = () => (props.create ? titleInput.value : null);
let refocusNew = false;
watch(
  () => view.value.creating,
  async (now) => {
    await nextTick();
    if (now) titleInput.value?.focus();
    else if (refocusNew) newButton.value?.focus();
    refocusNew = false;
  },
);
watch(
  () => view.value.editing?.id,
  async (id) => {
    if (id === undefined) return;
    await nextTick();
    renameInput.value[0]?.focus();
  },
);
const cancelCreate = () => {
  refocusNew = true;
  manage.cancelCreate();
};
const onRenameKey = (event: KeyboardEvent) => {
  if (event.key === "Enter") {
    event.preventDefault();
    manage.saveRename();
  } else if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    manage.cancelRename();
  }
};
const submitCreate = (event: Event) => {
  const form = event.currentTarget as HTMLFormElement;
  manage.submitCreate(newWorkspaceArgs(view.value.newTitle, form));
};
</script>

<template>
  <ModalDialog
    :labelled-by="titleId"
    :initial-focus="focusTitle"
    panel-class="flex w-full max-w-lg flex-col gap-4 rounded-xl bg-card p-6 text-card-foreground shadow-2xl"
    @dismiss="close"
  >
    <div class="flex items-center justify-between gap-2">
      <h2 :id="titleId" class="text-lg font-semibold text-foreground">
        {{ strings.manageWorkspacesTitle }}
      </h2>
      <button
        v-if="!view.creating && !view.onMembers && view.manages"
        ref="newButton"
        type="button"
        :class="textButton('secondary', 'inline-flex shrink-0 items-center gap-1.5')"
        @click="manage.startCreate()"
      >
        <Icon :icon="{ name: 'plus' }" :resolver="shell.iconResolver" icon-class="h-4 w-4" />
        {{ strings.newWorkspace }}
      </button>
    </div>

    <TenantPicker :shell="shell" />

    <div v-if="view.tabs" role="tablist" :class="dialogTabList">
      <button
        v-for="key in MANAGE_TABS"
        :id="`${tabsId}-${key}`"
        :key="key"
        type="button"
        role="tab"
        :data-workspaces-tab="key"
        :aria-selected="view.tab === key ? 'true' : 'false'"
        :aria-controls="`${tabsId}-panel`"
        :class="cn(dialogTab, view.tab === key && dialogTabActive)"
        @click="manage.selectTab(key)"
      >
        {{ key === "workspaces" ? strings.workspacesTab : strings.membersTab }}
      </button>
    </div>

    <div
      v-if="view.onMembers && root"
      :id="`${tabsId}-panel`"
      role="tabpanel"
      :aria-labelledby="`${tabsId}-members`"
    >
      <MembersPanel :shell="shell" :root="root" />
    </div>

    <form v-if="view.creating && !view.onMembers" class="flex gap-2" @submit.prevent="submitCreate">
      <input
        ref="titleInput"
        type="text"
        :class="fieldInput"
        :aria-label="strings.newWorkspacePlaceholder"
        :placeholder="strings.newWorkspacePlaceholder"
        :value="view.newTitle"
        @input="manage.setNewTitle(inputValue($event))"
      />
      <select
        v-if="rootTypes"
        name="rootType"
        data-new-workspace-root-type=""
        :class="rootTypeSelect"
        :aria-label="strings.newWorkspaceRootType"
      >
        <option
          v-for="type in rootTypes.options"
          :key="type.value"
          :value="type.value"
          :selected="type.value === rootTypes.value"
        >
          {{ type.label }}
        </option>
      </select>
      <button type="submit" :class="textButton('primary')">{{ strings.addWorkspace }}</button>
      <button type="button" :class="textButton('ghost')" @click="cancelCreate">
        {{ strings.cancel }}
      </button>
    </form>

    <ul :class="cn('flex max-h-80 flex-col gap-2 overflow-y-auto', view.onMembers && 'hidden')">
      <li v-for="row in view.rows" :key="row.id" :data-workspace-row="row.id" :class="workspaceRow">
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <input
            v-if="view.editing?.id === row.id"
            ref="renameInput"
            type="text"
            :class="fieldInput"
            :aria-label="strings.rename"
            :value="view.editing.title"
            @input="manage.setRename(inputValue($event))"
            @blur="manage.saveRename()"
            @keydown="onRenameKey"
          />
          <button v-else type="button" :class="workspaceRowName" @click="manage.open(row)">
            {{ row.title }}
          </button>
          <span v-if="row.active" :class="workspaceActiveBadge">
            {{ strings.activeWorkspaceBadge }}
          </span>
          <span v-if="row.pending" class="text-xs text-muted-foreground">
            {{ strings.workspacePending }}
          </span>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <button
            v-if="view.editing?.id !== row.id && view.manages"
            type="button"
            :class="textButton('ghost', workspaceRowRename)"
            @click="manage.startRename(row)"
          >
            {{ strings.rename }}
          </button>
          <button
            v-if="view.manages"
            type="button"
            :aria-label="strings.deleteWorkspace"
            :disabled="row.deleteReason !== null"
            :title="row.deleteReason ?? strings.deleteWorkspace"
            :aria-description="row.deleteReason ?? undefined"
            :class="textButton('ghost', workspaceRowDelete)"
            @click="manage.askDelete(row)"
          >
            <Icon :icon="{ name: 'trash-2' }" :resolver="shell.iconResolver" icon-class="h-4 w-4" />
          </button>
        </div>
      </li>
    </ul>

    <div class="flex justify-end pt-2">
      <button type="button" :class="textButton()" @click="close">{{ strings.close }}</button>
    </div>

    <ConfirmDialog
      v-if="view.pendingDelete"
      destructive
      :title="strings.deleteWorkspace"
      :message="fill(strings.deleteWorkspaceConfirm, { title: view.pendingDelete.title })"
      :confirm-label="strings.deleteWorkspace"
      :cancel-label="strings.cancel"
      @cancel="manage.cancelDelete()"
      @confirm="manage.confirmDelete()"
    />
  </ModalDialog>
</template>
