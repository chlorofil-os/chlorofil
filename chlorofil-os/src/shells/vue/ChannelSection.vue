<script setup lang="ts">
/**
 * One list of notification channels of a target (`data-section` `channels` or
 * `workspace-channels`), as the React shell's `ChannelSection`: read when it mounts, each row
 * (`data-channel`, `data-channel-kind`, `data-channel-off`) with Edit (`data-channel-edit`), Send
 * test and Remove, then Add. `optional`: a list refused for access hides the section. State:
 * notifications.ts `useChannelSection`.
 */
import type { PropType } from "vue";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Channel, Connector } from "@/core/notifications";
import { toastAction } from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import { useChannelSection } from "./notifications";
import AddChannel from "./AddChannel.vue";
import EditChannel from "./EditChannel.vue";

const props = defineProps({
  api: { type: Object as PropType<NotificationsApi>, required: true },
  target: { type: String as PropType<ChannelTarget>, required: true },
  connectors: { type: Array as PropType<readonly Connector[]>, required: true },
  strings: { type: Object as PropType<ShellStrings>, required: true },
  heading: { type: String, required: true },
  hint: { type: String, default: undefined },
  empty: { type: String, required: true },
  optional: { type: Boolean, default: false },
});
const emit = defineEmits<{
  list: [channels: readonly Channel[]];
  status: [status: string];
  failure: [error: unknown];
}>();
const section = useChannelSection({
  api: props.api,
  strings: props.strings,
  target: props.target,
  connectors: props.connectors,
  optional: props.optional,
  onList: (list) => emit("list", list),
  onStatus: (status) => emit("status", status),
  onFailure: (error) => emit("failure", error),
});
const { channels, hidden, editing, choices } = section;
const name = props.target === "user" ? "channels" : "workspace-channels";
const toggleEdit = (channel: Channel) => {
  editing.value = editing.value === channel.id ? null : channel.id;
};
</script>

<template>
  <section v-if="!hidden" :aria-label="heading" :data-section="name">
    <h3 class="text-sm font-semibold text-foreground">{{ heading }}</h3>
    <p v-if="hint" class="mt-1 text-xs text-muted-foreground">{{ hint }}</p>
    <p v-if="channels.length === 0" class="mt-2 text-sm text-muted-foreground">{{ empty }}</p>
    <ul v-else class="mt-2 flex flex-col gap-1">
      <li
        v-for="channel in channels"
        :key="channel.id"
        :aria-label="channel.title"
        :data-channel="channel.id"
        :data-channel-kind="channel.kind"
        :data-channel-off="channel.enabled ? undefined : ''"
        class="flex flex-col gap-1 py-1"
      >
        <div class="flex items-center gap-2">
          <span class="min-w-0 flex-1 truncate text-sm text-foreground">
            {{ channel.title }}
            <span class="ml-2 text-xs text-muted-foreground">{{ channel.kind }}</span>
            <span v-if="!channel.enabled" class="ml-2 text-xs text-muted-foreground">
              {{ strings.channelOff }}
            </span>
          </span>
          <button
            type="button"
            data-channel-edit=""
            :aria-expanded="editing === channel.id ? 'true' : 'false'"
            :class="toastAction"
            @click="toggleEdit(channel)"
          >
            {{ strings.editChannel }}
          </button>
          <button type="button" :class="toastAction" @click="section.test(channel)">
            {{ strings.testChannel }}
          </button>
          <button type="button" :class="toastAction" @click="section.remove(channel)">
            {{ strings.removeChannel }}
          </button>
        </div>
        <EditChannel
          v-if="editing === channel.id"
          :api="api"
          :target="target"
          :channel="channel"
          :connector="section.connectorOf(channel)"
          :strings="strings"
          @done="section.edited"
          @failure="emit('failure', $event)"
        />
      </li>
    </ul>
    <AddChannel
      v-if="choices.length > 0"
      :api="api"
      :target="target"
      :choices="choices"
      :strings="strings"
      @added="section.reload()"
      @failure="emit('failure', $event)"
    />
  </section>
</template>
