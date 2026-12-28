<script setup lang="ts">
/**
 * Add a channel (channelsController.ts): the connector, then its generated form, or Connect for an
 * OAuth connector (the browser goes to the backend's flow).
 */
import { computed, type PropType, useId } from "vue";
import { useControllerSnapshot } from "@/bindings/vue";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Connector } from "@/core/notifications";
import { fieldInput, fieldSelect } from "@/shell-common/classes";
import { fill, type ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { createAddChannel } from "@/shell-common/channelsController";
import ChannelFieldInput from "./ChannelFieldInput.vue";

const props = defineProps({
  api: { type: Object as PropType<NotificationsApi>, required: true },
  target: { type: String as PropType<ChannelTarget>, required: true },
  choices: { type: Array as PropType<readonly Connector[]>, required: true },
  strings: { type: Object as PropType<ShellStrings>, required: true },
});
const emit = defineEmits<{ added: []; failure: [error: unknown] }>();
const form = createAddChannel({
  api: props.api,
  target: props.target,
  choices: props.choices,
  onAdded: () => emit("added"),
  onFailure: (error) => emit("failure", error),
});
const view = useControllerSnapshot(form);
const connector = computed(() => view.value.connector);
const kindId = useId();
</script>

<template>
  <div
    v-if="connector"
    data-add-channel=""
    class="mt-3 flex flex-col gap-2 rounded-md border border-border p-3"
  >
    <label :for="kindId" class="text-xs text-muted-foreground">{{ strings.channelKind }}</label>
    <select
      :id="kindId"
      :class="fieldSelect"
      :value="connector.kind"
      @change="form.chooseKind(inputValue($event))"
    >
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
          :value="view.title"
          maxlength="100"
          :placeholder="connector.title"
          @input="form.setTitle(inputValue($event))"
        />
      </label>
      <ChannelFieldInput
        v-for="field in view.fields"
        :key="`${connector.kind}:${field.name}`"
        :field="field"
        :value="view.values[field.name]"
        :error="view.errors[field.name]"
        :strings="strings"
        @change="form.setValue(field.name, $event)"
      />
      <div>
        <button type="submit" :class="textButton('primary')">{{ strings.addChannel }}</button>
      </div>
    </form>
  </div>
</template>
