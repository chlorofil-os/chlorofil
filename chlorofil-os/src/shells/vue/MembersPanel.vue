<script setup lang="ts">
/**
 * The Members tab of Manage workspaces (spec 05-shell §1.3, decision 318), as the React shell's
 * `MembersPanel`: shell-common's `createMembersController` over `root`, started while mounted,
 * drawn as the scope select (tenant admins), one row per member (name, "You", email, role select,
 * Remove; locked rows say why), the inline refusal and the invite form.
 */
import { computed, type PropType, ref } from "vue";
import { useControllerSnapshot, useControllerStart } from "@/bindings/vue";
import type { WorkspacesStore } from "@/core";
import { cn } from "@/lib/cn";
import {
  fieldInput,
  memberEmail,
  memberError,
  memberRoleSelect,
  tenantPickerSelect,
  workspaceActiveBadge,
  workspaceRow,
} from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import { createMembersController, type MemberRow } from "@/shell-common/tenancy";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import type { VueShell } from "./shell";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  root: { type: Object as PropType<WorkspacesStore>, required: true },
});
const { registry, config } = props.shell.context;
const { strings } = config;
const controller = createMembersController(registry, props.root, strings);
useControllerStart(controller);
const view = useControllerSnapshot(controller);
const email = ref("");
const role = ref<string | null>(null);
const inviteRole = computed(() => {
  const picked = role.value;
  const { roles } = view.value;
  return picked !== null && roles.some((r) => r.value === picked) ? picked : roles[0]?.value;
});
const setScope = (event: Event) => {
  const next = view.value.scopes.find((scope) => scope.value === inputValue(event));
  if (next) controller.setScope(next.value);
};
const setRowRole = (row: MemberRow, event: Event) => {
  void controller.setRole(row.id, inputValue(event));
};
const removeRow = (row: MemberRow) => {
  if (row.lockedReason === null) void controller.remove(row.id);
};
const setEmail = (event: Event) => {
  email.value = inputValue(event);
};
const setInviteRole = (event: Event) => {
  role.value = inputValue(event);
};
const submit = () => {
  const picked = inviteRole.value;
  if (!email.value.trim() || picked === undefined) return;
  void controller.invite(email.value, picked).then((done) => {
    if (done) email.value = "";
  });
};
</script>

<template>
  <div :data-members-panel="view.scope" class="flex flex-col gap-3">
    <label
      v-if="view.scopes.length > 0"
      class="flex items-center gap-2 text-sm text-muted-foreground"
    >
      {{ strings.membersScope }}
      <select
        data-member-scope=""
        :class="tenantPickerSelect"
        :value="view.scope"
        @change="setScope"
      >
        <option v-for="scope in view.scopes" :key="scope.value" :value="scope.value">
          {{ scope.label }}
        </option>
      </select>
    </label>
    <p v-if="view.error" role="alert" data-member-error="" :class="memberError">
      {{ view.error }}
    </p>
    <ul
      class="flex max-h-72 flex-col gap-2 overflow-y-auto"
      :aria-busy="view.loading ? 'true' : 'false'"
    >
      <li v-if="view.rows.length === 0" class="text-sm text-muted-foreground">
        {{ view.loading ? strings.membersLoading : strings.membersEmpty }}
      </li>
      <li v-for="row in view.rows" :key="row.id" :data-member-row="row.id" :class="workspaceRow">
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="flex min-w-0 items-center gap-2">
            <span class="min-w-0 truncate font-medium text-foreground">{{ row.name }}</span>
            <span v-if="row.you" :class="workspaceActiveBadge">{{ strings.membersYou }}</span>
          </span>
          <span v-if="row.email" :class="memberEmail">{{ row.email }}</span>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <select
            data-member-role=""
            :aria-label="fill(strings.memberRoleOf, { name: row.name })"
            :class="memberRoleSelect"
            :value="row.role"
            :disabled="row.lockedReason !== null"
            :title="row.lockedReason ?? undefined"
            @change="setRowRole(row, $event)"
          >
            <option v-for="r in view.roles" :key="r.value" :value="r.value">{{ r.label }}</option>
          </select>
          <button
            type="button"
            data-member-remove=""
            :aria-label="fill(strings.memberRemoveOf, { name: row.name })"
            :title="row.lockedReason ?? strings.memberRemove"
            :aria-disabled="row.lockedReason === null ? undefined : 'true'"
            :aria-description="row.lockedReason ?? undefined"
            :class="textButton('ghost', 'h-8 px-2 text-xs')"
            @click="removeRow(row)"
          >
            {{ strings.memberRemove }}
          </button>
        </div>
      </li>
    </ul>
    <form v-if="view.editable" data-member-invite="" class="flex gap-2" @submit.prevent="submit">
      <input
        type="email"
        :class="cn(fieldInput, 'min-w-0 flex-1')"
        :aria-label="strings.memberInviteEmail"
        :placeholder="strings.memberInviteEmail"
        :value="email"
        @input="setEmail"
      />
      <select
        :aria-label="strings.memberInviteRole"
        :class="memberRoleSelect"
        :value="inviteRole ?? ''"
        @change="setInviteRole"
      >
        <option v-for="r in view.roles" :key="r.value" :value="r.value">{{ r.label }}</option>
      </select>
      <button type="submit" :class="textButton('primary')">{{ strings.memberInvite }}</button>
    </form>
  </div>
</template>
