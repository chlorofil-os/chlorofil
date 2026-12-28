<script setup lang="ts">
/**
 * Add a channel (`data-add-channel`), as the React shell's `AddChannel`: the connector, then its
 * generated form (a form connector, validated against its `configSchema` before it is sent) or
 * Connect (`data-connect`, an OAuth connector: the browser goes to the backend's flow). State:
 * notifications.ts `useAddChannel`.
 */
import { type PropType, useId } from "vue";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Connector } from "@/core/notifications";
import { fieldInput, fieldSelect } from "@/shell-common/classes";
import { fill, type ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { useAddChannel } from "./notifications";
import ChannelFieldInput from "./ChannelFieldInput.vue";

const props = defineProps({
  api: { type: Object as PropType<NotificationsApi>, required: true },
  target: { type: String as PropType<ChannelTarget>, required: true },
  choices: { type: Array as PropType<readonly Connector[]>, required: true },
  strings: { type: Object as PropType<ShellStrings>, required: true },
});
const emit = defineEmits<{ added: []; failure: [error: unknown] }>();
const form = useAddChannel(
  props.api,
  props.target,
  props.choices,
  () => emit("added"),
  (error) => emit("failure", error),
);
const { connector, fields, values, title, tried, errors } = form;
const kindId = useId();
const chooseKind = (event: Event) => form.chooseKind(inputValue(event));
const setTitle = (event: Event) => {
  title.value = inputValue(event);
};
</script>

<template>
  <div
    v-if="connector"
    data-add-channel=""
    class="mt-3 flex flex-col gap-2 rounded-md border border-border p-3"
  >
    <label :for="kindId" class="text-xs text-muted-foreground">{{ strings.channelKind }}</label>
    <select :id="kindId" :class="fieldSelect" :value="connector.kind" @change="chooseKind">
      <option v-for="choice in choices" :key="choice.kind" :value="choice.kind">
        {{ choice.title }}
      </option>
    </select>
    <div v-if="connector.connect === 'oauth'">
      <button
        type="button"
        :class="textButton('primary')"
        :data-connect="connector.kind"
        @click="form.connect()"
      >
        {{ fill(strings.connectChannel, { title: connector.title }) }}
      </button>
    </div>
    <form v-else novalidate class="flex flex-col gap-2" @submit.prevent="form.submit()">
      <label class="flex flex-col gap-1 text-xs text-muted-foreground">
        {{ strings.channelName }}
        <input
          :class="fieldInput"
          :value="title"
          maxlength="100"
          :placeholder="connector.title"
          @input="setTitle"
        />
      </label>
      <ChannelFieldInput
        v-for="field in fields"
        :key="`${connector.kind}:${field.name}`"
        :field="field"
        :value="values[field.name]"
        :error="tried ? errors[field.name] : undefined"
        :strings="strings"
        @change="form.setValue(field.name, $event)"
      />
      <div>
        <button type="submit" :class="textButton('primary')">{{ strings.addChannel }}</button>
      </div>
    </form>
  </div>
</template>
