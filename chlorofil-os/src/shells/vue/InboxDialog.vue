<script setup lang="ts">
/**
 * The inbox (spec 05-shell §5.3), as the React shell's `InboxDialog`: the user's notifications
 * across workspaces, newest first, unread ones marked (`data-unread`); a notification whose card it
 * can open (the inbox's controller, shell-common/inboxController.ts: of this workspace and here, or
 * of another listed one, opened first) opens it and is marked read; with Mark read and Remove;
 * Mark all read, Show older.
 */
import { type PropType, useId } from "vue";
import { cn } from "@/lib/cn";
import { focusRing, inboxItem, readMark, toastAction, unreadMark } from "@/shell-common/classes";
import { type InboxModel, kindLabel } from "@/shell-common/notifications";
import { localDateTime } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { useInbox } from "./notices";
import type { VueShell } from "./shell";
import ModalDialog from "./ModalDialog.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  inbox: { type: Object as PropType<InboxModel>, required: true },
});
const emit = defineEmits<{ close: [] }>();
const controller = props.shell.inbox;
const { strings } = props.shell.context.config;
const state = useInbox(props.inbox);
const titleId = useId();
const readAll = () => {
  if (state.value.unread > 0) void props.inbox.markAllRead();
};
const openClass = cn("rounded-sm text-left font-medium hover:underline", focusRing);
</script>

<template>
  <ModalDialog
    :labelled-by="titleId"
    panel-class="flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"
    @dismiss="emit('close')"
  >
    <div class="flex items-center gap-2">
      <h2 :id="titleId" class="flex-1 text-lg font-semibold text-foreground">
        {{ strings.inboxTitle }}
      </h2>
      <button
        type="button"
        data-inbox-read-all=""
        :aria-disabled="state.unread === 0 ? 'true' : undefined"
        :class="toastAction"
        @click="readAll"
      >
        {{ strings.markAllRead }}
      </button>
    </div>
    <ol data-sheet="inbox" class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
      <li
        v-if="state.loaded && state.items.length === 0"
        class="text-sm italic text-muted-foreground"
      >
        {{ strings.inboxEmpty }}
      </li>
      <li
        v-for="n in state.items"
        :key="n.id"
        :data-notification="n.id"
        :data-kind="n.kind"
        :data-unread="n.readAt === null ? '' : undefined"
        :class="inboxItem"
      >
        <span aria-hidden="true" :class="n.readAt === null ? unreadMark : readMark" />
        <div class="min-w-0 flex-1">
          <p class="text-xs text-muted-foreground">
            {{ localDateTime(n.createdAt) }} · {{ n.actor?.name ?? kindLabel(strings, n.kind) }}
          </p>
          <button
            v-if="controller.opens(n)"
            type="button"
            data-notification-open=""
            :class="openClass"
            @click="controller.openCard(n)"
          >
            {{ n.text }}
          </button>
          <p v-else class="font-medium">{{ n.text }}</p>
        </div>
        <button
          v-if="n.readAt === null"
          type="button"
          data-notification-read=""
          :class="toastAction"
          @click="inbox.markRead([n.id])"
        >
          {{ strings.markRead }}
        </button>
        <button
          type="button"
          data-notification-remove=""
          :class="toastAction"
          @click="inbox.remove(n.id)"
        >
          {{ strings.removeNotification }}
        </button>
      </li>
    </ol>
    <div class="flex justify-end gap-2">
      <button v-if="state.next" type="button" :class="textButton()" @click="inbox.more()">
        {{ strings.inboxMore }}
      </button>
      <button type="button" :class="textButton()" @click="emit('close')">
        {{ strings.close }}
      </button>
    </div>
  </ModalDialog>
</template>
