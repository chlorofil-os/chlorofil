<script setup lang="ts">
/**
 * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3; shareController.ts): People,
 * Link access, Copy link. Without `actions.share` it only lists access and copies the link.
 */
import { type PropType, useId } from "vue";
import type { CardId } from "@/core";
import { copyText } from "@/core/browser/history";
import type { ShareApi } from "@/core/browser/shareClient";
import { useControllerSnapshot, useControllerStart } from "@/bindings/vue";
import { createShareController } from "@/shell-common/shareController";
import { cn } from "@/lib/cn";
import { fieldInput } from "@/shell-common/classes";
import { LINK_ROLES, SHARE_ROLES } from "@/shell-common/share";
import { fill } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue, selectInput } from "@/shell-common/inputEvents";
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
const controller = createShareController(props.shell.context, {
  share: props.share,
  cardId: props.cardId,
  copy: copyText,
});
useControllerStart(controller);
const view = useControllerSnapshot(controller);
const titleId = useId();
const peopleId = useId();
const linksId = useId();
const setEmail = (event: Event) => controller.setEmail(inputValue(event));
const setExpiry = (event: Event) => controller.setExpiry(inputValue(event));
</script>

<template>
  <ModalDialog :labelled-by="titleId" panel-class="max-w-lg" @dismiss="emit('close')">
    <h2 :id="titleId" class="truncate text-lg font-semibold text-foreground">{{ view.title }}</h2>
    <p class="mt-1 truncate text-sm text-muted-foreground">{{ view.homePath }}</p>
    <p v-if="view.roleLine" class="mt-1 text-sm text-foreground">{{ view.roleLine }}</p>
    <p v-if="view.error" role="alert" class="mt-3 text-sm text-destructive">{{ view.error }}</p>

    <section :aria-labelledby="peopleId" class="mt-5">
      <h3 :id="peopleId" class="text-sm font-semibold text-foreground">
        {{ strings.sharePeople }}
      </h3>
      <p v-if="view.grants.length === 0" class="mt-2 text-sm text-muted-foreground">
        {{ strings.shareNobody }}
      </p>
      <ul v-else class="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
        <li
          v-for="row in view.grants"
          :key="row.id"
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
            :value="row.role"
            :roles="SHARE_ROLES"
            :label="fill(strings.shareRoleOf, { name: row.name })"
            :disabled="!row.editable || !row.who"
            :strings="strings"
            @change="controller.setRole(row, $event)"
          />
          <button
            type="button"
            :class="textButton()"
            :disabled="!row.editable"
            @click="controller.removeGrant(row)"
          >
            {{ strings.shareRemove }}
          </button>
        </li>
      </ul>
      <form
        v-if="view.canShare"
        class="mt-3 flex items-center gap-2"
        @submit.prevent="controller.addPerson()"
      >
        <input
          type="email"
          :aria-label="strings.shareEmail"
          :placeholder="strings.shareEmail"
          :value="view.email"
          :class="cn(fieldInput, 'min-w-0 flex-1')"
          @input="setEmail"
        />
        <RoleSelect
          :value="view.newRole"
          :roles="SHARE_ROLES"
          :label="strings.shareNewRole"
          :strings="strings"
          @change="controller.setNewRole"
        />
        <button type="submit" :class="textButton('primary')" :disabled="!view.email.trim()">
          {{ strings.shareAdd }}
        </button>
      </form>
      <p v-else-if="view.canShare === false" class="mt-3 text-sm text-muted-foreground">
        {{ strings.shareOwnersOnly }}
      </p>
    </section>

    <section :aria-labelledby="linksId" class="mt-5">
      <h3 :id="linksId" class="text-sm font-semibold text-foreground">
        {{ strings.shareLinks }}
      </h3>
      <p v-if="view.links.length === 0" class="mt-2 text-sm text-muted-foreground">
        {{ strings.shareNoLinks }}
      </p>
      <ul v-else class="mt-2 flex flex-col gap-1">
        <li v-for="link in view.links" :key="link.id" class="flex items-center gap-2 py-1">
          <span class="flex-1 truncate text-sm text-foreground">{{ link.text }}</span>
          <button
            type="button"
            :class="textButton()"
            :disabled="!view.canShare"
            @click="controller.revokeLink(link.id)"
          >
            {{ strings.shareRevoke }}
          </button>
        </li>
      </ul>
      <div v-if="view.canShare" class="mt-3 flex flex-wrap items-center gap-2">
        <RoleSelect
          :value="view.linkRole"
          :roles="LINK_ROLES"
          :label="strings.shareLinkRole"
          :strings="strings"
          @change="controller.setLinkRole"
        />
        <input
          type="date"
          :aria-label="strings.shareExpires"
          :value="view.expiry"
          :class="fieldInput"
          @input="setExpiry"
        />
        <button type="button" :class="textButton()" @click="controller.createLink()">
          {{ strings.shareCreateLink }}
        </button>
      </div>
      <div v-if="view.created" class="mt-3">
        <input
          readonly
          :aria-label="strings.shareNewLink"
          :value="view.created.url"
          :class="cn(fieldInput, 'w-full font-mono text-xs')"
          @focus="selectInput"
        />
        <p aria-live="polite" class="mt-1 text-xs text-muted-foreground">
          {{ view.created.copied ? strings.shareLinkCopied : strings.shareLinkShown }}
        </p>
      </div>
    </section>

    <div class="mt-6 flex justify-end gap-2">
      <button type="button" :class="textButton()" @click="controller.copyLink()">
        {{ view.copied ? strings.linkCopied : strings.copyLinkTitle }}
      </button>
      <button type="button" :class="textButton('primary')" @click="emit('close')">
        {{ strings.close }}
      </button>
    </div>
  </ModalDialog>
</template>
