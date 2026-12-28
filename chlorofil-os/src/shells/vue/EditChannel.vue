<script setup lang="ts">
/**
 * A channel's edit form (channelsController.ts): its title, Deliver to this channel and, for a
 * `form` connector, its config fields; a secret field shows empty and is sent only when typed.
 */
import type { PropType } from "vue";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Channel, Connector } from "@/core/notifications";
import { fieldCheckbox, fieldInput } from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { useControllerSnapshot } from "@/bindings/vue";
import { createEditChannel } from "@/shell-common/channelsController";
import ChannelFieldInput from "./ChannelFieldInput.vue";

const props = defineProps({
  api: { type: Object as PropType<NotificationsApi>, required: true },
  target: { type: String as PropType<ChannelTarget>, required: true },
  channel: { type: Object as PropType<Channel>, required: true },
  connector: { type: Object as PropType<Connector>, default: undefined },
  strings: { type: Object as PropType<ShellStrings>, required: true },
});
const emit = defineEmits<{ done: [saved: Channel | null]; failure: [error: unknown] }>();
const form = createEditChannel({
  api: props.api,
  target: props.target,
  channel: props.channel,
  connector: props.connector,
  onDone: (saved) => emit("done", saved),
  onFailure: (error) => emit("failure", error),
});
const view = useControllerSnapshot(form);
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
      <input
        :class="fieldInput"
        :value="view.title"
        maxlength="100"
        @input="form.setTitle(inputValue($event))"
      />
    </label>
    <label class="flex items-center gap-2 text-sm text-foreground">
      <input
        type="checkbox"
        :class="fieldCheckbox"
        data-channel-enabled=""
        :checked="view.enabled"
        @change="form.setEnabled(inputChecked($event))"
      />
      {{ strings.channelEnabled }}
    </label>
    <ChannelFieldInput
      v-for="field in view.fields"
      :key="field.name"
      :field="field"
      :value="view.values[field.name]"
      :error="view.errors[field.name]"
      :strings="strings"
      :placeholder="form.secrets.has(field.name) ? strings.secretKept : undefined"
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
