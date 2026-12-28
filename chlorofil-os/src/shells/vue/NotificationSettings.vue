<script setup lang="ts">
/**
 * The Notifications settings sheet (spec 05-shell §5, decision 126), opened by
 * `ui.notifications.open` and `#/settings/channels`, as the React shell's: the user's channels;
 * the workspace's channels for an owner of the root, or below L4 (no roles) while the backend
 * lists them; the preferences matrix (`data-pref-kind` × `data-pref-channel`), the digest and
 * quiet hours (`data-save-preferences`); the cards the user watches; push on this device
 * (`data-push-enable`). Everything is read when it opens; the status line
 * (`data-settings-status`) and failures show in it. State: notifications.ts.
 */
import { type PropType, useId } from "vue";
import type { NotificationsApi } from "@/core/browser/services";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { browserZone, type QuietChange, useNotificationSettings } from "./notifications";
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
const settings = useNotificationSettings(props.shell, props.api, () => props.seenKinds);
const { rootRole, status, failure, prefs, push, connectors, columns, kinds } = settings;
const titleId = useId();
const digests = ["instant", "hourly", "daily"] as const;
const zone = browserZone();
const setStatus = (text: string) => {
  status.value = text;
};
const check = (kind: string, channel: string, event: Event) =>
  settings.setChecked(kind, channel, inputChecked(event));
const setDigest = (event: Event) => {
  const digest = digests.find((d) => d === inputValue(event));
  if (digest) settings.setDigest(digest);
};
const quiet = (key: keyof QuietChange, event: Event) =>
  settings.setQuiet({ [key]: inputValue(event) });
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
      <p v-if="failure" role="alert" class="text-sm text-destructive">{{ failure }}</p>
      <p aria-live="polite" data-settings-status="" class="text-sm text-muted-foreground">
        {{ status }}
      </p>

      <ChannelSection
        :api="api"
        target="user"
        :connectors="connectors"
        :strings="strings"
        :heading="strings.channelsHeading"
        :empty="strings.channelsEmpty"
        @list="settings.setChannels"
        @status="setStatus"
        @failure="settings.fail"
      />

      <ChannelSection
        v-if="rootRole === undefined || rootRole === 'owner'"
        :api="api"
        target="workspace"
        :connectors="connectors"
        :strings="strings"
        :heading="strings.workspaceChannelsHeading"
        :hint="strings.workspaceChannelsHint"
        :empty="strings.workspaceChannelsEmpty"
        :optional="rootRole === undefined"
        @status="setStatus"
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
                  v-for="column in columns"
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
                  {{ settings.kindText(kind) }}
                </th>
                <td v-for="column in columns" :key="column.id" class="px-2 py-1 text-center">
                  <input
                    type="checkbox"
                    :class="fieldCheckbox"
                    :data-pref-channel="column.id"
                    :aria-label="`${settings.kindText(kind)} · ${column.title}`"
                    :checked="settings.checked(kind, column.id)"
                    @change="check(kind, column.id, $event)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="mt-3 flex flex-wrap items-end gap-3">
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            {{ strings.digestLabel }}
            <select :class="fieldSelect" :value="prefs.digest" @change="setDigest">
              <option v-for="digest in digests" :key="digest" :value="digest">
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
                :value="prefs.quietHours?.start ?? ''"
                @input="quiet('start', $event)"
              />
            </label>
            <label class="flex flex-col gap-1 text-xs text-muted-foreground">
              {{ strings.quietTo }}
              <input
                type="time"
                :class="fieldInput"
                :value="prefs.quietHours?.end ?? ''"
                @input="quiet('end', $event)"
              />
            </label>
            <label class="flex flex-col gap-1 text-xs text-muted-foreground">
              {{ strings.quietZone }}
              <input
                :class="cn(fieldInput, 'w-40')"
                :value="prefs.quietHours?.tz ?? ''"
                :placeholder="zone"
                @input="quiet('tz', $event)"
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
          <span v-if="push === 'unavailable'" class="text-muted-foreground">
            {{ strings.pushUnavailable }}
          </span>
          <span v-else-if="push === 'denied'" class="text-muted-foreground">
            {{ strings.pushDenied }}
          </span>
          <template v-else-if="push === 'on'">
            <span class="text-foreground">{{ strings.pushOn }}</span>
            <button type="button" :class="textButton()" @click="settings.disablePush()">
              {{ strings.pushDisable }}
            </button>
          </template>
          <button
            v-else-if="push === 'off'"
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
