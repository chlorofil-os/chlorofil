<script setup lang="ts">
/**
 * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3), as the React shell's: the
 * card's title, home path and the caller's role; People (its grants, inherited ones read-only with
 * "from <ancestor>"; role select, Remove, Add by email); Link access (active links with Revoke;
 * Create link, whose `#/s/<token>` URL is copied and shown once); Copy link. Without
 * `actions.share` it only lists access and copies the link. State and calls: share.ts.
 */
import { type PropType, useId } from "vue";
import type { CardId, Role } from "@/core";
import type { ShareApi } from "@/core/browser/shareClient";
import { cn } from "@/lib/cn";
import { fieldInput } from "@/shell-common/classes";
import { LINK_ROLES, SHARE_ROLES } from "@/shell-common/share";
import { fill } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue, selectInput } from "@/shell-common/inputEvents";
import { useShareDialog } from "./share";
import type { VueShell } from "./shell";
import ModalDialog from "./ModalDialog.vue";
import RoleSelect from "./RoleSelect.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  share: { type: Object as PropType<ShareApi>, required: true },
  cardId: { type: String as PropType<CardId>, required: true },
});
const emit = defineEmits<{ close: [] }>();
const { strings } = props.shell.context.config;
const state = useShareDialog(props.shell, props.share, props.cardId);
const { title, homePath, permissions, roleLine, canShare, grants, links, error, created } = state;
const { email, newRole, linkRole, expiry, copied } = state;
const titleId = useId();
const peopleId = useId();
const linksId = useId();
const setNewRole = (role: Role) => {
  newRole.value = role;
};
const setLinkRole = (role: Role) => {
  if (role !== "owner") linkRole.value = role;
};
const setEmail = (event: Event) => {
  email.value = inputValue(event);
};
const setExpiry = (event: Event) => {
  expiry.value = inputValue(event);
};
</script>

<template>
  <ModalDialog :labelled-by="titleId" panel-class="max-w-lg" @dismiss="emit('close')">
    <h2 :id="titleId" class="truncate text-lg font-semibold text-foreground">{{ title }}</h2>
    <p class="mt-1 truncate text-sm text-muted-foreground">{{ homePath }}</p>
    <p v-if="roleLine" class="mt-1 text-sm text-foreground">{{ roleLine }}</p>
    <p v-if="error" role="alert" class="mt-3 text-sm text-destructive">{{ error }}</p>

    <section :aria-labelledby="peopleId" class="mt-5">
      <h3 :id="peopleId" class="text-sm font-semibold text-foreground">
        {{ strings.sharePeople }}
      </h3>
      <p v-if="grants.length === 0" class="mt-2 text-sm text-muted-foreground">
        {{ strings.shareNobody }}
      </p>
      <ul v-else class="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
        <li
          v-for="row in grants"
          :key="row.grant.id"
          :aria-label="row.name"
          class="flex items-center gap-2 py-1"
        >
          <div class="min-w-0 flex-1">
            <div class="truncate text-sm text-foreground">{{ row.name }}</div>
            <div v-if="row.inherited" class="truncate text-xs text-muted-foreground">
              {{ row.inherited }}
            </div>
          </div>
          <RoleSelect
            :value="row.grant.role"
            :roles="SHARE_ROLES"
            :label="fill(strings.shareRoleOf, { name: row.name })"
            :disabled="!row.editable || !row.who"
            :strings="strings"
            @change="state.setRole(row, $event)"
          />
          <button
            type="button"
            :class="textButton()"
            :disabled="!row.editable"
            @click="state.removeGrant(row)"
          >
            {{ strings.shareRemove }}
          </button>
        </li>
      </ul>
      <form
        v-if="canShare"
        class="mt-3 flex items-center gap-2"
        @submit.prevent="state.addPerson()"
      >
        <input
          type="email"
          :aria-label="strings.shareEmail"
          :placeholder="strings.shareEmail"
          :value="email"
          :class="cn(fieldInput, 'min-w-0 flex-1')"
          @input="setEmail"
        />
        <RoleSelect
          :value="newRole"
          :roles="SHARE_ROLES"
          :label="strings.shareNewRole"
          :strings="strings"
          @change="setNewRole"
        />
        <button type="submit" :class="textButton('primary')" :disabled="!email.trim()">
          {{ strings.shareAdd }}
        </button>
      </form>
      <p v-else-if="permissions" class="mt-3 text-sm text-muted-foreground">
        {{ strings.shareOwnersOnly }}
      </p>
    </section>

    <section :aria-labelledby="linksId" class="mt-5">
      <h3 :id="linksId" class="text-sm font-semibold text-foreground">
        {{ strings.shareLinks }}
      </h3>
      <p v-if="links.length === 0" class="mt-2 text-sm text-muted-foreground">
        {{ strings.shareNoLinks }}
      </p>
      <ul v-else class="mt-2 flex flex-col gap-1">
        <li v-for="link in links" :key="link.id" class="flex items-center gap-2 py-1">
          <span class="flex-1 truncate text-sm text-foreground">{{ state.linkText(link) }}</span>
          <button
            type="button"
            :class="textButton()"
            :disabled="!canShare"
            @click="state.revokeLink(link.id)"
          >
            {{ strings.shareRevoke }}
          </button>
        </li>
      </ul>
      <div v-if="canShare" class="mt-3 flex flex-wrap items-center gap-2">
        <RoleSelect
          :value="linkRole"
          :roles="LINK_ROLES"
          :label="strings.shareLinkRole"
          :strings="strings"
          @change="setLinkRole"
        />
        <input
          type="date"
          :aria-label="strings.shareExpires"
          :value="expiry"
          :class="fieldInput"
          @input="setExpiry"
        />
        <button type="button" :class="textButton()" @click="state.createLink()">
          {{ strings.shareCreateLink }}
        </button>
      </div>
      <div v-if="created" class="mt-3">
        <input
          readonly
          :aria-label="strings.shareNewLink"
          :value="created.url"
          :class="cn(fieldInput, 'w-full font-mono text-xs')"
          @focus="selectInput"
        />
        <p aria-live="polite" class="mt-1 text-xs text-muted-foreground">
          {{ created.copied ? strings.shareLinkCopied : strings.shareLinkShown }}
        </p>
      </div>
    </section>

    <div class="mt-6 flex justify-end gap-2">
      <button type="button" :class="textButton()" @click="state.copyLink()">
        {{ copied ? strings.linkCopied : strings.copyLinkTitle }}
      </button>
      <button type="button" :class="textButton('primary')" @click="emit('close')">
        {{ strings.close }}
      </button>
    </div>
  </ModalDialog>
</template>
