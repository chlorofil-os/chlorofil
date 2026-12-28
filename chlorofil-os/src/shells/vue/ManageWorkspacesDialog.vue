<script setup lang="ts">
/**
 * "Manage workspaces…" (spec 05-shell §1.2, decision 108), as the React shell's
 * `ManageWorkspacesDialog`: one row per workspace (`data-workspace-row`) to open, rename and
 * delete it, and "New workspace…". Delete asks first and is disabled with the tool's reason on the
 * last workspace. The dialog stays open on a rename or delete; opening or creating a workspace
 * closes it. The title form replaces "New workspace…" while open and takes focus (also when opened
 * with `create`); Cancel brings the button back with focus. State and calls: dialogs.ts
 * `useManageWorkspaces`. With more than one tenant the tenant picker heads it (decision 317); while
 * member writes are offered the tabs Workspaces and Members split it, Members drawing
 * `MembersPanel.vue` (decision 318).
 */
import { computed, nextTick, type PropType, ref, useId, watch } from "vue";
import { cn } from "@/lib/cn";
import { dialogTab, dialogTabActive, dialogTabList, fieldInput, rootTypeSelect, workspaceActiveBadge, workspaceRow, workspaceRowDelete, workspaceRowName, workspaceRowRename } from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import { membersOffered } from "@/shell-common/tenancy";
import { rootTypeChoices, type WorkspaceRow } from "@/shell-common/workspaces";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { useManageWorkspaces } from "./dialogs";
import type { VueShell } from "./shell";
import { useWorkspacesState } from "./tenancy";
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
const state = useManageWorkspaces(props.shell, props.create, close);
const { rows, editing, creating, newTitle, pendingDelete } = state;
const rootTypes = rootTypeChoices(props.shell.workspaces, strings);
const titleId = useId();
const tabsId = useId();
const TABS = ["workspaces", "members"] as const;
const tab = ref<(typeof TABS)[number]>("workspaces");
const root = props.shell.workspaces?.root ?? null;
const rootState = useWorkspacesState(props.shell);
const withMembers = computed(() => {
  void rootState.value;
  return membersOffered(props.shell.context.registry);
});
const onMembers = computed(() => withMembers.value && tab.value === "members");
const selectTab = (key: (typeof TABS)[number]) => {
  tab.value = key;
};
const titleInput = ref<HTMLInputElement | null>(null);
const newButton = ref<HTMLButtonElement | null>(null);
const renameInput = ref<HTMLInputElement[]>([]);
const focusTitle = () => (props.create ? titleInput.value : null);
let refocusNew = false;
watch(creating, async (now) => {
  await nextTick();
  if (now) titleInput.value?.focus();
  else if (refocusNew) newButton.value?.focus();
  refocusNew = false;
});
watch(
  () => editing.value?.id,
  async (id) => {
    if (id === undefined) return;
    await nextTick();
    renameInput.value[0]?.focus();
  },
);
const cancelCreate = () => {
  refocusNew = true;
  newTitle.value = "";
  creating.value = false;
};
const setRenameTitle = (row: WorkspaceRow, event: Event) => {
  editing.value = { id: row.id, title: inputValue(event) };
};
const setNewTitle = (event: Event) => {
  newTitle.value = inputValue(event);
};
const onRenameKey = (event: KeyboardEvent) => {
  if (event.key === "Enter") {
    event.preventDefault();
    state.saveRename();
  } else if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    state.cancelRename();
  }
};
const submitCreate = (event: Event) => {
  state.submitCreate(event.currentTarget as HTMLFormElement);
};
const startCreate = () => {
  creating.value = true;
};
const keepWorkspace = () => {
  pendingDelete.value = null;
};
const askDelete = (row: WorkspaceRow) => {
  pendingDelete.value = { id: row.id, title: row.title };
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
        v-if="!creating && !onMembers"
        ref="newButton"
        type="button"
        :class="textButton('secondary', 'inline-flex shrink-0 items-center gap-1.5')"
        @click="startCreate"
      >
        <Icon :icon="{ name: 'plus' }" :resolver="shell.iconResolver" icon-class="h-4 w-4" />
        {{ strings.newWorkspace }}
      </button>
    </div>

    <TenantPicker :shell="shell" />

    <div v-if="withMembers" role="tablist" :class="dialogTabList">
      <button
        v-for="key in TABS"
        :id="`${tabsId}-${key}`"
        :key="key"
        type="button"
        role="tab"
        :data-workspaces-tab="key"
        :aria-selected="tab === key ? 'true' : 'false'"
        :aria-controls="`${tabsId}-panel`"
        :class="cn(dialogTab, tab === key && dialogTabActive)"
        @click="selectTab(key)"
      >
        {{ key === "workspaces" ? strings.workspacesTab : strings.membersTab }}
      </button>
    </div>

    <div
      v-if="onMembers && root"
      :id="`${tabsId}-panel`"
      role="tabpanel"
      :aria-labelledby="`${tabsId}-members`"
    >
      <MembersPanel :shell="shell" :root="root" />
    </div>

    <form v-if="creating && !onMembers" class="flex gap-2" @submit.prevent="submitCreate">
      <input
        ref="titleInput"
        type="text"
        :class="fieldInput"
        :aria-label="strings.newWorkspacePlaceholder"
        :placeholder="strings.newWorkspacePlaceholder"
        :value="newTitle"
        @input="setNewTitle"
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

    <ul :class="cn('flex max-h-80 flex-col gap-2 overflow-y-auto', onMembers && 'hidden')">
      <li v-for="row in rows" :key="row.id" :data-workspace-row="row.id" :class="workspaceRow">
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <input
            v-if="editing?.id === row.id"
            ref="renameInput"
            type="text"
            :class="fieldInput"
            :aria-label="strings.rename"
            :value="editing.title"
            @input="setRenameTitle(row, $event)"
            @blur="state.saveRename()"
            @keydown="onRenameKey"
          />
          <button v-else type="button" :class="workspaceRowName" @click="state.open(row)">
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
            v-if="editing?.id !== row.id"
            type="button"
            :class="textButton('ghost', workspaceRowRename)"
            @click="state.startRename(row)"
          >
            {{ strings.rename }}
          </button>
          <button
            type="button"
            :aria-label="strings.deleteWorkspace"
            :disabled="row.deleteReason !== null"
            :title="row.deleteReason ?? strings.deleteWorkspace"
            :aria-description="row.deleteReason ?? undefined"
            :class="textButton('ghost', workspaceRowDelete)"
            @click="askDelete(row)"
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
      v-if="pendingDelete"
      destructive
      :title="strings.deleteWorkspace"
      :message="fill(strings.deleteWorkspaceConfirm, { title: pendingDelete.title })"
      :confirm-label="strings.deleteWorkspace"
      :cancel-label="strings.cancel"
      @cancel="keepWorkspace"
      @confirm="state.confirmDelete()"
    />
  </ModalDialog>
</template>
