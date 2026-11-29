<script setup lang="ts">
/**
 * The bell (spec 05-shell §5.3), as the React shell's `InboxButton`: left of `[⋯]` while the
 * backend offers notifications, the unread count over it (`data-inbox-count`) and in its label; it
 * opens the inbox (`ui.inbox.open`).
 */
import type { PropType } from "vue";
import { bellCount } from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import type { InboxModel } from "@/shell-common/notifications";
import { useBell, useInbox } from "./notices";
import type { VueShell } from "./shell";
import IconButton from "./IconButton.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  inbox: { type: Object as PropType<InboxModel>, required: true },
});
const { context } = props.shell;
const { unread, label, count } = useBell(useInbox(props.inbox), context.config.strings);
const open = () => void callUi(context, "ui.inbox.open", {});
</script>

<template>
  <span class="relative inline-flex shrink-0">
    <IconButton
      icon="bell"
      :label="label"
      :resolver="shell.iconResolver"
      data-inbox-button=""
      @click="open"
    />
    <span v-if="count !== null" aria-hidden="true" :data-inbox-count="unread" :class="bellCount">{{
      count
    }}</span>
  </span>
</template>
