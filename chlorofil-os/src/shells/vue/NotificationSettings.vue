<script setup lang="ts">
/**
 * The Notifications settings sheet (spec 05-shell §5, decision 126;
 * notificationSettingsController.ts): the user's channels; the workspace's for an owner of the
 * root, or below L4 (no roles) while the backend lists them; the preferences; the watched cards;
 * push on this device.
 */
import { computed, type PropType, useId } from "vue";
import type { NotificationsApi } from "@/core/browser/services";
import { preferenceKinds, preferenceOf } from "@/core/notifications";
import { useControllerSnapshot, useControllerStart } from "@/bindings/vue";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { kindLabel } from "@/shell-common/notifications";
import {
  createNotificationSettingsController,
  DIGESTS,
} from "@/shell-common/notificationSettingsController";
import type { VueShell } from "./shell";
import ChannelSection from "./ChannelSection.vue";
import ModalDialog from "./ModalDialog.vue";
import WatchingList from "./WatchingList.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  api: { type: Object as PropType<NotificationsApi>, required: true },
  seenKinds: { type: Array as PropType<readonly string[]>, default: () => [] },
});
const emit = defineEmits<{ close: [] }>();
const { strings } = props.shell.context.config;
const settings = createNotificationSettingsController(props.shell.context, props.api);
useControllerStart(settings);
const view = useControllerSnapshot(settings);
const kinds = computed(() => preferenceKinds(view.value.prefs, props.seenKinds));
const titleId = useId();
</script>

<template>
  <ModalDialog
    :labelled-by="titleId"
    panel-class="flex max-h-[85vh] !max-w-2xl flex-col gap-4 overflow-hidden"
    @dismiss="emit('close')"
  >
    <h2 :id="titleId" class="text-lg font-semibold text-foreground">
      {{ strings.notificationSettingsTitle }}
    </h2>
    <div data-sheet="notifications" class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto">
      <p v-if="view.failure" role="alert" class="text-sm text-destructive">{{ view.failure }}</p>
      <p aria-live="polite" data-settings-status="" class="text-sm text-muted-foreground">
        {{ view.status }}
      </p>

      <ChannelSection
        :api="api"
        target="user"
        :connectors="settings.connectors"
        :strings="strings"
        :heading="strings.channelsHeading"
        :empty="strings.channelsEmpty"
        @list="settings.setChannels"
        @status="settings.setStatus"
        @failure="settings.fail"
      />

      <ChannelSection
        v-if="view.rootRole === undefined || view.rootRole === 'owner'"
        :api="api"
        target="workspace"
        :connectors="settings.connectors"
        :strings="strings"
        :heading="strings.workspaceChannelsHeading"
        :hint="strings.workspaceChannelsHint"
        :empty="strings.workspaceChannelsEmpty"
        :optional="view.rootRole === undefined"
        @status="settings.setStatus"
        @failure="settings.fail"
      />

      <section :aria-label="strings.preferencesHeading" data-section="preferences">
        <h3 class="text-sm font-semibold text-foreground">{{ strings.preferencesHeading }}</h3>
        <div class="mt-2 overflow-x-auto">
          <table class="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th />
                <th
                  v-for="column in view.columns"
                  :key="column.id"
                  scope="col"
                  class="px-2 py-1 text-xs font-medium text-muted-foreground"
                >
                  {{ column.title }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="kind in kinds" :key="kind" :data-pref-kind="kind">
                <th scope="row" class="py-1 pr-2 text-left font-normal text-foreground">
                  {{ kindLabel(strings, kind) }}
                </th>
                <td v-for="column in view.columns" :key="column.id" class="px-2 py-1 text-center">
                  <input
                    type="checkbox"
                    :class="fieldCheckbox"
                    :data-pref-channel="column.id"
                    :aria-label="`${kindLabel(strings, kind)} · ${column.title}`"
                    :checked="preferenceOf(view.prefs, kind, column.id) === 'on'"
                    @change="settings.setPreference(kind, column.id, inputChecked($event))"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="mt-3 flex flex-wrap items-end gap-3">
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            {{ strings.digestLabel }}
            <select
              :class="fieldSelect"
              :value="view.prefs.digest"
              @change="settings.setDigest(inputValue($event))"
            >
              <option v-for="digest in DIGESTS" :key="digest" :value="digest">
                {{ strings.digestOptions[digest] }}
              </option>
            </select>
          </label>
          <fieldset class="flex items-end gap-2">
            <legend class="text-xs text-muted-foreground">{{ strings.quietHours }}</legend>
            <label class="flex flex-col gap-1 text-xs text-muted-foreground">
              {{ strings.quietFrom }}
              <input
                type="time"
                :class="fieldInput"
                :value="view.prefs.quietHours?.start ?? ''"
                @input="settings.setQuiet({ start: inputValue($event) })"
              />
            </label>
            <label class="flex flex-col gap-1 text-xs text-muted-foreground">
              {{ strings.quietTo }}
              <input
                type="time"
                :class="fieldInput"
                :value="view.prefs.quietHours?.end ?? ''"
                @input="settings.setQuiet({ end: inputValue($event) })"
              />
            </label>
            <label class="flex flex-col gap-1 text-xs text-muted-foreground">
              {{ strings.quietZone }}
              <input
                :class="cn(fieldInput, 'w-40')"
                :value="view.prefs.quietHours?.tz ?? ''"
                :placeholder="settings.zone"
                @input="settings.setQuiet({ tz: inputValue($event) })"
              />
            </label>
          </fieldset>
          <button
            type="button"
            :class="textButton('primary')"
            data-save-preferences=""
            @click="settings.savePrefs()"
          >
            {{ strings.savePreferences }}
          </button>
        </div>
      </section>

      <WatchingList :shell="shell" :api="api" />

      <section :aria-label="strings.pushHeading" data-section="push">
        <h3 class="text-sm font-semibold text-foreground">{{ strings.pushHeading }}</h3>
        <div class="mt-2 flex items-center gap-3 text-sm">
          <span v-if="view.push === 'unavailable'" class="text-muted-foreground">
            {{ strings.pushUnavailable }}
          </span>
          <span v-else-if="view.push === 'denied'" class="text-muted-foreground">
            {{ strings.pushDenied }}
          </span>
          <template v-else-if="view.push === 'on'">
            <span class="text-foreground">{{ strings.pushOn }}</span>
            <button type="button" :class="textButton()" @click="settings.disablePush()">
              {{ strings.pushDisable }}
            </button>
          </template>
          <button
            v-else-if="view.push === 'off'"
            type="button"
            :class="textButton('primary')"
            data-push-enable=""
            @click="settings.enablePush()"
          >
            {{ strings.pushEnable }}
          </button>
        </div>
      </section>
    </div>
    <div class="flex justify-end">
      <button type="button" :class="textButton()" @click="emit('close')">
        {{ strings.close }}
      </button>
    </div>
  </ModalDialog>
</template>
