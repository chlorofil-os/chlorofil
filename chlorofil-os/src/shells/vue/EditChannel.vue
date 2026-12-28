<script setup lang="ts">
/**
 * A channel's edit form (`data-edit-channel`), as the React shell's `EditChannel`: its title,
 * Deliver to this channel (`data-channel-enabled`) and, for a `form` connector, its config fields
 * filled from the listed config; a secret field shows empty (`secretKept`) and is sent only when
 * typed. Save (`data-channel-save`) sends the patch, validated first; Cancel closes. State:
 * notifications.ts `useEditChannel`.
 */
import type { PropType } from "vue";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Channel, Connector } from "@/core/notifications";
import { fieldCheckbox, fieldInput } from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { useEditChannel } from "./notifications";
import ChannelFieldInput from "./ChannelFieldInput.vue";

const props = defineProps({
  api: { type: Object as PropType<NotificationsApi>, required: true },
  target: { type: String as PropType<ChannelTarget>, required: true },
  channel: { type: Object as PropType<Channel>, required: true },
  connector: { type: Object as PropType<Connector>, default: undefined },
  strings: { type: Object as PropType<ShellStrings>, required: true },
});
const emit = defineEmits<{ done: [saved: Channel | null]; failure: [error: unknown] }>();
const form = useEditChannel(
  props.api,
  props.target,
  props.channel,
  props.connector,
  (saved) => emit("done", saved),
  (error) => emit("failure", error),
);
const { fields, values, title, enabled, tried, errors, secrets } = form;
const setTitle = (event: Event) => {
  title.value = inputValue(event);
};
const setEnabled = (event: Event) => {
  enabled.value = inputChecked(event);
};
</script>

<template>
  <form
    novalidate
    :data-edit-channel="channel.id"
    class="flex flex-col gap-2 rounded-md border border-border p-3"
    @submit.prevent="form.submit()"
  >
    <label class="flex flex-col gap-1 text-xs text-muted-foreground">
      {{ strings.channelName }}
      <input :class="fieldInput" :value="title" maxlength="100" @input="setTitle" />
    </label>
    <label class="flex items-center gap-2 text-sm text-foreground">
      <input
        type="checkbox"
        :class="fieldCheckbox"
        data-channel-enabled=""
        :checked="enabled"
        @change="setEnabled"
      />
      {{ strings.channelEnabled }}
    </label>
    <ChannelFieldInput
      v-for="field in fields"
      :key="field.name"
      :field="field"
      :value="values[field.name]"
      :error="tried ? errors[field.name] : undefined"
      :strings="strings"
      :placeholder="secrets.has(field.name) ? strings.secretKept : undefined"
      @change="form.setValue(field.name, $event)"
    />
    <div class="flex gap-2">
      <button type="submit" :class="textButton('primary')" data-channel-save="">
        {{ strings.saveChannel }}
      </button>
      <button type="button" :class="textButton()" @click="emit('done', null)">
        {{ strings.cancelEdit }}
      </button>
    </div>
  </form>
</template>
